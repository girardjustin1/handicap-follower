-- Hold The Phone, credited per person (owner, 2026-10-23). An audit of all 20 episodes found the
-- one show record held both sides of 31 games: the Monday panel gives a side on every game, and
-- different panelists often disagree. Gavin McHugh (@gavinmchughh), Keyshawn Johnson (@keyshawn,
-- on the Monday panel), Danny and Loops each get a capper; the show's videos remain the source.
-- The exact names below are what the extractor writes (YOUTUBE_SHOWS.holdthephone extractNote),
-- and load-core links a guest pick to the capper with that name.
insert into public.handicappers (slug, name, handle, tagline, bio, hue, verified) values
  ('gavinmchugh', 'Gavin McHugh', 'gavinmchughh', 'Host of Hold The Phone',
   'The host of Hold The Phone: the Monday opening lines, Thursday and Monday night best bets, college Saturdays and the Sunday live call-in.', '#0F766E', false),
  ('keyshawnjohnson', 'Keyshawn Johnson', 'keyshawn', 'On the Hold The Phone Monday panel',
   'USC legend and the 1996 No. 1 overall pick. Gives his side on every game on Hold The Phone''s Monday opening-lines show.', '#9F1239', false),
  ('htpdanny', 'Danny (Hold The Phone)', 'HoldThe_Phone', 'Co-host of Hold The Phone',
   'Danny, a Hold The Phone co-host: his picks from the show.', '#4338CA', false),
  ('htploops', 'Loops (Hold The Phone)', 'HoldThe_Phone', 'Co-host of Hold The Phone · runs @HoldThe_Phone',
   'Loops ("Dr. Locks"), a Hold The Phone co-host who also runs the show''s X account: his picks from the show.', '#B45309', false)
on conflict (slug) do nothing;

-- Gavin's own X too (X_ACCOUNTS.gavinmchugh; skipped by scheduled runs until the runner has it).
insert into public.handicapper_sources (handicapper_id, kind, label, url, external_id)
select h.id, 'x', '@gavinmchughh', 'https://x.com/gavinmchughh', '1362608139040776200'
from public.handicappers h
where h.slug = 'gavinmchugh'
  and not exists (select 1 from public.handicapper_sources x where x.handicapper_id = h.id and x.kind = 'x');
