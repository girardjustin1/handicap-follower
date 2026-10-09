-- Ingest automation: ingest_jobs becomes one row per video that engine/src/ingest.ts
-- moves through captions → extract → match → load.
--
--   external_id        YouTube video id (backfilled from source_url for older rows)
--   title, aired_on    what the show is, and its US-Eastern air date
--   stage              adds waiting_for_captions (live / still processing), needs_whisper
--                      (no captions; paid transcription not yet approved) and loading
--   failed_step        the step a failed job stopped at
--   attempts           failures so far; at 3 the job is marked permanent_failure and
--                      skipped until someone clears the flag
--   est_cost_usd       the dry-run estimate before spending
--   input_tokens,      what extract actually used — the history that the next run's
--   output_tokens      estimates are learned from (cost_usd stays the real spend)
--
-- Access is unchanged: RLS stays on with no policies, so only the service role (the
-- engine, with the secret key) can read or write it. That is deliberate — the Security
-- Advisor's "RLS enabled, no policy" note for this table is expected. Grants are
-- re-stated revoke-then-grant so nothing for anon/authenticated can creep in.

alter table public.ingest_jobs
  add column external_id text,
  add column title text,
  add column aired_on date,
  add column failed_step text,
  add column attempts integer not null default 0 check (attempts >= 0),
  add column permanent_failure boolean not null default false,
  add column est_cost_usd numeric(8, 4),
  add column input_tokens integer check (input_tokens >= 0),
  add column output_tokens integer check (output_tokens >= 0);

alter table public.ingest_jobs drop constraint ingest_jobs_stage_check;
alter table public.ingest_jobs add constraint ingest_jobs_stage_check check (
  stage in ('queued', 'waiting_for_captions', 'needs_whisper', 'transcribing', 'extracting', 'matching', 'loading', 'done', 'failed')
);

update public.ingest_jobs
set external_id = substring(source_url from '[?&]v=([A-Za-z0-9_-]{11})')
where external_id is null and source_kind = 'youtube';

-- ingest.ts looks up the latest job per video.
create index ingest_jobs_external_id_idx on public.ingest_jobs (source_kind, external_id, created_at desc);

comment on table public.ingest_jobs is
  'Engine bookkeeping, one row per video ingest. RLS on with no policies on purpose: service role only.';

revoke all on public.ingest_jobs from public, anon, authenticated;
grant all on public.ingest_jobs to service_role;
