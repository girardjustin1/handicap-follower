-- Handicap Follower — initial schema.
--
-- Who can do what:
--   * Signing in is Clerk (Supabase third-party auth). A user's id is the Clerk
--     user id: (select auth.jwt()->>'sub').
--   * Signed-in users can read the bet content and the public social layer, and
--     write only their own rows (profile, follows, takes, replies, reactions).
--   * Bets, moments, lines and results are written by the engine with the secret
--     key (service_role), never by the app.
--   * "Automatically expose new tables" is off, so every grant below is explicit.
--     RLS is on for every table (automatic RLS + explicit enable).

-- ---------------------------------------------------------------------------
-- Housekeeping
-- ---------------------------------------------------------------------------

-- The automatic-RLS helper must not be callable through the Data API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Internal trigger functions live outside the exposed schema.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.source_kind as enum ('youtube', 'x');
create type public.attribution as enum ('own', 'guest', 'lean');
create type public.bet_type as enum ('spread', 'moneyline', 'total', 'player_prop', 'anytime_td', 'teaser', 'parlay');
create type public.bet_result as enum ('pending', 'won', 'lost', 'push', 'void');
create type public.match_status as enum ('matched', 'ambiguous', 'unmatched');
create type public.review_status as enum ('needs_review', 'confirmed', 'rejected');
create type public.link_depth as enum ('slip', 'event', 'none');
create type public.vote as enum ('tail', 'fade');
create type public.thread_kind as enum ('take', 'moment');
create type public.reaction_target as enum ('take', 'moment', 'reply');
create type public.notice_kind as enum ('bet', 'live', 'line', 'reply');

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

create table public.profiles (
  id text primary key default (auth.jwt()->>'sub'),          -- Clerk user id
  handle text not null unique check (handle ~ '^[A-Za-z0-9_]{3,30}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  hue text not null default '#2F4BFF' check (hue ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);

create table public.handicappers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  handle text not null,
  tagline text not null default '',
  bio text not null default '',
  hue text not null default '#2F4BFF',
  verified boolean not null default false,
  followers integer not null default 0,                       -- maintained by trigger
  created_at timestamptz not null default now()
);

create table public.handicapper_sources (
  id uuid primary key default gen_random_uuid(),
  handicapper_id uuid not null references public.handicappers (id) on delete cascade,
  kind public.source_kind not null,
  label text not null,
  url text not null,
  external_id text,                                            -- X user id / YouTube channel id
  unique (kind, external_id)
);
create index on public.handicapper_sources (handicapper_id);

-- ---------------------------------------------------------------------------
-- What was said
-- ---------------------------------------------------------------------------

create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  handicapper_id uuid not null references public.handicappers (id) on delete cascade,
  external_id text not null unique,                            -- YouTube video id
  title text not null,
  video_url text not null,
  started_at timestamptz not null,
  duration_sec integer,
  created_at timestamptz not null default now()
);
create index on public.episodes (handicapper_id, started_at desc);

create table public.moments (
  id uuid primary key default gen_random_uuid(),
  handicapper_id uuid not null references public.handicappers (id) on delete cascade,
  source_kind public.source_kind not null,
  episode_id uuid references public.episodes (id) on delete cascade,
  t_seconds integer check (t_seconds >= 0),
  post_url text,
  external_id text unique,                                     -- X post id
  posted_at timestamptz not null,
  text text not null,
  created_at timestamptz not null default now(),
  check (
    (source_kind = 'youtube' and episode_id is not null and t_seconds is not null)
    or (source_kind = 'x' and post_url is not null)
  )
);
create index on public.moments (handicapper_id, posted_at desc);
create index on public.moments (episode_id);

-- ---------------------------------------------------------------------------
-- Bets
-- ---------------------------------------------------------------------------

