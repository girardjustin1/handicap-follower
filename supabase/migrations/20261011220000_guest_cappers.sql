-- Guests on the shows who make picks but had no ROAR profile (Brad Evans, Drew Dinsick, …).
-- Placeholder profiles so their picks can be followed and credited: name only — the handle is a
-- stand-in (the slug) and there's no photo, bio or source until the owner fills them in.
-- Their picks are credited to them (guest_handicapper_id), as the loader does for any guest whose
-- name matches a handicapper; future guest picks are credited the same way.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('bradevans', 'Brad Evans', 'bradevans', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('drewdinsick', 'Drew Dinsick', 'drewdinsick', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('joeyknish', 'Joey Knish', 'joeyknish', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('jimbowden', 'Jim Bowden', 'jimbowden', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('joefortenbaugh', 'Joe Fortenbaugh', 'joefortenbaugh', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('kennyhenderson', 'Kenny Henderson', 'kennyhenderson', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('tylermorales', 'Tyler Morales', 'tylermorales', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('gregmcelroy', 'Greg McElroy', 'gregmcelroy', 'Guest on You Better You Bet · details to come', '', '#5B6478', false),
  ('dannyparkins', 'Danny Parkins', 'dannyparkins', 'Guest on You Better You Bet and The Herd · details to come', '', '#5B6478', false),
  ('mikegarafolo', 'Mike Garafolo', 'mikegarafolo', 'Guest on You Better You Bet · details to come', '', '#5B6478', false)
on conflict (slug) do nothing;

update public.bet_ideas i
set guest_handicapper_id = h.id
from public.handicappers h
where i.guest_handicapper_id is null
  and i.guest_name is not null
  and lower(btrim(i.guest_name)) = lower(h.name)
  and lower(h.name) in ('brad evans', 'drew dinsick', 'joey knish', 'jim bowden', 'joe fortenbaugh', 'kenny henderson', 'tyler morales', 'greg mcelroy', 'danny parkins', 'mike garafolo');
