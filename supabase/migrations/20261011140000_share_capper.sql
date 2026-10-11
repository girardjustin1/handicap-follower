-- Share cards for profiles: what a link preview may show about one handicapper.
--
--   public.share_capper(p_slug text) → jsonb, or null
--
-- Called as anon by the Vercel functions behind /s/capper/<slug> (the preview page) and
-- /api/og/capper/<slug> (its 1200×630 image), like public.share_card for a bet. Same pattern:
-- the SECURITY DEFINER body lives in the non-exposed `share` schema; the public function is a
-- SECURITY INVOKER one-liner; every grant is explicit.
--
-- Public fields only: slug, name, handle, hue, verified, tagline, and the record the profile's
-- Insights shows — the handicapper's own picks plus guest picks credited to them (leans left
-- out), CONFIRMED ideas only. won / lost / push (a void counts as a push, as in the app) and
-- calls (every confirmed pick, graded or not). Nothing about users or reviews.

create function share.capper(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', h.slug,
    'name', h.name,
    'handle', h.handle,
    'hue', h.hue,
    'verified', h.verified,
    'tagline', h.tagline,
    'calls', count(i.id),
    'won', count(i.id) filter (where i.result = 'won'),
    'lost', count(i.id) filter (where i.result = 'lost'),
    'push', count(i.id) filter (where i.result in ('push', 'void'))
  )
  from public.handicappers h
  left join public.bet_ideas i
    on i.review_status = 'confirmed'
   and ((i.handicapper_id = h.id and i.attribution = 'own')
     or (i.guest_handicapper_id = h.id and i.attribution <> 'lean'))
  where h.slug = p_slug
  group by h.id;
$$;
revoke all on function share.capper(text) from public, anon, authenticated;
grant execute on function share.capper(text) to anon, authenticated;

create function public.share_capper(p_slug text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select share.capper(p_slug);
$$;
comment on function public.share_capper(text) is 'Public fields and record of one handicapper for link previews (/s/capper/<slug>, /api/og/capper/<slug>). Null for an unknown slug.';
revoke all on function public.share_capper(text) from public, anon, authenticated;
grant execute on function public.share_capper(text) to anon, authenticated;
