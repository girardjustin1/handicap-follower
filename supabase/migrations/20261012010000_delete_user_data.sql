-- Account deletion: when someone deletes their ROAR account in Clerk, their data here goes too.
--
--   * private.delete_user_data(uid)  deletes every per-user row for one Clerk user id and
--                                    returns how many rows it touched per table (jsonb).
--                                    Idempotent: a second call returns all zeros.
--   * public.delete_user_data(uid)   SECURITY INVOKER one-liner so the clerk-webhook Edge
--                                    Function can reach it through the Data API. Only
--                                    service_role can execute either function.
--
-- What happens to each table (see supabase/README.md to add a new one):
--   reactions          the user's own                         deleted
--   replies            the user's own                         deleted
--   takes              the user's own                         deleted, with the replies and
--                                                            reactions other people left on them
--   notifications      the user's own                         deleted
--   favorites          the user's own                         deleted
--   saves              the user's own (♥ on bets, games…)      deleted
--   push_subscriptions the user's devices                     deleted
--   feedback           the notes they sent the owner          deleted
--   follows            the user's own, and everyone's follows
--                      of this user (target_kind = 'user')    deleted
--   profile_settings   the user's row                         deleted
--   profile_private    the user's row (birthday, PIN hash)    deleted
--   admins             the user's row                         deleted
--   review_log         rows where the user was the actor      KEPT, actor_id -> 'deleted_user'
--   profiles           the user's row                         deleted last
--
-- Why review_log is anonymized, not deleted: it is the audit trail of changes to public bet
-- content (who confirmed/fixed/rejected a bet, before and after). The snapshots hold no
-- personal data, other admins' undo rows point at these rows (review_log.undoes), and losing
-- them would hide why a public bet changed. The actor id is the only personal datum, so
-- that is what goes.
--
-- Counters stay right. tails/fades/comments on bet_ideas and followers on handicappers are
-- kept by triggers in schema private, so deleting rows (in the order below) keeps them in
-- step. Two general fixes make that true for every take deletion, not just this one:
--   * takes_delete_replies_first: before a take is deleted, delete its replies. Until now the
--     replies went by foreign-key cascade AFTER the take was gone, so private.reply_counts
--     could not find the idea and bet_ideas.comments was never decremented for them.
--   * takes_drop_reactions / replies_drop_reactions: reactions point at their target with no
--     foreign key, so deleting a take or reply left its reactions behind. Now they go with it.
--
-- Every grant is explicit: default privileges can give PUBLIC EXECUTE on new functions.

-- ---------------------------------------------------------------------------
-- Take/reply deletion keeps counters and reactions right
-- ---------------------------------------------------------------------------

create function private.take_delete_replies() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The take still exists here, so private.reply_counts finds its idea and decrements comments.
  delete from public.replies r where r.take_id = old.id;
  return old;
end $$;
revoke all on function private.take_delete_replies() from public, anon, authenticated;

create trigger takes_delete_replies_first before delete on public.takes
for each row execute function private.take_delete_replies();

-- tg_argv[0] is the reaction_target of the table the trigger is on ('take' | 'reply').
create function private.drop_target_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reactions x
  where x.target_kind = tg_argv[0]::public.reaction_target and x.target_id = old.id;
  return null;
end $$;
revoke all on function private.drop_target_reactions() from public, anon, authenticated;

create trigger takes_drop_reactions after delete on public.takes
for each row execute function private.drop_target_reactions('take');
create trigger replies_drop_reactions after delete on public.replies
for each row execute function private.drop_target_reactions('reply');

-- ---------------------------------------------------------------------------
-- delete_user_data
-- ---------------------------------------------------------------------------

create function private.delete_user_data(uid text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  n integer;
  counts jsonb := '{}'::jsonb;
begin
  if uid is null or uid !~ '^user_[A-Za-z0-9]+$' then
    raise exception 'delete_user_data: not a Clerk user id' using errcode = '22023';
  end if;

  -- Two deliveries of the same webhook run one after the other, not interleaved.
  perform pg_advisory_xact_lock(hashtextextended('delete_user_data:' || uid, 0));

  -- Order matters: delete replies before takes and takes before the profile, so each
  -- counter trigger still finds the row it needs to decrement.

  delete from public.reactions where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('reactions', n);

  delete from public.replies where author_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('replies', n);

  -- Other people's replies on these takes go too (takes_delete_replies_first).
  select count(*) into n from public.replies r join public.takes t on t.id = r.take_id where t.author_id = uid;
  counts := counts || jsonb_build_object('replies_on_their_takes', n);
  delete from public.takes where author_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('takes', n);

  delete from public.notifications where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('notifications', n);

  delete from public.favorites where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('favorites', n);

  delete from public.saves where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('saves', n);

  delete from public.push_subscriptions where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('push_subscriptions', n);

  delete from public.feedback where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('feedback', n);

  delete from public.follows where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('follows', n);

  delete from public.follows where target_kind = 'user' and target_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('followed_by', n);

  delete from public.profile_settings where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('profile_settings', n);

  delete from public.profile_private where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('profile_private', n);

  delete from public.admins where user_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('admins', n);

  update public.review_log set actor_id = 'deleted_user' where actor_id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('review_log_anonymized', n);

  -- ADD NEW PER-USER TABLES ABOVE THIS LINE (see supabase/README.md). Anything with a
  -- foreign key to profiles on delete cascade also goes here, but list it explicitly
  -- anyway so the counts and the order are visible.

  delete from public.profiles where id = uid;
  get diagnostics n = row_count; counts := counts || jsonb_build_object('profiles', n);

  return counts;
end $$;

revoke all on function private.delete_user_data(text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.delete_user_data(text) to service_role;

create function public.delete_user_data(uid text) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select private.delete_user_data(uid);
$$;

revoke all on function public.delete_user_data(text) from public, anon, authenticated;
grant execute on function public.delete_user_data(text) to service_role;

comment on function private.delete_user_data(text) is
  'Deletes all per-user data for one Clerk user id (review_log rows are anonymized). Called by the clerk-webhook Edge Function on user.deleted. Service role only.';
