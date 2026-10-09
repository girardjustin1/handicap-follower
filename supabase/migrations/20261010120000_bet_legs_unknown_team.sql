-- A bet leg may name only one team ("White Sox ML (live)" — the opponent wasn't said).
-- The engine used to store a made-up "Unknown" / "UNK" team for the other side; it now
-- stores null. At least one side must still be named.
alter table public.bet_legs
  alter column away drop not null,
  alter column home drop not null,
  alter column away_abbr drop not null,
  alter column home_abbr drop not null,
  add constraint bet_legs_one_team_named check (away is not null or home is not null);

comment on column public.bet_legs.home is 'Home team name; null when the show named only the other team (never a placeholder like "Unknown").';
comment on column public.bet_legs.away is 'Away team name; null when the show named only the other team (never a placeholder like "Unknown").';
