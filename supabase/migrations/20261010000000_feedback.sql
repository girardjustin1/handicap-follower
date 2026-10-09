-- Feedback: the in-app "What do you think?" sheet saves here for signed-in friends.
--
--   * Anyone signed in (with a profile) can add their own feedback. Nobody can edit or
--     delete it from the app.
--   * Only the owner reads it: admins (public.admins, from the review-queue migration),
--     checked with the same is_admin() the review queue uses. A friend can't even read
--     their own notes back — they go to the owner, like an email.
--   * A light flood guard: at most 20 notes per person per 10 minutes.
--   * Goes when the profile goes (account deletion).
--
-- Every grant is explicit: default privileges can give anon/authenticated ALL on new
-- objects and PUBLIC EXECUTE on new functions, so each object starts from "revoke all".

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.jwt() ->> 'sub') references public.profiles (id) on delete cascade,
  -- Where they were: the human label ("Bet idea · Ravens +3.5") and the hash route.
  screen text not null check (char_length(screen) between 1 and 120),
  route text not null default '' check (char_length(route) <= 300),
  mood text check (mood in ('😍', '🙂', '😐', '😕', '😤')),
  text text check (char_length(text) between 1 and 4000),
  -- The build they were on (web@<commit>), so a note can be matched to a deploy.
  app_version text not null default '' check (char_length(app_version) <= 80),
  created_at timestamptz not null default now(),
  check (text is not null or mood is not null)
);
create index feedback_created_at_idx on public.feedback (created_at desc);
create index feedback_user_id_idx on public.feedback (user_id, created_at desc);

comment on table public.feedback is 'In-app feedback notes. Users insert their own; only admins (is_admin()) read.';

alter table public.feedback enable row level security;

create policy "send your own feedback" on public.feedback
  for insert to authenticated with check (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "the owner reads feedback" on public.feedback
  for select to authenticated using ((select public.is_admin()));

revoke all on public.feedback from public, anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (user_id, screen, route, mood, text, app_version) on public.feedback to authenticated;
grant all on public.feedback to service_role;

-- Flood guard. Definer so it can count rows the sender can't select; it only reads and raises.
create function private.feedback_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.feedback f
      where f.user_id = new.user_id and f.created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'too much feedback at once' using errcode = 'check_violation', constraint = 'feedback_rate_limit';
  end if;
  return new;
end $$;
revoke all on function private.feedback_rate_limit() from public, anon, authenticated;

create trigger feedback_rate_limit before insert on public.feedback
for each row execute function private.feedback_rate_limit();
