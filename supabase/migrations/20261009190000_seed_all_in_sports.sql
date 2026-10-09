-- All In Sports (Million Dollar Marco & Tony Sharp) — weekly NFL picks videos.
insert into public.handicappers (slug, name, handle, tagline, bio, hue) values
  ('allin', 'All In Sports', 'Cousins_AllIn', 'Million Dollar Marco & Tony Sharp',
   'Weekly NFL picks and breakdowns on YouTube.', '#DC2626')
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url)
select h.id, 'youtube', 'All In Sports', 'https://www.youtube.com/@Cousins_AllIn'
from public.handicappers h
where h.slug = 'allin'
  and not exists (select 1 from public.handicapper_sources s where s.handicapper_id = h.id and s.kind = 'youtube');
