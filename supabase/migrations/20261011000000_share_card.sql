-- Share cards: what a link preview (iMessage, X, Slack…) may show about one bet.
--
--   public.share_card(p_idea uuid) → jsonb, or null
--
-- The Vercel functions behind https://www.roarbet.app/s/idea/<id> (the preview page) and
-- /api/og/idea/<id> (its 1200×630 image) call this with the publishable key, i.e. as anon.
-- Anon still can't read a single table (the init migration's "Nothing for anon"); this RPC
-- is the only thing it gets, and it answers only for a CONFIRMED idea. Needs-review and
-- rejected ideas, and unknown ids, all come back null, so the link falls back to the
-- generic ROAR preview.
--
-- Public fields only: the handicapper (slug, name, handle, hue, verified) and the guest's
-- profile if any, the bet (type, legs, stated price, result) and the latest price per book
-- for a single-leg bet. Nothing about users: no takes, votes, tail/fade counts, comments,
-- replies, or who reviewed it — and not the moment's text either.
--
-- Where the privileged code lives (like the review RPCs): the SECURITY DEFINER body is in
-- the `share` schema, which the Data API does not expose; anon and authenticated get USAGE on
-- it and EXECUTE on that one function. public.share_card is a SECURITY INVOKER one-liner, so
-- the Security Advisor has no new definer-in-API warning.
--
-- Every grant is explicit: default privileges give PUBLIC EXECUTE on new functions, so each
-- one starts from "revoke all".

create schema share;
revoke all on schema share from public, anon, authenticated;
grant usage on schema share to anon, authenticated;

create function share.card(p_idea uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id,
    'attribution', i.attribution,
    'guest_name', i.guest_name,
    'bet_type', i.bet_type,
    'teaser_points', i.teaser_points,
    'stated_price', i.stated_price,
    'result', i.result,
    'handicapper', jsonb_build_object('slug', h.slug, 'name', h.name, 'handle', h.handle, 'hue', h.hue, 'verified', h.verified),
    'guest', case when g.id is null then null
      else jsonb_build_object('slug', g.slug, 'name', g.name, 'handle', g.handle, 'hue', g.hue, 'verified', g.verified) end,
    'legs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sport', l.sport, 'away', l.away, 'home', l.home, 'away_abbr', l.away_abbr, 'home_abbr', l.home_abbr,
        'starts_at', l.starts_at, 'selection', l.selection, 'stated_line', l.stated_line, 'result', l.result
      ) order by l.position)
      from public.bet_legs l where l.idea_id = i.id
    ), '[]'::jsonb),
    -- Latest price per book, single-leg bets only (a parlay's books price each leg, not the ticket).
    'lines', case when (select count(*) from public.bet_legs l where l.idea_id = i.id) = 1 then coalesce((
      select jsonb_agg(jsonb_build_object('book', c.book, 'line', c.line, 'price', c.price) order by c.book)
      from public.current_lines c where c.idea_id = i.id
    ), '[]'::jsonb) else '[]'::jsonb end
  )
  from public.bet_ideas i
  join public.handicappers h on h.id = i.handicapper_id
  left join public.handicappers g on g.id = i.guest_handicapper_id
  where i.id = p_idea and i.review_status = 'confirmed';
$$;
revoke all on function share.card(uuid) from public, anon, authenticated;
grant execute on function share.card(uuid) to anon, authenticated;

create function public.share_card(p_idea uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select share.card(p_idea);
$$;
comment on function public.share_card(uuid) is 'Public fields of one confirmed bet idea for link previews (/s/idea/<id>, /api/og/idea/<id>). Null otherwise.';
revoke all on function public.share_card(uuid) from public, anon, authenticated;
grant execute on function public.share_card(uuid) to anon, authenticated;
