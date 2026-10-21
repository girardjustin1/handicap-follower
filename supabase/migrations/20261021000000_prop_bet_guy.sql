-- Prop Bet Guy (X @PropBetGuy, 1214023388605206529), found by the owner: player props for
-- SportsLine (previously Action Network), 1–1.5 unit bets, daily recaps and public tracking.
-- Their X posts are read by the Mac engine (X_ACCOUNTS in x-core.ts; replies and retweets are skipped).
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('propbetguy', 'Prop Bet Guy', 'PropBetGuy', 'Player props · SportsLine',
   'Bets props for SportsLine (previously Action Network). 1–1.5 unit bets, daily recaps and an updated public tracker.',
   '#7C3AED', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@PropBetGuy', 'https://x.com/PropBetGuy', '1214023388605206529'
from public.handicappers h
where h.slug = 'propbetguy'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
