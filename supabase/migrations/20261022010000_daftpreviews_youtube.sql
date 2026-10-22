-- Daft Previews' YouTube channel (@daftpreviews, UCwvzzWorj_-_d792FUo3gmg, ~43.9K subscribers),
-- added by the owner 2026-10-22 to the capper already read on X (@daft_previews, 25940631).
-- Picks videos only (YOUTUBE_SHOWS.daftpreviews titleMatch). Apply only once the runner has that
-- engine config, or a scheduled run would extract his interviews with the default config.
insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'Daft Previews', 'https://www.youtube.com/@daftpreviews', 'UCwvzzWorj_-_d792FUo3gmg'
from public.handicappers h
where h.slug = 'daftpreviews'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'youtube');
