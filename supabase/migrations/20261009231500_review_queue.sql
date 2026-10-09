-- Review queue: the owner approves, fixes or rejects the bet ideas the engine
-- marked needs_review (friends only see confirmed ones).
--
--   * public.admins       Clerk user ids allowed to review. Written only by the engine's
--                         `pnpm make-admin` (service role). No client access at all.
--   * public.review_log   One audit row per action: who, when, what it was before and after.
--                         No client access; the engine (service role) can read it.
--   * RPCs (signed-in users can call them; each one checks admins first and refuses with
--     42501 for anyone else):
--       is_admin()                          → boolean, true only for an admin
--       review_queue(p_limit, p_offset)     → { total, items: [...] } needs_review ideas with
--                                             moment, episode, legs, reasons, match, lines
--       review_set(idea_id, status, note)   → confirm or reject
--       review_edit(idea_id, patch, note)   → fix selection / stated line / price / bet type /
--                                             attribution (and optionally confirm in the same step)
--       review_undo(log_id)                 → put an idea back exactly as that action found it
--
-- Where the privileged code lives: the public RPCs are SECURITY INVOKER one-liners. The
-- SECURITY DEFINER bodies (which may read admins and write bet_ideas) live in the `review`
-- schema, which the Data API does not expose; authenticated gets USAGE on it and EXECUTE on
-- the five entry points only. So nothing privileged is reachable except through the
-- admin-checked RPCs, and the Security Advisor has no new definer-in-API warnings.
--
-- Every grant is explicit: default privileges can give anon/authenticated ALL on new
-- objects and PUBLIC EXECUTE on new functions, so each object starts from "revoke all".
-- No existing policy changes.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.admins (
  user_id text primary key check (user_id ~ '^user_[A-Za-z0-9]+$'),   -- Clerk user id
  added_at timestamptz not null default now()
);

create table public.review_log (
  id bigint generated always as identity primary key,
  -- No foreign key: the audit trail outlives an idea the engine re-loads or deletes.
  idea_id uuid not null,
  actor_id text not null,                                              -- Clerk user id
  action text not null check (action in ('confirm', 'reject', 'edit', 'undo')),
  note text check (note is null or char_length(note) between 1 and 1000),
  before jsonb not null,
  after jsonb not null,
  undoes bigint references public.review_log (id),
  created_at timestamptz not null default now()
);
create index review_log_idea_id_idx on public.review_log (idea_id, created_at desc);
-- One undo per action (also the index for the foreign key).
create unique index review_log_undoes_key on public.review_log (undoes) where undoes is not null;

comment on table public.admins is 'Who can use the review queue. Service role only (pnpm make-admin); the app asks is_admin().';
comment on table public.review_log is 'Audit trail of review-queue actions (before/after snapshots). Written by the review RPCs; service role can read.';

alter table public.admins enable row level security;
alter table public.review_log enable row level security;

-- Explicit "nobody" policies: the API roles have no grants either; this just says so.
create policy "no client access" on public.admins for all to anon, authenticated using (false) with check (false);
create policy "no client access" on public.review_log for all to anon, authenticated using (false) with check (false);

revoke all on public.admins, public.review_log from public, anon, authenticated;
revoke all on sequence public.review_log_id_seq from public, anon, authenticated;
grant all on public.admins, public.review_log to service_role;
grant usage, select on sequence public.review_log_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- The review schema (not exposed by the Data API)
-- ---------------------------------------------------------------------------

create schema review;
revoke all on schema review from public, anon, authenticated;
grant usage on schema review to authenticated;

-- Refuses anyone who isn't in admins. Runs inside the definer functions below.
create function review.assert_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.admins a where a.user_id = ((select auth.jwt()) ->> 'sub')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

-- The editable state of one idea, as stored in review_log.before / after.
create function review.snapshot(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'review_status', i.review_status,
    'bet_type', i.bet_type,
    'attribution', i.attribution,
    'guest_name', i.guest_name,
    'guest_handicapper_id', i.guest_handicapper_id,
    'stated_price', i.stated_price,
    'legs', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'selection', l.selection, 'stated_line', l.stated_line) order by l.position)
      from public.bet_legs l where l.idea_id = i.id
    ), '[]'::jsonb)
  )
  from public.bet_ideas i
  where i.id = p_id;
$$;

-- Write a snapshot back (used by edit and undo).
create function review.apply(p_id uuid, s jsonb) returns void
language plpgsql volatile set search_path = '' as $$
declare
  leg jsonb;
