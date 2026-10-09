-- Evaluate the signed-in user's id once per query, not once per row
-- (Supabase advisor 0003 auth_rls_initplan): wrap auth.jwt() itself in a select.

alter policy "create your own profile" on public.profiles
  with check (id = ((select auth.jwt()) ->> 'sub'));
alter policy "edit your own profile" on public.profiles
  using (id = ((select auth.jwt()) ->> 'sub')) with check (id = ((select auth.jwt()) ->> 'sub'));

alter policy "see your own follows" on public.follows
  using (user_id = ((select auth.jwt()) ->> 'sub'));
alter policy "follow as yourself" on public.follows
  with check (user_id = ((select auth.jwt()) ->> 'sub'));
alter policy "unfollow your own" on public.follows
  using (user_id = ((select auth.jwt()) ->> 'sub'));

alter policy "see public takes and your own" on public.takes
  using (not is_private or author_id = ((select auth.jwt()) ->> 'sub'));
alter policy "post your own take" on public.takes
  with check (author_id = ((select auth.jwt()) ->> 'sub'));
alter policy "edit your own take" on public.takes
  using (author_id = ((select auth.jwt()) ->> 'sub')) with check (author_id = ((select auth.jwt()) ->> 'sub'));
alter policy "delete your own take" on public.takes
  using (author_id = ((select auth.jwt()) ->> 'sub'));

alter policy "reply as yourself on visible posts" on public.replies
  with check (
    author_id = ((select auth.jwt()) ->> 'sub')
    and (
      (parent_kind = 'take' and exists (select 1 from public.takes t where t.id = take_id))
      or (parent_kind = 'moment' and exists (select 1 from public.moments m where m.id = moment_id))
    )
  );
alter policy "delete your own reply" on public.replies
  using (author_id = ((select auth.jwt()) ->> 'sub'));

alter policy "react as yourself" on public.reactions
  with check (user_id = ((select auth.jwt()) ->> 'sub'));
alter policy "remove your own reaction" on public.reactions
  using (user_id = ((select auth.jwt()) ->> 'sub'));

alter policy "see your notifications" on public.notifications
  using (user_id = ((select auth.jwt()) ->> 'sub'));
alter policy "mark your notifications read" on public.notifications
  using (user_id = ((select auth.jwt()) ->> 'sub')) with check (user_id = ((select auth.jwt()) ->> 'sub'));
