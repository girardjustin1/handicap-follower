-- Alerts: the engine (`pnpm notify`, service role) writes real notifications; the app's
-- Inbox reads them live.
--
--   * notice_kind            gains new_call | line_moved | result | daily (what notify writes).
--                            The old values (bet, live, line, reply) stay in the enum, unused.
--                            ADD VALUE is fine in this transaction because nothing below uses
--                            the new values.
--   * notifications.dedupe_key  what the row is about (an idea id, idea:book:line, a date, or
--                            group:<hash> for a grouped row). Unique per user + kind + key,
--                            so re-running notify can never insert the same alert twice.
--   * notifications.covers   every target a row speaks for (a grouped "Kostos called 3 bets"
--                            covers 3 idea ids), so a later run doesn't re-send one of them.
--   * bet_ideas.confirmed_at when the idea became confirmed (insert as confirmed, or a review
--                            confirm), kept by a trigger. notify looks for ideas confirmed
--                            since its last run; existing confirmed ideas get created_at.
--   * notify_runs            notify's own bookkeeping: one row per run (scope, window,
--                            counts). Service role only.
--
-- Access: notifications stay owner-only to read and to mark read (only read_at is
-- updatable); there is no insert or delete policy or grant for signed-in users, so only
-- the service role writes them. Every grant is restated revoke-then-grant.

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------

alter type public.notice_kind add value if not exists 'new_call';
alter type public.notice_kind add value if not exists 'line_moved';
alter type public.notice_kind add value if not exists 'result';
alter type public.notice_kind add value if not exists 'daily';

alter table public.notifications
  add column dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),
  add column covers text[] not null default '{}',
  add constraint notifications_dedupe_key unique (user_id, kind, dedupe_key);

-- The 🔔 count: unread rows per user.
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

comment on table public.notifications is
  'Inbox alerts. Written only by the engine (pnpm notify, service role); each user reads and marks read only their own.';
comment on column public.notifications.dedupe_key is 'What the alert is about; unique per user + kind, so notify is idempotent.';
comment on column public.notifications.covers is 'Every target this alert speaks for (idea ids, idea:book:line keys, a date).';

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- ---------------------------------------------------------------------------
-- bet_ideas.confirmed_at
-- ---------------------------------------------------------------------------

alter table public.bet_ideas add column confirmed_at timestamptz;
update public.bet_ideas set confirmed_at = created_at where review_status = 'confirmed';
create index bet_ideas_confirmed_at_idx on public.bet_ideas (confirmed_at) where confirmed_at is not null;

create function private.stamp_confirmed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.review_status = 'confirmed' then
    if tg_op = 'INSERT' or old.review_status is distinct from 'confirmed' then
      new.confirmed_at := now();
    else
      new.confirmed_at := old.confirmed_at;
    end if;
  else
    new.confirmed_at := null;
  end if;
  return new;
end $$;
revoke all on function private.stamp_confirmed() from public, anon, authenticated;

create trigger bet_ideas_stamp_confirmed
  before insert or update of review_status, confirmed_at on public.bet_ideas
  for each row execute function private.stamp_confirmed();

-- ---------------------------------------------------------------------------
-- notify_runs (engine bookkeeping)
-- ---------------------------------------------------------------------------

create table public.notify_runs (
  id bigint generated always as identity primary key,
  scope text not null default 'all',                 -- 'all', or 'user:<clerk id>' for a scoped test run
  dry_run boolean not null default false,
  since timestamptz not null,                        -- the window start this run used
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  counts jsonb not null default '{}'::jsonb,         -- { new_call, result, line_moved, daily }
  error text
);
create index notify_runs_scope_idx on public.notify_runs (scope, started_at desc);

comment on table public.notify_runs is
  'pnpm notify bookkeeping: one row per run. Service role only; the next full run starts from the last finished one.';

alter table public.notify_runs enable row level security;
create policy "no client access" on public.notify_runs for all to anon, authenticated using (false) with check (false);

revoke all on public.notify_runs from public, anon, authenticated;
revoke all on sequence public.notify_runs_id_seq from public, anon, authenticated;
grant all on public.notify_runs to service_role;
grant usage, select on sequence public.notify_runs_id_seq to service_role;
