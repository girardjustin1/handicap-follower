-- Ken Barkley — pro sports bettor, co-founded You Better You Bet with Nick Kostos
-- (X @LockyLockerson, "Football Seasonson", X user id 752514584).
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('kenbarkley', 'Ken Barkley', 'LockyLockerson', 'Pro sports bettor · co-founded You Better You Bet',
   'Betting, and when motivated, writing about sports things he finds interesting. Started You Better You Bet with Nick Kostos.',
   '#8B1E1E', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@LockyLockerson', 'https://x.com/LockyLockerson', '752514584'
from public.handicappers h
where h.slug = 'kenbarkley'
  and not exists (select 1 from public.handicapper_sources s where s.handicapper_id = h.id and s.kind = 'x');
