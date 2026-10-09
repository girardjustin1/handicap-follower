-- Saved (♥) bets, show moments and games follow the account instead of the device.
--
--   * saves: one row per thing you hearted. Handicappers are NOT here: a hearted
--     handicapper is a Favorite (public.favorites, account-settings migration).
--       kind       'bet' (a bet idea), 'moment' (a show moment or X post), 'game'
--       target_id  the bet idea / moment uuid, or a game key: a saved TheRundown game
--                  page id (e.g. 'tb-dal-2026-10-08') or a real game's stable key
--                  (sport-away-home-kickoff, e.g. 'nfl-tb-dal-202610090015'). Text, no
--                  foreign key: the app skips saves whose content is gone, and the
--                  engine can reload an idea without breaking anyone's Saved list.
--       created_at when it was saved. The app may send it once, to carry over the
--                  time of a save made on this device before saves had a table.
--   * Owner-only under RLS; goes when the profile goes.
--   * Not in Realtime on purpose: Realtime can't apply RLS to DELETE events, so an
--     unsave would broadcast its primary key (user id + what was saved) to every
--     subscriber. The app re-reads saves when it comes back to the foreground instead.
--
-- Every grant is explicit: default privileges can give anon/authenticated ALL on new
-- objects, so the table starts from "revoke all".

create table public.saves (
  user_id text not null default (auth.jwt() ->> 'sub') references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('bet', 'moment', 'game')),
  target_id text not null check (char_length(target_id) between 1 and 120),
  created_at timestamptz not null default now() check (created_at <= now() + interval '5 minutes'),
  primary key (user_id, kind, target_id)
);

comment on table public.saves is 'Hearted bets, moments and games. Private to their owner. Handicappers live in favorites.';

alter table public.saves enable row level security;

create policy "see your own saves" on public.saves
  for select to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "save as yourself" on public.saves
  for insert to authenticated with check (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "unsave your own" on public.saves
  for delete to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));

revoke all on public.saves from public, anon, authenticated;
grant select, delete on public.saves to authenticated;
grant insert (user_id, kind, target_id, created_at) on public.saves to authenticated;
grant all on public.saves to service_role;
