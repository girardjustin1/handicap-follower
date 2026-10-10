-- @mention alerts, part 2: "@tony mentioned you" lands in your Inbox (and on your phone).
--
--   * notifications.thread       which conversation an alert opens: 'take:<uuid>' or
--                                'moment:<uuid>' (null for every other kind). The app opens
--                                #/thread/<kind>/<id>; without one, the idea.
--   * profile_settings.push_mentions  push switch for mentions (on by default). The Inbox row
--                                is written either way; this only decides the lock screen.
--   * private.notify_mentions()  parses @handles out of a post and writes one 'mention' row per
--                                person mentioned. Called by two AFTER triggers:
--                                  takes   insert, or update of text / is_private
--                                  replies insert
--
-- The parse follows the app's mentionQuery (web/src/components/social.tsx): an @ at the start
-- or after whitespace, then [A-Za-z0-9_.]. Trailing dots are dropped ("nice call @tony." is
-- @tony; handles can't end in a dot). Case-insensitive, de-duplicated, at most 20 people per
-- post, matched on lower(profiles.handle). Handicappers' handles (@TheKostos) aren't ROAR
-- users, so they never match a profile and write nothing.
--
-- Skipped: the author mentioning themselves, private takes (a vote only its author sees),
-- and replies under a private take. dedupe_key is mention:take:<id> / mention:reply:<id>,
-- unique per user + kind, with ON CONFLICT DO NOTHING: editing a take never re-alerts anyone
-- already alerted, and only someone newly mentioned in the edit gets one.
--
-- The functions are SECURITY DEFINER (notifications are service-role-only to insert) with an
-- empty search_path, and nobody can call them directly. Every grant is restated
-- revoke-then-grant.

-- ---------------------------------------------------------------------------
-- notifications.thread
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column thread text check (thread ~ '^(take|moment):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');

comment on column public.notifications.thread is
  'The conversation a mention alert opens: take:<uuid> or moment:<uuid>. Null for other kinds.';

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

-- ---------------------------------------------------------------------------
-- profile_settings.push_mentions
-- ---------------------------------------------------------------------------

alter table public.profile_settings
  add column push_mentions boolean not null default true;

comment on column public.profile_settings.push_mentions is 'Push: someone @mentions you in a take or a reply.';

revoke all on public.profile_settings from public, anon, authenticated;
grant select on public.profile_settings to authenticated;
grant insert (user_id, app_lock, show_votes, findable_by_handle, push_new_call, push_results, push_line_moves, push_daily, push_mentions)
  on public.profile_settings to authenticated;
grant update (app_lock, show_votes, findable_by_handle, push_new_call, push_results, push_line_moves, push_daily, push_mentions)
  on public.profile_settings to authenticated;
grant all on public.profile_settings to service_role;

-- ---------------------------------------------------------------------------
-- The writer
-- ---------------------------------------------------------------------------

create function private.notify_mentions(p_author text, p_text text, p_idea uuid, p_thread text, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_handle text;
  v_body text;
begin
  if p_text is null or position('@' in p_text) = 0 then return; end if;
  select pr.handle into v_handle from public.profiles pr where pr.id = p_author;
  if v_handle is null then return; end if;

  v_body := btrim(regexp_replace(p_text, '\s+', ' ', 'g'));
  if char_length(v_body) > 140 then v_body := rtrim(left(v_body, 139)) || '…'; end if;

  insert into public.notifications (user_id, kind, title, body, idea_id, thread, dedupe_key, covers)
  select pr.id, 'mention', '@' || v_handle || ' mentioned you', v_body, p_idea, p_thread, p_key, array[p_thread]
  from public.profiles pr
  where pr.id <> p_author
    and lower(pr.handle) in (
      select h from (
        select distinct lower(rtrim(m[1], '.')) as h
        from regexp_matches(p_text, '(?:^|\s)@([A-Za-z0-9_.]+)', 'g') as m
      ) t
      where h <> ''
      limit 20
    )
  on conflict (user_id, kind, dedupe_key) do nothing;
end $$;

revoke all on function private.notify_mentions(text, text, uuid, text, text) from public, anon, authenticated;

-- takes: a public take's note. A vote with no note is private and has no text anyway.
create function private.take_mentions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.text is not null and not new.is_private then
    perform private.notify_mentions(new.author_id, new.text, new.idea_id, 'take:' || new.id, 'mention:take:' || new.id);
  end if;
  return null;
end $$;

revoke all on function private.take_mentions() from public, anon, authenticated;

create trigger takes_mentions after insert or update of text, is_private on public.takes
for each row execute function private.take_mentions();

-- replies: on a take (the alert carries the take's idea) or on a handicapper's moment.
create function private.reply_mentions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_idea uuid;
  v_private boolean;
begin
  if new.parent_kind = 'take' then
    select t.idea_id, t.is_private into v_idea, v_private from public.takes t where t.id = new.take_id;
    if v_private is distinct from false then return null; end if;
    perform private.notify_mentions(new.author_id, new.text, v_idea, 'take:' || new.take_id, 'mention:reply:' || new.id);
  else
    perform private.notify_mentions(new.author_id, new.text, null, 'moment:' || new.moment_id, 'mention:reply:' || new.id);
  end if;
  return null;
end $$;

revoke all on function private.reply_mentions() from public, anon, authenticated;

create trigger replies_mentions after insert on public.replies
for each row execute function private.reply_mentions();
