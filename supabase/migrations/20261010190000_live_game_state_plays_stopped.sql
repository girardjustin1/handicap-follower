-- Republished games: after a game ends TheRundown can republish its whole play-by-play
-- under new sequence numbers (FSU @ LOU, 2026-10-10: plays 1–172 came back as 173–345).
-- The pollers (supabase/functions/_shared/live-core.ts) drop plays that repeat stored
-- ones; when a whole fetch was copies they set plays_stopped_at, and later passes stop
-- fetching that game's plays (event reads still update its score and status).
--
-- Access is unchanged: live_game_state stays service role only.

alter table public.live_game_state add column plays_stopped_at timestamptz;

comment on column public.live_game_state.plays_stopped_at is
  'When a whole plays fetch for this event was copies of stored plays (TheRundown republished the game): no more plays fetches.';
