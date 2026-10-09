-- Account & settings: per-user settings and a Favorites list.
--
--   * profile_settings: one row per user. Missing row = the defaults below, so
--     the app upserts only what someone changes.
--       app_lock            ask for the PIN when the app opens (on by default)
--       show_votes          show my tails and fades on my profile (off: private first)
--       findable_by_handle  let people find me by @handle (on)
--   * favorites: handicappers you pinned ("never want to miss"). Private to you.
--
-- Both are owner-only under RLS (auth.jwt()->>'sub' is the Clerk user id), and
-- both go when the profile goes. Every grant is explicit: default privileges can
-- give anon/authenticated ALL on new objects, so each table starts from
-- "revoke all" and gets back only what the app needs. Nothing for anon.

-- ---------------------------------------------------------------------------
-- profile_settings
-- ---------------------------------------------------------------------------

create table public.profile_settings (
  user_id text primary key default (auth.jwt() ->> 'sub') references public.profiles (id) on delete cascade,
  app_lock boolean not null default true,
  show_votes boolean not null default false,
  findable_by_handle boolean not null default true,
  updated_at timestamptz not null default now()
);

create trigger profile_settings_touch before update on public.profile_settings
for each row execute function private.touch_updated_at();

alter table public.profile_settings enable row level security;

create policy "see your own settings" on public.profile_settings
  for select to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "add your own settings" on public.profile_settings
  for insert to authenticated with check (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "edit your own settings" on public.profile_settings
  for update to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub')) with check (user_id = ((select auth.jwt()) ->> 'sub'));

revoke all on public.profile_settings from public, anon, authenticated;
grant select on public.profile_settings to authenticated;
grant insert (user_id, app_lock, show_votes, findable_by_handle) on public.profile_settings to authenticated;
grant update (app_lock, show_votes, findable_by_handle) on public.profile_settings to authenticated;
grant all on public.profile_settings to service_role;

-- ---------------------------------------------------------------------------
-- favorites
-- ---------------------------------------------------------------------------

create table public.favorites (
  user_id text not null default (auth.jwt() ->> 'sub') references public.profiles (id) on delete cascade,
  handicapper_id uuid not null references public.handicappers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, handicapper_id)
);

-- The primary key covers user_id; this covers the other foreign key.
create index favorites_handicapper_id_idx on public.favorites (handicapper_id);

alter table public.favorites enable row level security;

create policy "see your own favorites" on public.favorites
  for select to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "add your own favorites" on public.favorites
  for insert to authenticated with check (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "remove your own favorites" on public.favorites
  for delete to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));

revoke all on public.favorites from public, anon, authenticated;
grant select, delete on public.favorites to authenticated;
grant insert (user_id, handicapper_id) on public.favorites to authenticated;
grant all on public.favorites to service_role;
