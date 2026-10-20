-- Test for private.delete_user_data. One statement, always rolled back: it ends by raising
-- an exception whose message is the verdict, so nothing it writes is ever kept.
--
--   Expected output:  ERROR:  delete_user_data test PASSED (rolled back): {...}
--   On a failure:     ERROR:  delete_user_data test FAILED (rolled back): [...]
--
-- Run it with the Supabase MCP execute_sql, the SQL editor, or psql against a database that has
-- migration 20261012010000_delete_user_data applied. It needs at least one bet idea, one moment
-- and one handicapper (any will do; their counters are checked and the changes rolled back).
--
-- Scenario: a victim and a bystander, each with a profile, private row, settings, favorite,
-- follows (of a handicapper and of each other), a save, a push device, a feedback note, a public tail/fade take on the same idea,
-- replies on each other's takes and on a moment, reactions on each other's posts, a
-- notification; the victim is also an admin with a review_log row. Then the victim is deleted.

do $test$
declare
  victim constant text := 'user_cleanupTestVictim0';
  other constant text := 'user_cleanupTestOther00';
  v_idea uuid;
  v_moment uuid;
  v_hc uuid;
  v_take uuid;
  o_take uuid;
  v_reply uuid;
  o_reply uuid;
  before_idea record;
  before_followers integer;
  after_idea record;
  after_followers integer;
  first_run jsonb;
  second_run jsonb;
  fails text[] := '{}';
  n bigint;
  col record;
