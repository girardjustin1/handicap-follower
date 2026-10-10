-- Cody Brown Bets — free daily NFL picks with analysis on X (@CodyBrownBets, X user id 1556995661408735233).
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('codybrown', 'Cody Brown', 'CodyBrownBets', 'Free NFL picks & data every day',
   'Free NFL picks and data every day, with analysis on every pick.', '#003A70', true)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@CodyBrownBets', 'https://x.com/CodyBrownBets', '1556995661408735233'
from public.handicappers h
where h.slug = 'codybrown'
  and not exists (select 1 from public.handicapper_sources s where s.handicapper_id = h.id and s.kind = 'x');
