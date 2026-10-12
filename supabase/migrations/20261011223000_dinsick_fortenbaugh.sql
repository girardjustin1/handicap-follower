-- Drew Dinsick (X @whale_capper, 3222689220) and Joe Fortenbaugh (X @JoeFortenbaugh, 16402282):
-- regular guests on Nick Kostos's show, found by the owner. Their placeholder profiles
-- (guest_cappers) get the real handle, a short bio from X, and their X account as a source
-- (shown on the profile; X posts are only read for accounts opted in to X_ACCOUNTS, so this
-- costs nothing). Aliases credit their picks and find their on-air segments ("On the show").
update public.handicappers set handle = 'whale_capper', tagline = 'NFL, NBA & tennis handicapper · NBC Sports Bet',
  bio = 'Betting analyst for NBC Sports Bet and co-host of the Deep Dive podcast. A regular guest on You Better You Bet.'
where slug = 'drewdinsick';
update public.handicappers set handle = 'JoeFortenbaugh', tagline = 'ESPN · regular on You Better You Bet',
  bio = 'ESPN betting analyst. A regular guest on Nick Kostos''s You Better You Bet.'
where slug = 'joefortenbaugh';

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', s.label, s.url, s.external_id
from public.handicappers h
join (values
  ('drewdinsick', '@whale_capper', 'https://x.com/whale_capper', '3222689220'),
  ('joefortenbaugh', '@JoeFortenbaugh', 'https://x.com/JoeFortenbaugh', '16402282')
) as s(slug, label, url, external_id) on s.slug = h.slug
where not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');

insert into public.handicapper_aliases (handicapper_id, alias, match)
select h.id, a.alias, a.match
from public.handicappers h
join (values
  ('drewdinsick', 'Drew Dinsick', 'attribution'), ('drewdinsick', 'Drew Dinsick', 'mention'),
  ('drewdinsick', 'Dinsick', 'attribution'), ('drewdinsick', 'Dinsick', 'mention'),
  ('drewdinsick', 'Whale Capper', 'attribution'), ('drewdinsick', 'Whale Capper', 'mention'),
  ('drewdinsick', 'whale_capper', 'attribution'),
  ('joefortenbaugh', 'Joe Fortenbaugh', 'attribution'), ('joefortenbaugh', 'Joe Fortenbaugh', 'mention'),
  ('joefortenbaugh', 'Fortenbaugh', 'attribution'), ('joefortenbaugh', 'Fortenbaugh', 'mention'),
  ('joefortenbaugh', 'JoeFortenbaugh', 'attribution'),
  -- How the auto-captions write him (Oct 5 stream): "Joe Forenball", "Forinball", "Foronbaw"…
  ('joefortenbaugh', 'Joe Forenball', 'attribution'), ('joefortenbaugh', 'Joe Forenball', 'mention'),
  ('joefortenbaugh', 'Joe Forinball', 'attribution'), ('joefortenbaugh', 'Joe Forinball', 'mention'),
  ('joefortenbaugh', 'Joe Foronbaw', 'attribution'), ('joefortenbaugh', 'Joe Foronbaw', 'mention'),
  ('joefortenbaugh', 'Joe Forbinball', 'attribution'), ('joefortenbaugh', 'Joe Forbinball', 'mention'),
  ('joefortenbaugh', 'Joe Foronbball', 'attribution'), ('joefortenbaugh', 'Joe Foronbball', 'mention'),
  ('joefortenbaugh', 'Joe Forenb', 'attribution'), ('joefortenbaugh', 'Joe Forenb', 'mention')
) as a(slug, alias, match) on a.slug = h.slug
on conflict do nothing;
