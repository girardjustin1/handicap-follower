-- Cloud X checks: the `x-checks` Edge Function checks the X accounts in X_CHECK_SCHEDULE
-- (supabase/functions/_shared/x-check.ts — Cody Brown) on a 15-minute schedule, and the Mac's
-- `pnpm ingest` checks them only when the cloud is quiet. Both run the same pass and keep their
-- state here, so either carries on where the other stopped and a post is extracted once.
--
--   * x_check_state  per account: the lease (holder, run_id, lease_until, run_until), the
--                    cloud's heartbeat_at (its last finished call, due or not), failing_since
--                    (a due cloud pass failed, was capped or lacked a key — the Mac covers),
--                    mac_heartbeat_at and last_pass (the last pass's summary).
--   * x_batches      each extraction (the posts and their bets, then the matched legs): the
--                    extraction cache, so matching or loading can fail and retry without a
--                    second Claude call. Stage lives in ingest_jobs (external_id = batch_id).
--   * x_check_spend  Claude $ and TheRundown data points per US Eastern day, per side; the
--                    cloud's daily caps are checked against its row.
--   * x_check_claim / x_check_release  take and give back an account's lease, atomically.
--   * x_check_add_spend                 add to the day's ledger, atomically.
--   * x_check_check_token               the Edge Function's check of the cron token.
--   * Vault: x_checks_function_url, and x_checks_cron_token — random, made right here in the
--     database; it is never in this file, the repo or a log.
--   * pg_cron job `x-checks`: 3,18,33,48 * * * * (X_CHECK_CRON in x-check.ts; the engine test
--     checks this schedule against it), pg_net POSTs to the function, which decides from the
--     US Eastern clock what is due. Created PAUSED (active = false): it is switched on once the
--     function's secrets are set and a dry pass is verified.
--
-- The cursor stays where it has always been: handicapper_sources.cursor.
--
-- Access: service role only. RLS on with no policies, every grant revoke-then-grant, and the
-- functions' execute revoked from public, anon and authenticated.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.x_check_state (
  slug text primary key check (slug ~ '^[a-z0-9_-]{1,40}$'),
  holder text check (holder in ('cloud', 'mac')),
  run_id uuid,
  lease_until timestamptz,            -- nobody else may check this account before this
  run_until timestamptz,              -- the holder's pass is running until this (null: done)
  heartbeat_at timestamptz,           -- the cloud's last finished call for this account
  failing_since timestamptz,          -- the cloud's due passes have not covered the account since
  mac_heartbeat_at timestamptz,       -- the Mac's last finished pass
  last_pass jsonb,                    -- the last pass's summary (counts, $, data points)
  updated_at timestamptz not null default now()
);
insert into public.x_check_state (slug) values ('codybrown') on conflict do nothing;

create table public.x_batches (
  batch_id text primary key check (char_length(batch_id) between 1 and 100),
  slug text not null check (slug ~ '^[a-z0-9_-]{1,40}$'),
  holder text not null check (holder in ('cloud', 'mac')),
  file jsonb not null,                -- the batch: posts, bets, usage (x-core.ts BatchFile)
  matched jsonb,                      -- the matched legs, once matched
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index x_batches_slug_created on public.x_batches (slug, created_at);

create table public.x_check_spend (
  day date not null,                  -- US Eastern
  holder text not null check (holder in ('cloud', 'mac')),
  claude_usd numeric(10, 4) not null default 0,
  rundown_points integer not null default 0,
  passes integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, holder)
);

comment on table public.x_check_state is
  'X checks lease and heartbeat per account: the cloud x-checks function checks; the Mac backs up when heartbeat_at is stale or failing_since is set. Service role only.';
comment on table public.x_batches is
  'X extractions (posts + bets, then matched legs) — the extraction cache shared by the cloud and the Mac. Service role only.';
comment on table public.x_check_spend is
  'X checks spend per US Eastern day and side (Claude USD, TheRundown data points); the cloud daily caps read it. Service role only.';

alter table public.x_check_state enable row level security;
alter table public.x_batches enable row level security;
alter table public.x_check_spend enable row level security;

revoke all on public.x_check_state from public, anon, authenticated;
revoke all on public.x_batches from public, anon, authenticated;
revoke all on public.x_check_spend from public, anon, authenticated;
grant all on public.x_check_state, public.x_batches, public.x_check_spend to service_role;

