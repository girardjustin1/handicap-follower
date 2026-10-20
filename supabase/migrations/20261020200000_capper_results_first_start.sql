-- capper_results gains first_start: when a pick's first game starts. The Cappers list's "Open
-- bets" filter counts a pick as open while it is pending and first_start is still ahead (a
-- parlay stops being open once its first leg kicks off). Added at the end, so existing readers
-- are unaffected.
create or replace view public.capper_results with (security_invoker = true) as
select
  case when b.attribution = 'own' then host.slug else guest.slug end as slug,
  b.id as idea_id,
  b.result,
  b.bet_type,
  first_leg.sport,
  legs.decided_at,
  legs.first_start
from public.bet_ideas b
join public.handicappers host on host.id = b.handicapper_id
left join public.handicappers guest on guest.id = b.guest_handicapper_id
join lateral (select max(l.starts_at) as decided_at, min(l.starts_at) as first_start from public.bet_legs l where l.idea_id = b.id) legs on true
join lateral (select l.sport from public.bet_legs l where l.idea_id = b.id order by l.position limit 1) first_leg on true
where b.review_status = 'confirmed'
  and b.attribution <> 'lean'
  and (b.attribution = 'own' or b.guest_handicapper_id is not null);
