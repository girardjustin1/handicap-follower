-- Femi Abebefe (X @FemiAbebefe) is a regular guest on Nick Kostos's streams. The full name
-- already credits his guest picks (it is his handicapper name); these catch the other ways the
-- show's captions write him — "Femi" alone, and the auto-caption spellings "Fe Me", "Femi Befe",
-- "Femy" and "Femiy" (all seen in Sep–Oct streams) — and his surname and handle.
-- "Femi" breaks the no-bare-first-names rule on purpose: no player, coach or regular guest
-- shares it. Mention rows feed the profile's "On the show" tab (pnpm appearances).
insert into public.handicapper_aliases (handicapper_id, alias, match)
select h.id, a.alias, a.match
from public.handicappers h
cross join (values
  ('Femi Abebefe', 'mention'),
  ('Femi', 'attribution'), ('Femi', 'mention'),
  ('Fe Me', 'attribution'), ('Fe Me', 'mention'),
  ('Abebefe', 'attribution'), ('Abebefe', 'mention'),
  ('FemiAbebefe', 'attribution'), ('FemiAbebefe', 'mention'),
  ('Femi Befe', 'attribution'), ('Femi Befe', 'mention'),
  ('Femy', 'attribution'), ('Femy', 'mention'),
  ('Femiy', 'attribution'), ('Femiy', 'mention')
) as a(alias, match)
where h.slug = 'abebefe'
on conflict do nothing;
