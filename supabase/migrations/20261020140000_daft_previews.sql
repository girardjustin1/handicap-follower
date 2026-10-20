-- Daft Previews (X @daft_previews, 25940631, Sydney), found by the owner: NBA player props,
-- "+594u over two seasons, all public". Their X posts are read by the Mac engine (X_ACCOUNTS in
-- x-core.ts; replies and retweets are skipped).
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('daftpreviews', 'Daft Previews', 'daft_previews', 'NBA player props · every bet tracked in public',
   'NBA player props from Sydney. A losing bettor for 10 years until they tracked every bet: +594 units over two seasons, all public. A free play every day.',
   '#2F4BFF', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@daft_previews', 'https://x.com/daft_previews', '25940631'
from public.handicappers h
where h.slug = 'daftpreviews'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
