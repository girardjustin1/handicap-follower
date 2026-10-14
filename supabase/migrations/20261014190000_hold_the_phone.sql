-- Hold The Phone (@HoldthePhoneShow, UCsyYwtlAzNCsCk2uLa4B1Cg, ~75K subscribers), found by the
-- owner: Gavin McHugh, Loops ("Dr. Locks") and Danny ("Glue Guy"), presented by BetMGM. Credited
-- as one capper (the show): any host's pick counts on its record; callers on the Sunday live
-- call-in are guests. The engine follows its Videos and Streams tabs (YOUTUBE_SHOWS.holdthephone).
-- Apply only once the runner has that engine config, or a scheduled run would extract with
-- the default config and then fail to load.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('holdthephone', 'Hold The Phone', 'HoldThe_Phone', 'Gavin, Loops & Danny · presented by BetMGM',
   'A sports-betting show with new picks every day: Monday NFL picks and opening lines, Thursday and Monday night best bets, college Saturdays, and a Sunday live call-in before the 1 PM games.',
   '#C8102E', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'Hold The Phone', 'https://www.youtube.com/@HoldthePhoneShow', 'UCsyYwtlAzNCsCk2uLa4B1Cg'
from public.handicappers h
where h.slug = 'holdthephone'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'youtube');
