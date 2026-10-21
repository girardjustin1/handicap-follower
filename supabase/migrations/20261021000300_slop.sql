-- John Hyslop, "Slop" (YouTube Slop's Locks, UCbMZjgianqzxQ4shc4ui97w, ~28.7K subscribers; X
-- @sloprules, 423571492, ~176K followers), found by the owner. Avatar and banner from his X.
-- Every YouTube video is a picks video (YOUTUBE_SHOWS.sloprules); his X posts are read too
-- (X_ACCOUNTS). Apply only once the runner has that engine config, or a scheduled run would
-- extract with the default config and then fail to load.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('sloprules', 'John Hyslop', 'sloprules', 'Slop''s Locks · SGPs, parlays & the Play of the Century',
   'Bets every day across the NFL, NBA and MLB: same-game parlays, home-run parlays and his "Play of the Century". "If you like to bet games, we could hang out every day."',
   '#16A34A', false)
on conflict (slug) do nothing;

insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, s.kind::public.source_kind, s.label, s.url, s.external_id
from public.handicappers h,
  (values ('youtube', 'Slop''s Locks', 'https://www.youtube.com/@sloprules', 'UCbMZjgianqzxQ4shc4ui97w'),
          ('x', '@sloprules', 'https://x.com/sloprules', '423571492')) as s(kind, label, url, external_id)
where h.slug = 'sloprules'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = s.kind::public.source_kind);
