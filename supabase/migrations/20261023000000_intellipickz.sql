-- IntelliPickz (X @IntelliPickz, 1750381947971403776, ~11.2K followers), added by the owner 2026-10-23:
-- a research tool's account, one POTD a day per sport (X_ACCOUNTS.intellipickz note: simulations
-- aren't bets, the % lean is model confidence). Until the runner has that entry, runs skip it.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('intellipickz', 'IntelliPickz', 'IntelliPickz', 'A data-driven POTD every day · NBA, NFL, NHL, MLB',
   'A sports research tool''s pick of the day for each sport, built from hit rates, matchups and simulations, posted with the model''s lean.',
   '#65A30D', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@IntelliPickz', 'https://x.com/IntelliPickz', '1750381947971403776'
from public.handicappers h
where h.slug = 'intellipickz'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
