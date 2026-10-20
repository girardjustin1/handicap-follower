-- capper_results: one row per published pick, credited to the capper whose record it counts on.
-- The app builds records, streaks and the Cappers list from this instead of from the feed's
-- page of recent posts (200 posts, which stopped covering everyone's history once ~20 cappers
-- posted daily). A few columns per pick, so the whole history loads quickly.
--
-- Credit, as on a profile (web/src/domain/derive.ts ownPicks): the show's capper for their own
-- picks; the guest's capper for a guest pick credited to them. Leans never count. Only
-- confirmed picks (what friends see). security_invoker: the reader's own row-level security
-- applies, so this shows nothing the app couldn't already read.
create view public.capper_results with (security_invoker = true) as
select
  case when b.attribution = 'own' then host.slug else guest.slug end as slug,
  b.id as idea_id,
  b.result,
  b.bet_type,
  first_leg.sport,
  legs.decided_at
from public.bet_ideas b
join public.handicappers host on host.id = b.handicapper_id
left join public.handicappers guest on guest.id = b.guest_handicapper_id
join lateral (select max(l.starts_at) as decided_at from public.bet_legs l where l.idea_id = b.id) legs on true
join lateral (select l.sport from public.bet_legs l where l.idea_id = b.id order by l.position limit 1) first_leg on true
where b.review_status = 'confirmed'
  and b.attribution <> 'lean'
  and (b.attribution = 'own' or b.guest_handicapper_id is not null);

comment on view public.capper_results is
  'One row per published pick, credited to the capper whose record it counts on (own picks to the show, guest picks to the guest). For records and streaks in the app.';
grant select on public.capper_results to authenticated;
