-- The handicappers the prototype follows. Public names and handles only;
-- follower counts start at 0 and are maintained by the follows trigger.
-- X user ids for @TheKostos and @FemiAbebefe come from the X API (engine/check-keys).

insert into public.handicappers (slug, name, handle, tagline, bio, hue) values
  ('kostos',   'Nick Kostos',  'TheKostos',   'Host · You Better You Bet',      'Daily sports betting show on Westwood One Sports. NFL, college football, MLB and props.', '#2F4BFF'),
  ('abebefe',  'Femi Abebefe', 'FemiAbebefe', 'Handicapper',                    'Picks followed from X.', '#7C3AED'),
  ('pizzola',  'Rob Pizzola',  'RobPizzola',  'Pro sports bettor · The Hammer', 'Guest on You Better You Bet. His picks are pulled when he appears on a show you follow.', '#0F766E'),
  ('kanell',   'Danny Kanell', 'DannyKanell', 'Cover 3 podcast · CBS Sports',   'Guest on You Better You Bet. College football picks pulled from his appearances.', '#B45309')
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, s.kind::public.source_kind, s.label, s.url, s.external_id
from (values
  ('kostos',  'youtube', 'You Better You Bet', 'https://www.youtube.com/@TheKostos', null),
  ('kostos',  'x',       '@TheKostos',          'https://x.com/TheKostos',           '19860307'),
  ('abebefe', 'x',       '@FemiAbebefe',        'https://x.com/FemiAbebefe',         '1898745205'),
  ('pizzola', 'x',       '@RobPizzola',         'https://x.com/RobPizzola',          null),
  ('kanell',  'x',       '@DannyKanell',        'https://x.com/DannyKanell',         null)
) as s(slug, kind, label, url, external_id)
join public.handicappers h on h.slug = s.slug
where not exists (
  select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = s.kind::public.source_kind and x.url = s.url
);
