-- Discord messages captured by ROAR Capture (mac/RoarCapture), synced by
-- `pnpm discord-import` (engine/src/discord-import.ts).
--
-- captured_messages  one row per notification the app kept (its sha256 `hash` is unique).
--                    status: new → extracted | no_bets → loaded, or needs_mapping (no
--                    handicapper to file it under), or failed (attempts counts failures).
--                    `bets` / `matched` cache the extraction and match, so a message is
--                    never sent to Claude twice. Service role only: RLS on, no policies
--                    (the Security Advisor's "RLS enabled, no policy" note is expected).
-- moments            source_kind 'discord': no episode, no t, no post URL (a Discord
--                    message link isn't known from a notification); external_id is
--                    'discord:<hash>'. `source_label` is what the app shows, e.g. '#🏈-nfl-picks'.

alter table public.moments drop constraint moments_check;
alter table public.moments add constraint moments_check check (
  (source_kind = 'youtube' and episode_id is not null and t_seconds is not null)
  or (source_kind = 'x' and post_url is not null)
  or (source_kind = 'discord' and episode_id is null and t_seconds is null and external_id is not null)
);
alter table public.moments add column source_label text check (char_length(source_label) <= 120);
comment on column public.moments.source_label is 'Where a Discord moment was posted, e.g. "#nfl-picks". Engine-written; null for YouTube and X.';

create table public.captured_messages (
  id uuid primary key default gen_random_uuid(),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  local_id bigint,
  captured_at timestamptz not null,
  delivered_at timestamptz,
  capture_source text not null check (capture_source in ('A', 'B')),
  app text not null,
  server text,
  channel text,
  author text,
  title text not null,
  body text not null,
  raw jsonb not null default '{}'::jsonb,
  status text not null default 'new' check (status in ('new', 'no_bets', 'extracted', 'needs_mapping', 'loaded', 'failed')),
  bets jsonb,
  matched jsonb,
  image_check text,
  attempts integer not null default 0 check (attempts >= 0),
  error text,
  moment_id uuid references public.moments (id) on delete set null,
  handicapper_id uuid references public.handicappers (id) on delete set null,
  extracted_at timestamptz,
  loaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index captured_messages_status_idx on public.captured_messages (status, captured_at desc);
create index captured_messages_moment_idx on public.captured_messages (moment_id);
create index captured_messages_handicapper_idx on public.captured_messages (handicapper_id);

create function private.touch_captured_messages() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger captured_messages_touch before update on public.captured_messages
for each row execute function private.touch_captured_messages();

alter table public.captured_messages enable row level security;
comment on table public.captured_messages is
  'Discord notifications captured by ROAR Capture on the owner''s Mac. Service role only (engine discord-import); RLS on with no policies on purpose.';

revoke all on public.captured_messages from public, anon, authenticated;
grant all on public.captured_messages to service_role;
revoke all on function private.touch_captured_messages() from public, anon, authenticated;
