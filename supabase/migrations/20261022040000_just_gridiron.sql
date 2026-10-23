-- Just Gridiron (YouTube @JustGridironFans, UCLdx-uD70lQQTVYReW6KPHw, ~10.4K subscribers), added by the
-- owner 2026-10-22: Peter Appel with professional bettors Corbie Craig and Adam Trigger, one capper.
-- Every video is a picks video (YOUTUBE_SHOWS.justgridiron, CHANNELS). Apply only once the runner has
-- that engine config: without the CHANNELS entry a scheduled run would extract and then fail to load.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('justgridiron', 'Just Gridiron', 'JustGridironFans', 'NFL & college best bets with the pros',
   'Peter Appel breaks down his favorite NFL and college football bets all season, with professional sports bettors Corbie Craig and Adam Trigger: best bets for every game, anytime-touchdown picks, and Thursday and Monday night plays.',
   '#B8860B', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'Just Gridiron', 'https://www.youtube.com/@JustGridironFans', 'UCLdx-uD70lQQTVYReW6KPHw'
from public.handicappers h
where h.slug = 'justgridiron'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'youtube');