begin
  update public.bet_ideas set
    review_status = (s ->> 'review_status')::public.review_status,
    bet_type = (s ->> 'bet_type')::public.bet_type,
    attribution = (s ->> 'attribution')::public.attribution,
    guest_name = s ->> 'guest_name',
    guest_handicapper_id = (s ->> 'guest_handicapper_id')::uuid,
    stated_price = (s ->> 'stated_price')::integer
  where id = p_id;
  for leg in select x from jsonb_array_elements(coalesce(s -> 'legs', '[]'::jsonb)) as t(x) loop
    update public.bet_legs set
      selection = leg ->> 'selection',
      stated_line = (leg ->> 'stated_line')::numeric
    where id = (leg ->> 'id')::uuid and idea_id = p_id;
  end loop;
end $$;

revoke all on function review.assert_admin(), review.snapshot(uuid), review.apply(uuid, jsonb) from public, anon, authenticated;

create function review.caller_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = ((select auth.jwt()) ->> 'sub'));
$$;

-- needs_review ideas with everything the review card shows. Shapes match web/src/live/rows.ts.
create function review.queue(p_limit integer, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  lim integer := least(greatest(coalesce(p_limit, 50), 0), 500);
  skip integer := greatest(coalesce(p_offset, 0), 0);
  total integer;
  items jsonb;
begin
  perform review.assert_admin();
  select count(*) into total from public.bet_ideas where review_status = 'needs_review';
  select coalesce(jsonb_agg(x.item order by x.posted_at desc, x.created_at, x.id), '[]'::jsonb) into items
  from (
    select m.posted_at, i.created_at, i.id,
      jsonb_build_object(
        'idea', to_jsonb(i) || jsonb_build_object(
          'bet_legs', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', l.id, 'position', l.position, 'sport', l.sport, 'away', l.away, 'home', l.home,
              'away_abbr', l.away_abbr, 'home_abbr', l.home_abbr, 'starts_at', l.starts_at,
              'selection', l.selection, 'stated_line', l.stated_line, 'result', l.result
            ) order by l.position)
            from public.bet_legs l where l.idea_id = i.id
          ), '[]'::jsonb),
          'idea_reasons', coalesce((
            select jsonb_agg(jsonb_build_object('position', r.position, 'text', r.text, 't_seconds', r.t_seconds) order by r.position)
            from public.idea_reasons r where r.idea_id = i.id
          ), '[]'::jsonb)
        ),
        'moment', jsonb_build_object(
          'id', m.id, 'handicapper_id', m.handicapper_id, 'source_kind', m.source_kind, 'episode_id', m.episode_id,
          't_seconds', m.t_seconds, 'post_url', m.post_url, 'posted_at', m.posted_at, 'text', m.text
        ),
        'episode', case when e.id is null then null else jsonb_build_object(
          'id', e.id, 'handicapper_id', e.handicapper_id, 'external_id', e.external_id, 'title', e.title,
          'video_url', e.video_url, 'started_at', e.started_at, 'duration_sec', e.duration_sec
        ) end,
        'handicapper', jsonb_build_object('id', h.id, 'slug', h.slug, 'name', h.name),
        'guest_handicapper', case when g.id is null then null else jsonb_build_object('id', g.id, 'slug', g.slug, 'name', g.name) end,
        -- Latest price per leg and book (leg_id null = a whole-bet price).
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object(
            'idea_id', s.idea_id, 'leg_id', s.leg_id, 'book', s.book, 'line', s.line, 'price', s.price,
            'link_depth', s.link_depth, 'link_url', s.link_url, 'captured_at', s.captured_at
          ))
          from (
            select distinct on (ls.leg_id, ls.book) ls.*
            from public.line_snapshots ls
            where ls.idea_id = i.id
            order by ls.leg_id, ls.book, ls.captured_at desc
          ) s
        ), '[]'::jsonb)
      ) as item
    from public.bet_ideas i
    join public.moments m on m.id = i.moment_id
    join public.handicappers h on h.id = i.handicapper_id
    left join public.episodes e on e.id = m.episode_id
    left join public.handicappers g on g.id = i.guest_handicapper_id
    where i.review_status = 'needs_review'
    order by m.posted_at desc, i.created_at, i.id
    limit lim offset skip
  ) x;
  return jsonb_build_object('total', total, 'items', items);
end $$;

-- Confirm or reject.
create function review.set_status(p_idea_id uuid, p_status text, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  actor text := (select auth.jwt()) ->> 'sub';
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before jsonb;
  v_after jsonb;
  new_id bigint;
begin
  perform review.assert_admin();
  if p_status is null or p_status not in ('confirmed', 'rejected') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;
  if char_length(v_note) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'note_too_long');
  end if;
  perform 1 from public.bet_ideas where id = p_idea_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  v_before := review.snapshot(p_idea_id);
  if v_before ->> 'review_status' = p_status then
    return jsonb_build_object('ok', true, 'unchanged', true, 'log_id', null);
  end if;
  v_after := v_before || jsonb_build_object('review_status', p_status);
  perform review.apply(p_idea_id, v_after);
  insert into public.review_log (idea_id, actor_id, action, note, before, after)
  values (p_idea_id, actor, case p_status when 'confirmed' then 'confirm' else 'reject' end, v_note, v_before, v_after)
  returning id into new_id;
  return jsonb_build_object('ok', true, 'log_id', new_id, 'after', v_after);