-- Take an account's lease: free, expired, or already this holder's with no pass of its own running.
create function public.x_check_claim(p_slug text, p_holder text, p_run_id uuid, p_run_seconds integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  r public.x_check_state;
begin
  if p_holder not in ('cloud', 'mac') then raise exception 'unknown holder %', p_holder; end if;
  insert into public.x_check_state (slug) values (p_slug) on conflict do nothing;
  update public.x_check_state s
     set holder = p_holder, run_id = p_run_id,
         lease_until = now() + make_interval(secs => p_run_seconds),
         run_until = now() + make_interval(secs => p_run_seconds),
         updated_at = now()
   where s.slug = p_slug
     and (s.lease_until is null or s.lease_until <= now()
          or (s.holder = p_holder and (s.run_until is null or s.run_until <= now())))
  returning * into r;
  if found then
    return jsonb_build_object('claimed', true, 'holder', r.holder, 'lease_until', r.lease_until);
  end if;
  select * into r from public.x_check_state s where s.slug = p_slug;
  return jsonb_build_object('claimed', false, 'holder', r.holder, 'lease_until', r.lease_until);
end;
$$;

-- Finish a pass or a tick. p_ok: it finished (the holder's heartbeat). p_covering (cloud only):
-- true clears failing_since, false sets it (if unset), null leaves it. A tick's summary
-- ({"tick": true}) doesn't replace the last pass's.
create function public.x_check_release(p_slug text, p_run_id uuid, p_ok boolean, p_covering boolean, p_summary jsonb)
returns void
language sql
set search_path = ''
as $$
  update public.x_check_state s
     set lease_until = now(),
         run_until = null,
         heartbeat_at = case when p_ok and s.holder = 'cloud' then now() else s.heartbeat_at end,
         mac_heartbeat_at = case when p_ok and s.holder = 'mac' then now() else s.mac_heartbeat_at end,
         failing_since = case
           when s.holder <> 'cloud' or p_covering is null then s.failing_since
           when p_covering then null
           else coalesce(s.failing_since, now()) end,
         last_pass = case when p_summary ? 'tick' then s.last_pass else coalesce(p_summary, s.last_pass) end,
         updated_at = now()
   where s.slug = p_slug and s.run_id = p_run_id;
$$;

-- Add to the day's ledger.
create function public.x_check_add_spend(p_day date, p_holder text, p_usd numeric, p_points integer, p_passes integer)
returns void
language sql
set search_path = ''
as $$
  insert into public.x_check_spend as t (day, holder, claude_usd, rundown_points, passes)
  values (p_day, p_holder, greatest(p_usd, 0), greatest(p_points, 0), greatest(p_passes, 0))
  on conflict (day, holder) do update
     set claude_usd = t.claude_usd + excluded.claude_usd,
         rundown_points = t.rundown_points + excluded.rundown_points,
         passes = t.passes + excluded.passes,
         updated_at = now();
$$;

-- Is this the cron token? (Reads Vault, so security definer; only the service role may call it.)
create function public.x_check_check_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets s
     where s.name = 'x_checks_cron_token' and s.decrypted_secret = p_token
  );
$$;

revoke all on function public.x_check_claim(text, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.x_check_release(text, uuid, boolean, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.x_check_add_spend(date, text, numeric, integer, integer) from public, anon, authenticated;
revoke all on function public.x_check_check_token(text) from public, anon, authenticated;
grant execute on function public.x_check_claim(text, text, uuid, integer) to service_role;
grant execute on function public.x_check_release(text, uuid, boolean, boolean, jsonb) to service_role;
grant execute on function public.x_check_add_spend(date, text, numeric, integer, integer) to service_role;
grant execute on function public.x_check_check_token(text) to service_role;

-- Vault: the function URL (not a secret, kept with the token) and a random token made here.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'x_checks_function_url') then
    perform vault.create_secret('https://onrsnvfdrmdabdfpbmfv.supabase.co/functions/v1/x-checks', 'x_checks_function_url',
      'The x-checks Edge Function, called by pg_cron job x-checks');
  end if;
  if not exists (select 1 from vault.secrets where name = 'x_checks_cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'x_checks_cron_token',
      'Sent by pg_cron job x-checks as x-x-checks-token; checked by x_check_check_token');
  end if;
end;
$$;

-- Every 15 minutes at :03/:18/:33/:48 (UTC; the function reads the ET clock). Paused until verified.
select cron.schedule(
  'x-checks',
  '3,18,33,48 * * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'x_checks_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-x-checks-token', (select decrypted_secret from vault.decrypted_secrets where name = 'x_checks_cron_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) as request_id;
  $cron$
);
select cron.alter_job((select jobid from cron.job where jobname = 'x-checks'), active := false);
