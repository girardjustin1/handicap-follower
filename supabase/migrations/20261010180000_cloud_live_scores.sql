-- Cloud live scores: the `live-games` Edge Function polls TheRundown (pg_cron calls it
-- every 2 minutes) and the Mac's `pnpm live-games --backup` takes over only when the
-- cloud goes quiet. Both run supabase/functions/_shared/live-core.ts and keep their state
-- here instead of in a file, so either can carry on where the other stopped.
--
--   * live_game_state  per TheRundown event: last stored play sequence, when the event was
--                      last read, its period and status, the error backoff, team ids →
--                      display abbreviations.
--   * live_poller      one row: the lease (holder, lease_until, run_id, run_until),
--                      heartbeat_at (the cloud's last successful pass), mac_heartbeat_at,
--                      cloud_waiting_at (the cloud found the Mac holding the lease),
--                      next_wake (the next time a pass is needed) and last_pass (its summary).
--   * live_poll_claim / live_poll_release   take and give back the lease, atomically, so
--                      the two pollers never poll at once (release keeps it a minute more).
--   * live_poll_check_token                 the Edge Function's check of the cron token.
--   * Vault: live_games_function_url, and live_games_cron_token — random, made right here
--     in the database; it is never in this file, the repo or a log.
--   * pg_cron job `live-games`: every 2 minutes (LIVE_INTERVAL_MS in live-core.ts; the
--     engine test checks this schedule against it), pg_net POSTs to the function.
--
-- Access: service role only. RLS on with no policies, every grant revoke-then-grant, and
-- the functions' execute revoked from public, anon and authenticated.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.live_game_state (
  event_id text primary key check (char_length(event_id) between 1 and 100),
  last_seq integer not null default 0,
  event_at timestamptz,               -- when the event itself was last read
  period integer,
  status text,
  errors integer not null default 0,  -- consecutive failed polls (backoff 2, 4, 8 … 30 min)
  retry_at timestamptz,
  teams jsonb,                        -- { "<TheRundown team id>": "<display abbr>" }
  updated_at timestamptz not null default now()
);

create table public.live_poller (
  id smallint primary key default 1 check (id = 1),
  holder text check (holder in ('cloud', 'mac')),
  run_id uuid,
  lease_until timestamptz,            -- nobody else may poll before this
  run_until timestamptz,              -- the holder's pass is running until this (null: done)
  heartbeat_at timestamptz,           -- the cloud's last successful pass
  mac_heartbeat_at timestamptz,       -- the Mac's last successful pass
  cloud_waiting_at timestamptz,       -- the cloud last found the Mac holding the lease
  next_wake timestamptz,              -- the next time a pass is needed (now while a game is live)
  last_pass jsonb,                    -- the last pass's summary (counts, data points)
  updated_at timestamptz not null default now()
);
insert into public.live_poller (id) values (1) on conflict do nothing;

comment on table public.live_game_state is
  'Live-games poller state per TheRundown event (last play seq, event read, backoff). Service role only.';
comment on table public.live_poller is
  'Live-games poller lease and heartbeat: the cloud Edge Function polls; the Mac backs up when heartbeat_at goes stale. Service role only.';

alter table public.live_game_state enable row level security;
alter table public.live_poller enable row level security;

revoke all on public.live_game_state from public, anon, authenticated;
revoke all on public.live_poller from public, anon, authenticated;
grant all on public.live_game_state, public.live_poller to service_role;

-- Take the lease: free, expired, or already this holder's with no pass of its own running.
create function public.live_poll_claim(p_holder text, p_run_id uuid, p_run_seconds integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  r public.live_poller;
begin
  if p_holder not in ('cloud', 'mac') then raise exception 'unknown holder %', p_holder; end if;
  update public.live_poller p
     set holder = p_holder, run_id = p_run_id,
         lease_until = now() + make_interval(secs => p_run_seconds),
         run_until = now() + make_interval(secs => p_run_seconds),
         updated_at = now()
   where p.id = 1
     and (p.lease_until is null or p.lease_until <= now()
          or (p.holder = p_holder and (p.run_until is null or p.run_until <= now())))
  returning * into r;
  if found then
    return jsonb_build_object('claimed', true, 'holder', r.holder, 'lease_until', r.lease_until, 'heartbeat_at', r.heartbeat_at);
  end if;
  if p_holder = 'cloud' then
    update public.live_poller p set cloud_waiting_at = now() where p.id = 1 and p.holder = 'mac';
  end if;
  select * into r from public.live_poller p where p.id = 1;
  return jsonb_build_object('claimed', false, 'holder', r.holder, 'lease_until', r.lease_until, 'heartbeat_at', r.heartbeat_at);
end;
$$;

-- Finish a pass: keep the lease p_hold_seconds more, record the heartbeat if it went well.
create function public.live_poll_release(p_run_id uuid, p_hold_seconds integer, p_ok boolean, p_next_wake timestamptz, p_summary jsonb)
returns void
language sql
set search_path = ''
as $$
  update public.live_poller p
     set lease_until = now() + make_interval(secs => p_hold_seconds),
         run_until = null,
         heartbeat_at = case when p_ok and p.holder = 'cloud' then now() else p.heartbeat_at end,
         mac_heartbeat_at = case when p_ok and p.holder = 'mac' then now() else p.mac_heartbeat_at end,
         cloud_waiting_at = case when p.holder = 'cloud' then null else p.cloud_waiting_at end,
         next_wake = coalesce(p_next_wake, p.next_wake),
         last_pass = coalesce(p_summary, p.last_pass),
         updated_at = now()
   where p.id = 1 and p.run_id = p_run_id;
$$;

-- Is this the cron token? (Reads Vault, so security definer; only the service role may call it.)
create function public.live_poll_check_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets s
     where s.name = 'live_games_cron_token' and s.decrypted_secret = p_token
  );
$$;

revoke all on function public.live_poll_claim(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.live_poll_release(uuid, integer, boolean, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.live_poll_check_token(text) from public, anon, authenticated;
grant execute on function public.live_poll_claim(text, uuid, integer) to service_role;
grant execute on function public.live_poll_release(uuid, integer, boolean, timestamptz, jsonb) to service_role;
grant execute on function public.live_poll_check_token(text) to service_role;

-- Vault: the function URL (not a secret, kept with the token) and a random token made here.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'live_games_function_url') then
    perform vault.create_secret('https://onrsnvfdrmdabdfpbmfv.supabase.co/functions/v1/live-games', 'live_games_function_url',
      'The live-games Edge Function, called by pg_cron job live-games');
  end if;
  if not exists (select 1 from vault.secrets where name = 'live_games_cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'live_games_cron_token',
      'Sent by pg_cron job live-games as x-live-games-token; checked by live_poll_check_token');
  end if;
end;
$$;

-- Every 2 minutes. The function decides whether there is anything to poll.
select cron.schedule(
  'live-games',
  '*/2 * * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'live_games_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-live-games-token', (select decrypted_secret from vault.decrypted_secrets where name = 'live_games_cron_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) as request_id;
  $cron$
);
