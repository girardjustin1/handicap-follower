-- DK DFS (@DK_DFS, UCi7vxnbsD6_37aZespHfHEg, ~23.5K subscribers), found by the owner: DraftKings
-- daily-fantasy slate breakdowns (NFL and NBA), sold on OddsShopper. Mostly DFS lineup plays, which
-- aren't bets; the engine extracts only the real wagers the host names (YOUTUBE_SHOWS.dkdfs and its
-- extractNote). Videos tab, "DFS PICKS" titles.
-- Apply only once the runner has that engine config, or a scheduled run would extract with
-- the default config and then fail to load.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('dkdfs', 'DK DFS', 'DK_DFS', 'DraftKings DFS breakdowns · the bets he takes',
   'DraftKings daily-fantasy slate breakdowns for the NFL and NBA. ROAR tracks only the real bets he names (props, sides, totals), not his DFS lineup plays.',
   '#F59E0B', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'DK DFS', 'https://www.youtube.com/@DK_DFS', 'UCi7vxnbsD6_37aZespHfHEg'
from public.handicappers h
where h.slug = 'dkdfs'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'youtube');