end $$;

-- Fix the extracted fields. Patch keys (all optional):
--   bet_type, attribution ('own' | 'guest' | 'lean'), guest_name (text | null),
--   guest_handicapper (slug | null), stated_price (American odds | null),
--   review_status ('needs_review' | 'confirmed'),
--   legs: [{ id, selection?, stated_line? }]
create function review.edit(p_idea_id uuid, p_patch jsonb, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  actor text := (select auth.jwt()) ->> 'sub';
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before jsonb;
  v_after jsonb;
  k text;
  v jsonb;
  legs jsonb;
  leg jsonb;
  idx integer;
  txt text;
  n numeric;
  gid uuid;
  gname text;
  new_id bigint;
begin
  perform review.assert_admin();
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'invalid_patch');
  end if;
  if char_length(v_note) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'note_too_long');
  end if;
  perform 1 from public.bet_ideas where id = p_idea_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  v_before := review.snapshot(p_idea_id);
  v_after := v_before;
  legs := v_before -> 'legs';

  for k, v in select e.key, e.value from jsonb_each(p_patch) as e loop
    case k
      when 'bet_type' then
        if jsonb_typeof(v) <> 'string' or not ((v #>> '{}') = any (enum_range(null::public.bet_type)::text[])) then
          return jsonb_build_object('ok', false, 'error', 'invalid_bet_type');
        end if;
        v_after := v_after || jsonb_build_object('bet_type', v);
      when 'attribution' then
        if jsonb_typeof(v) <> 'string' or not ((v #>> '{}') = any (enum_range(null::public.attribution)::text[])) then
          return jsonb_build_object('ok', false, 'error', 'invalid_attribution');
        end if;
        v_after := v_after || jsonb_build_object('attribution', v);
      when 'review_status' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('needs_review', 'confirmed') then
          return jsonb_build_object('ok', false, 'error', 'invalid_status');
        end if;
        v_after := v_after || jsonb_build_object('review_status', v);
      when 'stated_price' then
        if jsonb_typeof(v) = 'null' then
          v_after := v_after || jsonb_build_object('stated_price', null);
        elsif jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric)
              and abs((v #>> '{}')::numeric) between 100 and 100000 then
          v_after := v_after || jsonb_build_object('stated_price', (v #>> '{}')::integer);
        else
          return jsonb_build_object('ok', false, 'error', 'invalid_price');
        end if;
      when 'guest_name' then
        if jsonb_typeof(v) = 'null' then
          v_after := v_after || jsonb_build_object('guest_name', null);
        elsif jsonb_typeof(v) = 'string' then
          txt := nullif(btrim(v #>> '{}'), '');
          if char_length(txt) > 60 then
            return jsonb_build_object('ok', false, 'error', 'invalid_guest_name');
          end if;
          v_after := v_after || jsonb_build_object('guest_name', txt);
        else
          return jsonb_build_object('ok', false, 'error', 'invalid_guest_name');
        end if;
      when 'guest_handicapper' then
        if jsonb_typeof(v) = 'null' then
          v_after := v_after || jsonb_build_object('guest_handicapper_id', null);
        elsif jsonb_typeof(v) = 'string' then
          select h.id, h.name into gid, gname from public.handicappers h where h.slug = (v #>> '{}');
          if gid is null then
            return jsonb_build_object('ok', false, 'error', 'unknown_handicapper');
          end if;
          v_after := v_after || jsonb_build_object('guest_handicapper_id', gid);
          -- Picking a guest handicapper names the guest, unless the patch names them itself.
          if not (p_patch ? 'guest_name') then
            v_after := v_after || jsonb_build_object('guest_name', gname);
          end if;
        else
          return jsonb_build_object('ok', false, 'error', 'unknown_handicapper');
        end if;
      when 'legs' then
        if jsonb_typeof(v) <> 'array' then
          return jsonb_build_object('ok', false, 'error', 'invalid_legs');
        end if;
        for leg in select x from jsonb_array_elements(v) as t(x) loop
          if jsonb_typeof(leg) <> 'object' or jsonb_typeof(leg -> 'id') <> 'string' then
            return jsonb_build_object('ok', false, 'error', 'invalid_legs');
          end if;
          idx := null;
          select (t.ord - 1)::integer into idx
          from jsonb_array_elements(legs) with ordinality as t(x, ord)
          where t.x ->> 'id' = leg ->> 'id';
          if idx is null then
            return jsonb_build_object('ok', false, 'error', 'unknown_leg');
          end if;
          if leg ? 'selection' then
            txt := case when jsonb_typeof(leg -> 'selection') = 'string' then btrim(leg ->> 'selection') end;
            if txt is null or txt = '' or char_length(txt) > 200 then
              return jsonb_build_object('ok', false, 'error', 'invalid_selection');
            end if;
            legs := jsonb_set(legs, array[idx::text, 'selection'], to_jsonb(txt));
          end if;
          if leg ? 'stated_line' then
            if jsonb_typeof(leg -> 'stated_line') = 'null' then
              legs := jsonb_set(legs, array[idx::text, 'stated_line'], 'null'::jsonb);
            elsif jsonb_typeof(leg -> 'stated_line') = 'number' and abs((leg ->> 'stated_line')::numeric) < 10000 then
              n := round((leg ->> 'stated_line')::numeric, 1);
              legs := jsonb_set(legs, array[idx::text, 'stated_line'], to_jsonb(n));
            else
              return jsonb_build_object('ok', false, 'error', 'invalid_line');
            end if;
          end if;
        end loop;
        v_after := jsonb_set(v_after, '{legs}', legs);
      else
        return jsonb_build_object('ok', false, 'error', 'unknown_field', 'field', k);
    end case;
  end loop;

  if v_after ->> 'attribution' = 'guest' and coalesce(v_after ->> 'guest_name', '') = '' then
    return jsonb_build_object('ok', false, 'error', 'guest_needs_name');
  end if;
  if v_after = v_before then
    return jsonb_build_object('ok', true, 'unchanged', true, 'log_id', null);
  end if;
  perform review.apply(p_idea_id, v_after);
  insert into public.review_log (idea_id, actor_id, action, note, before, after)
  values (p_idea_id, actor, 'edit', v_note, v_before, v_after)
  returning id into new_id;
  return jsonb_build_object('ok', true, 'log_id', new_id, 'after', v_after);
end $$;

-- Put an idea back exactly as one action found it. Refused if the idea changed since.
create function review.undo(p_log_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  actor text := (select auth.jwt()) ->> 'sub';
  r public.review_log;
  cur jsonb;
  new_id bigint;
begin
  perform review.assert_admin();
  select * into r from public.review_log where id = p_log_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if r.action = 'undo' then
    return jsonb_build_object('ok', false, 'error', 'cannot_undo');
  end if;
  if exists (select 1 from public.review_log u where u.undoes = r.id) then
    return jsonb_build_object('ok', false, 'error', 'already_undone');
  end if;
  perform 1 from public.bet_ideas where id = r.idea_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  cur := review.snapshot(r.idea_id);
  if cur <> r.after then
    return jsonb_build_object('ok', false, 'error', 'changed_since');
  end if;
  perform review.apply(r.idea_id, r.before);
  insert into public.review_log (idea_id, actor_id, action, before, after, undoes)
  values (r.idea_id, actor, 'undo', cur, r.before, r.id)
  returning id into new_id;
  return jsonb_build_object('ok', true, 'log_id', new_id, 'after', r.before);
end $$;

revoke all on function review.caller_is_admin(), review.queue(integer, integer), review.set_status(uuid, text, text),
  review.edit(uuid, jsonb, text), review.undo(bigint) from public, anon, authenticated;
grant execute on function review.caller_is_admin(), review.queue(integer, integer), review.set_status(uuid, text, text),
  review.edit(uuid, jsonb, text), review.undo(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- The RPCs (public, SECURITY INVOKER: they only forward to the review schema)
-- ---------------------------------------------------------------------------

create function public.is_admin() returns boolean
language sql stable security invoker set search_path = '' as $$
  select review.caller_is_admin();
$$;

create function public.review_queue(p_limit integer default 50, p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select review.queue(p_limit, p_offset);
$$;

create function public.review_set(idea_id uuid, status text, note text default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select review.set_status(idea_id, status, note);
$$;

create function public.review_edit(idea_id uuid, patch jsonb, note text default null) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select review.edit(idea_id, patch, note);
$$;

create function public.review_undo(log_id bigint) returns jsonb
language sql volatile security invoker set search_path = '' as $$
  select review.undo(log_id);
$$;

revoke all on function public.is_admin(), public.review_queue(integer, integer), public.review_set(uuid, text, text),
  public.review_edit(uuid, jsonb, text), public.review_undo(bigint) from public, anon, authenticated;
grant execute on function public.is_admin(), public.review_queue(integer, integer), public.review_set(uuid, text, text),
  public.review_edit(uuid, jsonb, text), public.review_undo(bigint) to authenticated;
