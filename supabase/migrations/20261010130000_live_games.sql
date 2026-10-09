-- Live games: the engine (`pnpm live-games`, service role) polls TheRundown while a game
-- on the board is live and stores the score and play-by-play here; the app's Game screen
-- and Board read them and follow Realtime.
--
--   * games        one row per TheRundown event the engine has polled: teams (the same
--                  display abbreviations as bet_legs), kickoff, status, score, period,
--                  clock, down & distance, quarter scores, venue, TV, and the pre-game
--                  main-line spread history when it was backfilled.
--   * game_plays   the play-by-play, one row per TheRundown play sequence.
--
-- Access: public game data, like the bets — signed-in users read it, anon gets nothing.
-- Only the service role writes (no insert/update/delete grant or policy for clients).
-- Every grant is stated revoke-then-grant. Both tables join the Realtime publication
-- (RLS still applies to what each subscriber receives).

create table public.games (
  rundown_event_id text primary key check (char_length(rundown_event_id) between 1 and 100),
  sport text not null,
  away_name text not null,
  home_name text not null,
  away_abbr text not null,
  home_abbr text not null,
  starts_at timestamptz not null,
  status text,                       -- TheRundown event_status, e.g. STATUS_IN_PROGRESS, STATUS_FINAL
  score_away integer,
  score_home integer,
  period integer,
  clock text,
  situation text,                    -- down & distance / possession text, when TheRundown gives one
  by_period jsonb not null default '{"away": [], "home": []}'::jsonb,
  venue text,
  broadcast text,
  spread_history jsonb,              -- { book, side, points: [{ t, line, price }] }, pre-game only
  updated_at timestamptz not null default now()
);
create index games_starts_at_idx on public.games (starts_at);

create table public.game_plays (
  event_id text not null references public.games (rundown_event_id) on delete cascade,
  seq integer not null,
  q integer not null,
  clock text,
  team text,                         -- display abbreviation of the team with the ball, if known
  type text not null,
  text text not null default '',
  scoring boolean not null default false,
  score_away integer not null default 0,
  score_home integer not null default 0,
  at timestamptz,
  yards integer,
  situation text,
  players jsonb not null default '[]'::jsonb,   -- [{ name, role }]
  primary key (event_id, seq)
);

comment on table public.games is
  'Score and status of games on the board, from TheRundown. Written only by the engine (pnpm live-games, service role); signed-in users read.';
comment on table public.game_plays is
  'Play-by-play for games, from TheRundown. Written only by the engine (pnpm live-games, service role); signed-in users read.';

alter table public.games enable row level security;
alter table public.game_plays enable row level security;
create policy "games are visible" on public.games for select to authenticated using (true);
create policy "plays are visible" on public.game_plays for select to authenticated using (true);

revoke all on public.games from public, anon, authenticated;
revoke all on public.game_plays from public, anon, authenticated;
grant select on public.games, public.game_plays to authenticated;
grant all on public.games, public.game_plays to service_role;

alter publication supabase_realtime add table public.games, public.game_plays;