begin
  select id into v_idea from public.bet_ideas order by created_at limit 1;
  select id into v_moment from public.moments order by created_at limit 1;
  select id into v_hc from public.handicappers order by created_at limit 1;
  if v_idea is null or v_moment is null or v_hc is null then
    raise exception 'delete_user_data test SKIPPED: needs a bet idea, a moment and a handicapper';
  end if;
  select tails, fades, comments into before_idea from public.bet_ideas where id = v_idea;
  select followers into before_followers from public.handicappers where id = v_hc;

  -- People
  insert into public.profiles (id, handle, display_name) values (victim, 'cleanup_victim', 'Victim'), (other, 'cleanup_other', 'Other');
  insert into public.profile_private (user_id, birthdate) values (victim, '1990-01-01'), (other, '1990-01-01');
  insert into public.profile_settings (user_id) values (victim), (other);
  insert into public.favorites (user_id, handicapper_id) values (victim, v_hc), (other, v_hc);
  insert into public.follows (user_id, target_kind, target_id) values
    (victim, 'handicapper', v_hc::text), (other, 'handicapper', v_hc::text),
    (victim, 'user', other), (other, 'user', victim);
  insert into public.admins (user_id) values (victim);
  insert into public.saves (user_id, kind, target_id) values (victim, 'bet', v_idea::text), (other, 'bet', v_idea::text);
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
    (victim, 'https://push.example/cleanup-victim', 'k', 'a'), (other, 'https://push.example/cleanup-other', 'k', 'a');
  insert into public.feedback (user_id, screen, text) values (victim, 'Feed', 'victim note'), (other, 'Feed', 'other note');

  -- Takes, replies, reactions
  insert into public.takes (idea_id, author_id, action, text, is_private) values (v_idea, victim, 'tail', 'victim note', false) returning id into v_take;
  insert into public.takes (idea_id, author_id, action, text, is_private) values (v_idea, other, 'fade', 'other note', false) returning id into o_take;
  insert into public.replies (parent_kind, take_id, author_id, text) values ('take', o_take, victim, 'victim on other') returning id into v_reply;
  insert into public.replies (parent_kind, take_id, author_id, text) values ('take', v_take, other, 'other on victim');
  insert into public.replies (parent_kind, take_id, author_id, text) values ('take', v_take, victim, 'victim on own');
  insert into public.replies (parent_kind, take_id, author_id, text) values ('take', o_take, other, 'other on own') returning id into o_reply;
  insert into public.replies (parent_kind, moment_id, author_id, text) values ('moment', v_moment, victim, 'victim on moment');
  insert into public.replies (parent_kind, moment_id, author_id, text) values ('moment', v_moment, other, 'other on moment');
  insert into public.reactions (target_kind, target_id, user_id, emoji) values
    ('take', o_take, victim, '🔥'),     -- victim's own reaction on other's take
    ('take', v_take, other, '🧠'),      -- other's reaction on victim's take (goes with the take)
    ('reply', v_reply, other, '💰'),    -- other's reaction on victim's reply (goes with the reply)
    ('reply', o_reply, other, '🫡'),    -- other's reaction on other's reply (stays)
    ('moment', v_moment, victim, '🔒'), ('moment', v_moment, other, '🔒');

  insert into public.notifications (user_id, kind, title, body, dedupe_key) values (victim, 'reply', 't', 'b', 'cleanup-test-victim'), (other, 'reply', 't', 'b', 'cleanup-test-other');
  insert into public.review_log (idea_id, actor_id, action, before, after) values (v_idea, victim, 'confirm', '{}', '{}');

  -- Delete the victim, twice.
  first_run := private.delete_user_data(victim);
  second_run := private.delete_user_data(victim);

  -- 1. Nothing anywhere still points at the victim: every text column in public that holds a
  --    user id (by name, or by foreign key to profiles), plus follows of the victim.
  for col in
    select c.table_name, c.column_name
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.data_type = 'text'
      and (c.column_name in ('user_id', 'author_id', 'actor_id', 'owner_id', 'created_by')
           or (c.table_name = 'profiles' and c.column_name = 'id')
           or exists (
             select 1 from pg_constraint k
             join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
             where k.contype = 'f' and k.confrelid = 'public.profiles'::regclass
               and k.conrelid = to_regclass(format('public.%I', c.table_name)) and a.attname = c.column_name))
  loop
    execute format('select count(*) from public.%I where %I = $1', col.table_name, col.column_name) into n using victim;
    if n > 0 then fails := fails || format('%s.%s still has %s row(s)', col.table_name, col.column_name, n); end if;
  end loop;
  select count(*) into n from public.follows where target_kind = 'user' and target_id = victim;
  if n > 0 then fails := fails || format('follows of the victim: %s', n); end if;

  -- 2. No orphans: replies on the victim's take, and reactions on the victim's take/reply.
  select count(*) into n from public.replies where take_id = v_take;
  if n > 0 then fails := fails || format('replies left on deleted take: %s', n); end if;
  select count(*) into n from public.reactions where target_id in (v_take, v_reply);
  if n > 0 then fails := fails || format('reactions left on deleted take/reply: %s', n); end if;

  -- 3. The bystander's rows are intact.
  if (select count(*) from public.profiles where id = other) <> 1 then fails := fails || 'other profile gone'::text; end if;
  if (select count(*) from public.profile_private where user_id = other) <> 1 then fails := fails || 'other private row gone'::text; end if;
  if (select count(*) from public.profile_settings where user_id = other) <> 1 then fails := fails || 'other settings gone'::text; end if;
  if (select count(*) from public.favorites where user_id = other) <> 1 then fails := fails || 'other favorite gone'::text; end if;
  if (select count(*) from public.follows where user_id = other and target_kind = 'handicapper') <> 1 then fails := fails || 'other follow gone'::text; end if;
  if (select count(*) from public.takes where id = o_take) <> 1 then fails := fails || 'other take gone'::text; end if;
  if (select count(*) from public.replies where author_id = other) <> 2 then fails := fails || 'other replies: expected 2 left (own take + moment)'::text; end if;
  if (select count(*) from public.reactions where user_id = other) <> 2 then fails := fails || 'other reactions: expected 2 left (own reply + moment)'::text; end if;
  if (select count(*) from public.notifications where user_id = other) <> 1 then fails := fails || 'other notification gone'::text; end if;
  if (select count(*) from public.saves where user_id = other) <> 1 then fails := fails || 'other save gone'::text; end if;
  if (select count(*) from public.push_subscriptions where user_id = other) <> 1 then fails := fails || 'other push device gone'::text; end if;
  if (select count(*) from public.feedback where user_id = other) <> 1 then fails := fails || 'other feedback gone'::text; end if;

  -- 4. Audit row kept, anonymized.
  if (select count(*) from public.review_log where idea_id = v_idea and actor_id = 'deleted_user') < 1 then
    fails := fails || 'review_log row not anonymized'::text;
  end if;

  -- 5. Counters: back to the starting values plus only the bystander's contribution
  --    (a fade with a public note = fades+1, comments+1; one reply on their own take = comments+1;
  --    one handicapper follow = followers+1). Also equal to a recount from the rows.
  select tails, fades, comments into after_idea from public.bet_ideas where id = v_idea;
  select followers into after_followers from public.handicappers where id = v_hc;
  if after_idea.tails <> before_idea.tails then fails := fails || format('tails %s -> %s', before_idea.tails, after_idea.tails); end if;
  if after_idea.fades <> before_idea.fades + 1 then fails := fails || format('fades %s -> %s, expected +1', before_idea.fades, after_idea.fades); end if;
  if after_idea.comments <> before_idea.comments + 2 then fails := fails || format('comments %s -> %s, expected +2', before_idea.comments, after_idea.comments); end if;
  if after_followers <> before_followers + 1 then fails := fails || format('followers %s -> %s, expected +1', before_followers, after_followers); end if;
  if after_idea.comments <> (select count(*) from public.takes t where t.idea_id = v_idea and t.text is not null and not t.is_private)
                          + (select count(*) from public.replies r join public.takes t on t.id = r.take_id where t.idea_id = v_idea) then
    fails := fails || 'comments counter differs from a recount'::text;
  end if;

  -- 6. Counts reported, and the second run touched nothing.
  if (first_run ->> 'profiles')::int <> 1 or (first_run ->> 'takes')::int <> 1 or (first_run ->> 'replies')::int <> 3
     or (first_run ->> 'replies_on_their_takes')::int <> 1 or (first_run ->> 'reactions')::int <> 2
     or (first_run ->> 'follows')::int <> 2 or (first_run ->> 'followed_by')::int <> 1
     or (first_run ->> 'review_log_anonymized')::int <> 1 or (first_run ->> 'admins')::int <> 1
     or (first_run ->> 'saves')::int <> 1 or (first_run ->> 'push_subscriptions')::int <> 1 or (first_run ->> 'feedback')::int <> 1 then
    fails := fails || format('unexpected first-run counts %s', first_run);
  end if;
  if exists (select 1 from jsonb_each_text(second_run) e where e.value <> '0') then
    fails := fails || format('second run was not a no-op: %s', second_run);
  end if;

  -- 7. Bad ids are refused.
  begin
    perform private.delete_user_data('');
    fails := fails || 'empty id was accepted'::text;
  exception when invalid_parameter_value then null;
  end;

  if cardinality(fails) = 0 then
    raise exception 'delete_user_data test PASSED (rolled back): first run %, second run %', first_run, second_run;
  else
    raise exception 'delete_user_data test FAILED (rolled back): %', to_jsonb(fails);
  end if;
end
$test$;
