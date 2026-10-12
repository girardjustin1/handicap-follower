-- Two shows the owner found, each set up on its lead host's existing profile, with the co-host as
-- their own capper (their picks credited to them as guest picks):
--   * Deep Dive Podcast (@DeepDivePodcast, UC1L1YnMPioIzVq2yET-HB3w) → Drew Dinsick; co-host
--     Andy Molitor (X @AndyMSFW, 776753801436893185, Director of Content at Betsperts).
--   * The GM Shuffle (@TheGMShuffle, UCJbS3uyhbsIOQ2AvFmaqZLg) → Femi Abebefe; co-host Marty
--     Hurney, former Panthers GM (placeholder profile: details to come).
-- Aliases include how the auto-captions write them ("Andy Monitor", "Drew Dinszik",
-- "Feia Befe", "Marty Hearnie").
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('andymolitor', 'Andy Molitor', 'AndyMSFW', 'Co-host · Deep Dive Podcast · Betsperts',
   'Director of Content at Betsperts and the Minnesota half of the Deep Dive Podcast with Drew Dinsick.', '#2E7D32', false),
  ('martyhurney', 'Marty Hurney', 'martyhurney', 'Co-host · The GM Shuffle · former Panthers GM',
   'Former Carolina Panthers general manager; co-hosts The GM Shuffle with Femi Abebefe.', '#0085CA', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, s.kind::public.source_kind, s.label, s.url, s.external_id
from public.handicappers h
join (values
  ('andymolitor', 'x', '@AndyMSFW', 'https://x.com/AndyMSFW', '776753801436893185'),
  ('drewdinsick', 'youtube', 'Deep Dive Podcast', 'https://www.youtube.com/@DeepDivePodcast', 'UC1L1YnMPioIzVq2yET-HB3w'),
  ('abebefe', 'youtube', 'The GM Shuffle', 'https://www.youtube.com/@TheGMShuffle', 'UCJbS3uyhbsIOQ2AvFmaqZLg')
) as s(slug, kind, label, url, external_id) on s.slug = h.slug
where not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = s.kind::public.source_kind and x.url = s.url);

insert into public.handicapper_aliases (handicapper_id, alias, match)
select h.id, a.alias, a.match
from public.handicappers h
join (values
  ('andymolitor', 'Andy Molitor', 'attribution'), ('andymolitor', 'Andy Molitor', 'mention'),
  ('andymolitor', 'Andy Monitor', 'attribution'), ('andymolitor', 'Andy Monitor', 'mention'),
  ('andymolitor', 'Molitor', 'attribution'), ('andymolitor', 'Molitor', 'mention'),
  ('martyhurney', 'Marty Hurney', 'attribution'), ('martyhurney', 'Marty Hurney', 'mention'),
  ('martyhurney', 'Hurney', 'attribution'), ('martyhurney', 'Hurney', 'mention'),
  ('martyhurney', 'Marty Hearnie', 'attribution'), ('martyhurney', 'Marty Hearnie', 'mention'),
  ('martyhurney', 'Marty Hearnney', 'attribution'), ('martyhurney', 'Marty Hearnney', 'mention'),
  ('drewdinsick', 'Drew Dinszik', 'attribution'), ('drewdinsick', 'Drew Dinszik', 'mention'),
  ('abebefe', 'Feia Befe', 'attribution'), ('abebefe', 'Feia Befe', 'mention')
) as a(slug, alias, match) on a.slug = h.slug
on conflict do nothing;
