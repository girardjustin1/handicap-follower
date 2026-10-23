-- PropKitchen (X @PropKitchen, 1752783290220650496, ~32.3K followers), added by the owner 2026-10-23:
-- daily NBA/NFL props ("PK Dish"), a "Prop Menu", DFS combos (parlays). X_ACCOUNTS.propkitchen note.
-- Until the runner has that entry, scheduled runs skip this source.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('propkitchen', 'PropKitchen', 'PropKitchen', 'Daily NBA & NFL props, served hot 🧑‍🍳',
   'Serving daily NBA, NFL, MLB and WNBA props: a few "PK Dishes" a day, a full prop menu, and DFS combos on Chalkboard and PrizePicks.',
   '#16A34A', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@PropKitchen', 'https://x.com/PropKitchen', '1752783290220650496'
from public.handicappers h
where h.slug = 'propkitchen'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
