-- SportsLine (@SportsLine, UCZmtXolnY7-z9HLiBESjkyQ, ~132K subscribers, CBS Sports), found by
-- the owner. Credited as one capper (the network): any host's pick counts on its record; known
-- cappers who guest are credited to themselves. The engine follows its Streams tab, picks shows
-- only (YOUTUBE_SHOWS.sportsline: Early Edge, NFL Picks for every game, NFL Player Props).
-- Apply only once the runner has that engine config, or a scheduled run would extract with
-- the default config and then fail to load.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('sportsline', 'SportsLine', 'SportsLine', 'CBS Sports · Early Edge, NFL picks & props',
   'CBS Sports'' betting network. The Early Edge every weekday morning, NFL picks for every game, and the weekly NFL player props show.',
   '#10B981', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'SportsLine', 'https://www.youtube.com/@SportsLine', 'UCZmtXolnY7-z9HLiBESjkyQ'
from public.handicappers h
where h.slug = 'sportsline'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'youtube');
