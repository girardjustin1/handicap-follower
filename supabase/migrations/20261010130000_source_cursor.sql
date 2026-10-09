-- X ingestion (engine/src/x.ts): where each source's timeline was last read up to.
--
--   cursor      X: the newest post id already ingested — the next run asks the X API for
--               posts with since_id = cursor. Only moved forward, and only after the posts
--               up to it were extracted and loaded. Null = never read (the first run uses
--               the ingest --since window instead). Unused for YouTube.
--   cursor_at   when the cursor last moved.
--
-- Written only by the engine (service role). The app's select policy on this table is
-- unchanged and the app never selects these columns; a post id is public anyway.

alter table public.handicapper_sources
  add column cursor text check (cursor ~ '^[0-9]+$'),
  add column cursor_at timestamptz;

comment on column public.handicapper_sources.cursor is
  'X: newest post id ingested (since_id for the next read). Engine-written; null = never read.';
