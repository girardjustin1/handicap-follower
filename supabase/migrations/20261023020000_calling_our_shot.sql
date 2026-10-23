-- Calling Our Shot (YouTube @CallingOurShot, UC22tFD4XzWM2HZELac7YGNQ, ~222K subscribers), added by the
-- owner 2026-10-23: a daily betting show, one capper. Picks videos only (YOUTUBE_SHOWS.callingourshot
-- titleMatch, CHANNELS). Apply only once the runner has that engine config.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('callingourshot', 'Calling Our Shot', 'CallingOurShot', 'Daily best bets · NBA, NFL & college football',
   'A daily sports betting show with best bets and picks across the NBA, NFL, MLB and college football. Best known for player props, plus a weekly "help you retire" parlay.',
   '#BE123C', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'Calling Our Shot', 'https://www.youtube.com/@CallingOurShot', 'UC22tFD4XzWM2HZELac7YGNQ'
from public.handicappers h
where h.slug = 'callingourshot'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'youtube');
