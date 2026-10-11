-- Colin Cowherd — The Herd (FOX Sports YouTube, channel UCFDidMd82mpDkKijLUqHp7A).
-- Only his Friday "Blazin' 5" videos (five NFL picks ATS) are ingested: see YOUTUBE_SHOWS.cowherd.titleMatch.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('cowherd', 'Colin Cowherd', 'ColinCowherd', 'Host · The Herd · Blazin’ 5 every Friday',
   'Hosts The Herd on FS1. Every Friday he makes five NFL picks against the spread: the Blazin’ 5.',
   '#1E40AF', true)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'youtube', 'The Herd', 'https://www.youtube.com/@TheHerdwithColinCowherd', 'UCFDidMd82mpDkKijLUqHp7A'
from public.handicappers h
where h.slug = 'cowherd'
  and not exists (select 1 from public.handicapper_sources s where s.handicapper_id = h.id and s.kind = 'youtube');
