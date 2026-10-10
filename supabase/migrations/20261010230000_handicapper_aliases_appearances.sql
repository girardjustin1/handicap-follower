-- Other names a handicapper goes by, and the moments they are on (or talked about on) a show.
--
--   * handicapper_aliases      one place for every other name. `match` says what it is used for:
--                                'attribution'  the engine's load credits a guest bet whose
--                                               "who" is this name (case-insensitive, whole
--                                               name) to this handicapper (guest_handicapper_id).
--                                'mention'      `pnpm appearances` searches show captions for it.
--                              A name used for both is two rows. Bare first or last names
--                              ("Ken", "Barkley") are deliberately not seeded: they match other
--                              people (Kenny Henderson, Saquon Barkley, Matt Barkley).
--   * handicapper_appearances  one clip per (handicapper, episode, second): 'on_air' when they
--                              are a guest on that episode, else 'mentioned'; a ~240-character
--                              quote from the captions around it; `source` says what found it
--                              ('captions'). The app lists them on the profile ("On the show")
--                              with a link into the video at t_seconds.
--
-- Access: signed-in users read both; only the engine (service role) writes. RLS on with one
-- select policy each, and every grant restated revoke-then-grant.

-- ---------------------------------------------------------------------------
-- handicapper_aliases
-- ---------------------------------------------------------------------------

create table public.handicapper_aliases (
  id bigint generated always as identity primary key,
  handicapper_id uuid not null references public.handicappers(id) on delete cascade,
  alias text not null check (length(btrim(alias)) between 2 and 80 and alias = btrim(alias)),
  match text not null check (match in ('attribution', 'mention')),
  created_at timestamptz not null default now()
);

-- One row per name and use, whoever it belongs to: a name can't credit two people.
create unique index handicapper_aliases_alias_match on public.handicapper_aliases (lower(alias), match);
create index handicapper_aliases_handicapper on public.handicapper_aliases (handicapper_id);

comment on table public.handicapper_aliases is
  'Other names a handicapper goes by. match=attribution: credits guest bets said under this name; match=mention: searched for in show captions.';

alter table public.handicapper_aliases enable row level security;
create policy "aliases are visible" on public.handicapper_aliases for select to authenticated using (true);

revoke all on public.handicapper_aliases from public, anon, authenticated;
grant select on public.handicapper_aliases to authenticated;
grant all on public.handicapper_aliases to service_role;

-- Ken Barkley (X @LockyLockerson, display name "Football Seasonson").
insert into public.handicapper_aliases (handicapper_id, alias, match)
select h.id, a.alias, a.match
from public.handicappers h
cross join (values
  ('Ken Barkley', 'attribution'), ('Ken Barkley', 'mention'),
  ('Locky', 'attribution'), ('Locky', 'mention'),
  ('Lockerson', 'attribution'), ('Lockerson', 'mention'),
  ('Locky Lockerson', 'attribution'), ('Locky Lockerson', 'mention'),
  ('LockyLockerson', 'attribution'), ('LockyLockerson', 'mention'),
  ('Football Seasonson', 'attribution')
) as a(alias, match)
where h.slug = 'kenbarkley'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- handicapper_appearances
-- ---------------------------------------------------------------------------

create table public.handicapper_appearances (
  id uuid primary key default gen_random_uuid(),
  handicapper_id uuid not null references public.handicappers(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  t_seconds integer not null check (t_seconds >= 0),
  kind text not null check (kind in ('on_air', 'mentioned')),
  quote text not null check (length(quote) between 1 and 400),
  source text not null default 'captions' check (source in ('captions', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (handicapper_id, episode_id, t_seconds)
);

create index handicapper_appearances_handicapper on public.handicapper_appearances (handicapper_id, episode_id);
create index handicapper_appearances_episode on public.handicapper_appearances (episode_id);

comment on table public.handicapper_appearances is
  'Moments a handicapper is on air (kind=on_air) or mentioned (kind=mentioned) on a show, with a short caption quote. Written by `pnpm appearances`.';

alter table public.handicapper_appearances enable row level security;
create policy "appearances are visible" on public.handicapper_appearances for select to authenticated using (true);

revoke all on public.handicapper_appearances from public, anon, authenticated;
grant select on public.handicapper_appearances to authenticated;
grant all on public.handicapper_appearances to service_role;
