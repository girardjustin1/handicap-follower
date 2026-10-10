-- WNBA picks (Cody Brown's Discord has an NBA/WNBA channel). TheRundown sport id 8.
alter table public.bet_legs drop constraint if exists bet_legs_sport_check;
alter table public.bet_legs add constraint bet_legs_sport_check
  check (sport in ('NFL', 'NCAAF', 'MLB', 'NBA', 'WNBA', 'NHL'));
