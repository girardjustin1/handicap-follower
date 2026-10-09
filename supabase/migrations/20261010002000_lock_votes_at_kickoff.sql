-- Tail / fade lock at kickoff.
--
-- Once any leg of a bet idea has started (bet_legs.starts_at <= now()), or the idea has
-- been graded (bet_ideas.result <> 'pending'), a signed-in user can no longer add, change
-- or remove their vote on it. Notes still work: a take with no vote can be posted after
-- kickoff, and an existing note can still be edited or made public — only `action` is
-- frozen. For a teaser or parlay, voting closes at the first leg's kickoff.
--
-- Enforced in the database, not just the app: a BEFORE trigger on takes refuses with
--   SQLSTATE P0001, message 'voting_closed', hint 'Tail and fade lock at kickoff.'
-- which the app turns into "Voting closed at kickoff".
--
-- Only the API roles are held to it (current_user authenticated/anon). The engine
-- (service_role) and cascades (a deleted profile or bet idea removes its takes, run as
-- the table owner) pass through, so account deletion and engine reloads never break.
-- The existing take_counts trigger still keeps tails / fades in step.

create function private.idea_voting_closed(p_idea_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bet_ideas i where i.id = p_idea_id and i.result <> 'pending')
      or exists (select 1 from public.bet_legs l where l.idea_id = p_idea_id and l.starts_at <= now());
$$;
revoke all on function private.idea_voting_closed(uuid) from public, anon, authenticated;

-- Definer so it can call the helper above (and see legs whatever RLS shows); it only reads and raises.
create function private.takes_lock_votes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- In a definer function current_user is the owner; session_user / the request role
  -- is what the app connected as.
  who text := coalesce(nullif(current_setting('role', true), 'none'), session_user);
begin
  if who not in ('authenticated', 'anon') or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if (tg_op = 'INSERT' and new.action is not null and private.idea_voting_closed(new.idea_id))
     or (tg_op = 'UPDATE' and new.action is distinct from old.action and private.idea_voting_closed(old.idea_id))
     or (tg_op = 'DELETE' and old.action is not null and private.idea_voting_closed(old.idea_id)) then
    raise exception 'voting_closed' using errcode = 'P0001', hint = 'Tail and fade lock at kickoff.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function private.takes_lock_votes() from public, anon, authenticated;

create trigger takes_lock_votes before insert or update or delete on public.takes
for each row execute function private.takes_lock_votes();
