-- Matty Betss (X @MattyBetss, 845762639498264577, ~98.5K followers), added by the owner 2026-10-22.
-- UFC and NFL: big parlays, live bets, ladders; his free survivor contest isn't bets
-- (X_ACCOUNTS.mattybetss note). Until the runner has that entry, scheduled runs skip this source.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('mattybetss', 'Matty Betss', 'MattyBetss', 'UFC & NFL · longshots and the Cycle Parlay',
   'UFC and NFL bettor from Boca Raton, creator of the "Cycle Parlay". Big-payout parlays, live bets and ladders, with longshot action most weekends.',
   '#DC2626', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@MattyBetss', 'https://x.com/MattyBetss', '845762639498264577'
from public.handicappers h
where h.slug = 'mattybetss'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