create table public.bet_ideas (
  id uuid primary key default gen_random_uuid(),
  handicapper_id uuid not null references public.handicappers (id) on delete cascade,
  moment_id uuid not null references public.moments (id) on delete cascade,
  attribution public.attribution not null,
  guest_name text,
  guest_handicapper_id uuid references public.handicappers (id) on delete set null,
  bet_type public.bet_type not null,
  teaser_points numeric(4, 1),
  stated_price integer,
  match_status public.match_status not null default 'unmatched',
  market_label text,
  review_status public.review_status not null default 'needs_review',
  extraction_confidence numeric(3, 2) check (extraction_confidence between 0 and 1),
  result public.bet_result not null default 'pending',
  graded_at timestamptz,
  tails integer not null default 0,                            -- maintained by trigger
  fades integer not null default 0,                            -- maintained by trigger
  comments integer not null default 0,                         -- maintained by trigger
  created_at timestamptz not null default now(),
  check (attribution <> 'guest' or guest_name is not null)
);
create index on public.bet_ideas (moment_id);
create index on public.bet_ideas (handicapper_id, created_at desc);
create index on public.bet_ideas (guest_handicapper_id);

create table public.bet_legs (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.bet_ideas (id) on delete cascade,
  position smallint not null default 0,
  sport text not null check (sport in ('NFL', 'NCAAF', 'MLB', 'NBA', 'NHL')),
  away text not null,
  home text not null,
  away_abbr text not null,
  home_abbr text not null,
  starts_at timestamptz not null,
  selection text not null,
  stated_line numeric(6, 1),
  rundown_event_id text,
  rundown_market_id integer,
  rundown_participant_id text,
  result public.bet_result not null default 'pending',
  unique (idea_id, position)
);
create index on public.bet_legs (rundown_event_id);

create table public.idea_reasons (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.bet_ideas (id) on delete cascade,
  position smallint not null default 0,
  text text not null,
  t_seconds integer check (t_seconds >= 0),
  unique (idea_id, position)
);

create table public.line_snapshots (
  id bigint generated always as identity primary key,
  idea_id uuid not null references public.bet_ideas (id) on delete cascade,
  leg_id uuid references public.bet_legs (id) on delete cascade,
  book text not null,
  line numeric(6, 1),
  price integer not null,
  link_depth public.link_depth not null default 'none',
  link_url text,
  captured_at timestamptz not null default now()
);
create index on public.line_snapshots (idea_id, book, captured_at desc);
create index on public.line_snapshots (leg_id);

-- Latest price per idea and book.
create view public.current_lines with (security_invoker = on) as
select distinct on (idea_id, book)
  idea_id, leg_id, book, line, price, link_depth, link_url, captured_at
from public.line_snapshots
order by idea_id, book, captured_at desc;

-- ---------------------------------------------------------------------------
-- Social layer
-- ---------------------------------------------------------------------------

create table public.follows (
  user_id text not null default (auth.jwt()->>'sub') references public.profiles (id) on delete cascade,
  target_kind text not null check (target_kind in ('handicapper', 'user')),
  target_id text not null,                                     -- handicappers.id (uuid text) or profiles.id
  created_at timestamptz not null default now(),
  primary key (user_id, target_kind, target_id)
);
create index on public.follows (target_kind, target_id);

-- A user's position on a bet: tail/fade plus an optional note. One per user per bet.
create table public.takes (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.bet_ideas (id) on delete cascade,
  author_id text not null default (auth.jwt()->>'sub') references public.profiles (id) on delete cascade,
  action public.vote,
  text text check (char_length(text) between 1 and 1000),
  is_private boolean not null default true,                    -- a vote with no note is only visible to its author
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (idea_id, author_id),
  check (action is not null or text is not null)
);
create index on public.takes (author_id, created_at desc);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  parent_kind public.thread_kind not null,
  take_id uuid references public.takes (id) on delete cascade,
  moment_id uuid references public.moments (id) on delete cascade,
  author_id text not null default (auth.jwt()->>'sub') references public.profiles (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now(),
  check (
    (parent_kind = 'take' and take_id is not null and moment_id is null)
    or (parent_kind = 'moment' and moment_id is not null and take_id is null)
  )
);
create index on public.replies (take_id, created_at);
create index on public.replies (moment_id, created_at);
create index on public.replies (author_id);

create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  target_kind public.reaction_target not null,
  target_id uuid not null,
  user_id text not null default (auth.jwt()->>'sub') references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '🔒', '💰', '🧠', '😬', '🫡', '👎', '🤡')),
  created_at timestamptz not null default now(),
  unique (target_kind, target_id, user_id, emoji)
);
create index on public.reactions (user_id);

