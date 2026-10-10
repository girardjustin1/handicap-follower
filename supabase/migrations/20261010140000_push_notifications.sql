-- Web Push: alerts reach the phone's lock screen, not only the Inbox.
--
--   * push_subscriptions  one row per browser/device that turned notifications on (the Web
--                         Push endpoint + its two encryption keys). Owner-only: you can add,
--                         see and remove only your own; nobody can edit a row. The engine
--                         (`pnpm push`, service role) reads every row to send, records the
--                         last success / failure count, and deletes endpoints the push
--                         service says are gone (404/410).
--                         endpoint is unique across everyone. If a browser that belonged to
--                         someone else signs in as you, your insert conflicts with a row you
--                         can't see; the app then drops that browser subscription and makes a
--                         fresh one (new endpoint), and the old row is pruned on its next 410.
--   * profile_settings    per-kind opt-ins: push_new_call, push_results, push_line_moves
--                         (on), push_daily (off: The Daily ROAR stays in the Inbox unless you
--                         ask for it). The master switch is "does this device have a
--                         subscription"; these say which kinds it gets.
--   * notifications       pushed_at: when `pnpm push` handled the row (sent, or nothing to
--                         send: no device, kind turned off, or too old), so a second run sends
--                         nothing. push_devices: how many devices it reached.
--
-- Every grant is explicit: default privileges can give anon/authenticated ALL on new
-- objects, so each object starts from "revoke all" and gets back only what the app needs.

-- ---------------------------------------------------------------------------
-- push_subscriptions
-- ---------------------------------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.jwt() ->> 'sub') references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0 check (failures >= 0)
);

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

comment on table public.push_subscriptions is
  'Web Push endpoints, one per device that turned notifications on. Owner adds/sees/removes; the engine (service role) sends and prunes.';

alter table public.push_subscriptions enable row level security;

create policy "see your own devices" on public.push_subscriptions
  for select to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "add your own device" on public.push_subscriptions
  for insert to authenticated with check (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "remove your own device" on public.push_subscriptions
  for delete to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));

revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant insert (user_id, endpoint, p256dh, auth, user_agent) on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- ---------------------------------------------------------------------------
-- profile_settings: per-kind opt-ins
-- ---------------------------------------------------------------------------

alter table public.profile_settings
  add column push_new_call boolean not null default true,
  add column push_results boolean not null default true,
  add column push_line_moves boolean not null default true,
  add column push_daily boolean not null default false;

comment on column public.profile_settings.push_new_call is 'Push: a handicapper you follow makes a call.';
comment on column public.profile_settings.push_results is 'Push: a call you tailed is graded.';
comment on column public.profile_settings.push_line_moves is 'Push: the line moves on a call you tailed.';
comment on column public.profile_settings.push_daily is 'Push: The Daily ROAR summary.';

-- Restated whole (revoke-then-grant) with the new columns.
revoke all on public.profile_settings from public, anon, authenticated;
grant select on public.profile_settings to authenticated;
grant insert (user_id, app_lock, show_votes, findable_by_handle, push_new_call, push_results, push_line_moves, push_daily)
  on public.profile_settings to authenticated;
grant update (app_lock, show_votes, findable_by_handle, push_new_call, push_results, push_line_moves, push_daily)
  on public.profile_settings to authenticated;
grant all on public.profile_settings to service_role;

-- ---------------------------------------------------------------------------
-- notifications: push bookkeeping
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column pushed_at timestamptz,
  add column push_devices smallint;

comment on column public.notifications.pushed_at is 'When pnpm push handled this row (sent, or nothing to send). Null = not yet.';
comment on column public.notifications.push_devices is 'How many devices the push reached (0 = none).';

-- pnpm push's queue: rows not handled yet.
create index notifications_unpushed_idx on public.notifications (created_at) where pushed_at is null;

-- Grants unchanged in effect, restated: signed-in users read their rows and set only read_at.
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;
