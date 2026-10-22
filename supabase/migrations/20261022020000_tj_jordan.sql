-- TJ Jordan (X @thomasjordaniv, 397778150, ~45K followers), added by the owner 2026-10-22. Posts his
-- picks as slip screenshots, mostly DFS pick'em (PrizePicks, Betr, Underdog, Courtside), tracked as
-- parlays (owner's call). X_ACCOUNTS.tjjordan carries his extractor rule and a 40-photo budget;
-- until the runner has that entry, scheduled runs skip this source (X_ACCOUNTS is the opt-in).
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('tjjordan', 'TJ Jordan', 'thomasjordaniv', 'PrizePicks & pick''em slips · +EV by the math',
   'Builds DFS pick''em slips (PrizePicks, Betr, Underdog) and sportsbook plays from +EV discrepancies, using the UpsideTools software he helped build. Posts his slips as screenshots; ROAR reads them.',
   '#7C3AED', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@thomasjordaniv', 'https://x.com/thomasjordaniv', '397778150'
from public.handicappers h
where h.slug = 'tjjordan'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