create view public.reaction_counts with (security_invoker = on) as
select target_kind, target_id, emoji, count(*)::integer as n
from public.reactions
group by target_kind, target_id, emoji;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles (id) on delete cascade,
  kind public.notice_kind not null,
  title text not null,
  body text not null,
  idea_id uuid references public.bet_ideas (id) on delete cascade,
  handicapper_id uuid references public.handicappers (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);
create index on public.notifications (idea_id);
create index on public.notifications (handicapper_id);

-- Engine bookkeeping (no app access).
create table public.ingest_jobs (
  id uuid primary key default gen_random_uuid(),
  source_kind public.source_kind not null,
  handicapper_id uuid references public.handicappers (id) on delete set null,
  source_url text not null,
  stage text not null default 'queued' check (stage in ('queued', 'transcribing', 'extracting', 'matching', 'done', 'failed')),
  picks_found integer not null default 0,
  needs_review integer not null default 0,
  error text,
  cost_usd numeric(8, 4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.ingest_jobs (handicapper_id);

-- ---------------------------------------------------------------------------
-- Counters (tails, fades, comments, followers) — kept in sync by triggers so the
-- app never counts rows it isn't allowed to see (private votes still count).
-- ---------------------------------------------------------------------------

create function private.take_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.bet_ideas set
      tails = tails - case when old.action = 'tail' then 1 else 0 end,
      fades = fades - case when old.action = 'fade' then 1 else 0 end,
      comments = comments - case when old.text is not null and not old.is_private then 1 else 0 end
    where id = old.idea_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.bet_ideas set
      tails = tails + case when new.action = 'tail' then 1 else 0 end,
      fades = fades + case when new.action = 'fade' then 1 else 0 end,
      comments = comments + case when new.text is not null and not new.is_private then 1 else 0 end
    where id = new.idea_id;
  end if;
  return null;
end $$;

create trigger takes_counts after insert or update or delete on public.takes
for each row execute function private.take_counts();

create function private.reply_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.replies;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.parent_kind = 'take' then
    update public.bet_ideas set comments = comments + case when tg_op = 'INSERT' then 1 else -1 end
    where id = (select t.idea_id from public.takes t where t.id = r.take_id);
  end if;
  return null;
end $$;

create trigger replies_counts after insert or delete on public.replies
for each row execute function private.reply_counts();

create function private.follow_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  f public.follows;
begin
  if tg_op = 'DELETE' then f := old; else f := new; end if;
  if f.target_kind = 'handicapper' then
    update public.handicappers set followers = followers + case when tg_op = 'INSERT' then 1 else -1 end
    where id::text = f.target_id;
  end if;
  return null;
end $$;

create trigger follows_counts after insert or delete on public.follows
for each row execute function private.follow_counts();

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger takes_touch before update on public.takes
for each row execute function private.touch_updated_at();
create trigger ingest_jobs_touch before update on public.ingest_jobs
for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.handicappers enable row level security;
alter table public.handicapper_sources enable row level security;
alter table public.episodes enable row level security;
alter table public.moments enable row level security;
alter table public.bet_ideas enable row level security;
alter table public.bet_legs enable row level security;
alter table public.idea_reasons enable row level security;
alter table public.line_snapshots enable row level security;
alter table public.follows enable row level security;
alter table public.takes enable row level security;
alter table public.replies enable row level security;
alter table public.reactions enable row level security;
alter table public.notifications enable row level security;
alter table public.ingest_jobs enable row level security;   -- no policies: engine only

-- Profiles: anyone signed in can see them; you can create and edit only yours.
create policy "profiles are visible to signed-in users" on public.profiles
  for select to authenticated using (true);
create policy "create your own profile" on public.profiles
  for insert to authenticated with check (id = (select auth.jwt()->>'sub'));
create policy "edit your own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.jwt()->>'sub')) with check (id = (select auth.jwt()->>'sub'));

-- Bet content: readable by signed-in users (rejected extractions stay hidden).
create policy "handicappers are visible" on public.handicappers for select to authenticated using (true);
create policy "sources are visible" on public.handicapper_sources for select to authenticated using (true);
create policy "episodes are visible" on public.episodes for select to authenticated using (true);
create policy "moments are visible" on public.moments for select to authenticated using (true);
create policy "bet ideas are visible unless rejected" on public.bet_ideas
  for select to authenticated using (review_status <> 'rejected');
create policy "bet legs follow their idea" on public.bet_legs
  for select to authenticated using (exists (select 1 from public.bet_ideas i where i.id = idea_id));
create policy "reasons follow their idea" on public.idea_reasons
  for select to authenticated using (exists (select 1 from public.bet_ideas i where i.id = idea_id));
create policy "lines follow their idea" on public.line_snapshots
  for select to authenticated using (exists (select 1 from public.bet_ideas i where i.id = idea_id));

-- Follows: private to you.
create policy "see your own follows" on public.follows
  for select to authenticated using (user_id = (select auth.jwt()->>'sub'));
create policy "follow as yourself" on public.follows
  for insert to authenticated with check (user_id = (select auth.jwt()->>'sub'));
create policy "unfollow your own" on public.follows
  for delete to authenticated using (user_id = (select auth.jwt()->>'sub'));

-- Takes: public ones visible to all; private votes only to their author.
create policy "see public takes and your own" on public.takes
  for select to authenticated using (not is_private or author_id = (select auth.jwt()->>'sub'));
create policy "post your own take" on public.takes
  for insert to authenticated with check (author_id = (select auth.jwt()->>'sub'));
create policy "edit your own take" on public.takes
  for update to authenticated
  using (author_id = (select auth.jwt()->>'sub')) with check (author_id = (select auth.jwt()->>'sub'));
create policy "delete your own take" on public.takes
  for delete to authenticated using (author_id = (select auth.jwt()->>'sub'));

-- Replies: visible to all; you can reply only on things you can see.
create policy "replies are visible" on public.replies for select to authenticated using (true);
create policy "reply as yourself on visible posts" on public.replies
  for insert to authenticated with check (
    author_id = (select auth.jwt()->>'sub')
    and (
      (parent_kind = 'take' and exists (select 1 from public.takes t where t.id = take_id))
      or (parent_kind = 'moment' and exists (select 1 from public.moments m where m.id = moment_id))
    )
  );
create policy "delete your own reply" on public.replies
  for delete to authenticated using (author_id = (select auth.jwt()->>'sub'));

-- Reactions: visible to all; add/remove your own.
create policy "reactions are visible" on public.reactions for select to authenticated using (true);
create policy "react as yourself" on public.reactions
  for insert to authenticated with check (user_id = (select auth.jwt()->>'sub'));
create policy "remove your own reaction" on public.reactions
  for delete to authenticated using (user_id = (select auth.jwt()->>'sub'));

-- Notifications: yours only; you can mark them read.
create policy "see your notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.jwt()->>'sub'));
create policy "mark your notifications read" on public.notifications
  for update to authenticated
  using (user_id = (select auth.jwt()->>'sub')) with check (user_id = (select auth.jwt()->>'sub'));

-- ---------------------------------------------------------------------------
-- Grants (explicit, since new tables are not auto-exposed). Nothing for anon.
-- ---------------------------------------------------------------------------

-- Start from nothing: default privileges can hand anon/authenticated full access
-- to new tables, so strip it and grant back only what each table needs.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.handicappers, public.handicapper_sources, public.episodes, public.moments,
  public.bet_ideas, public.bet_legs, public.idea_reasons, public.line_snapshots,
  public.current_lines, public.reaction_counts
  to authenticated;

grant select, insert on public.profiles to authenticated;
grant update (handle, display_name, hue) on public.profiles to authenticated;

grant select, insert, delete on public.follows to authenticated;

grant select, insert, delete on public.takes to authenticated;
grant update (action, text, is_private) on public.takes to authenticated;

grant select, insert, delete on public.replies to authenticated;
grant select, insert, delete on public.reactions to authenticated;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- The engine (secret key) writes everything.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Realtime: live feed, votes, comments and reactions (RLS still applies).
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table
  public.moments, public.bet_ideas, public.takes, public.replies, public.reactions, public.notifications;
