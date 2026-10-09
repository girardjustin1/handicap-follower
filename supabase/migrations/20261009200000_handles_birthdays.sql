-- Handles, birthdays and the app PIN.
--
--   * profiles.handle: 3–20 chars, lowercase letters / digits / underscore, starts
--     with a letter. Stored lowercase, so the existing unique constraint is
--     case-insensitive. A few words are reserved (staff-looking names and the
--     handicappers we follow).
--   * handle_available(text): the sign-up screen checks a handle before an account
--     exists, so anon can call it. It only ever answers true/false.
--   * profile_private: one row per user with their birthday (21+ enforced here,
--     not just in the app) and the app-lock PIN. Only the owner can read their
--     row, and never the PIN hash: the PIN is set and checked through RPCs.
--   * save_my_profile(): creates/updates the profile and the birthday row in one
--     transaction, so a taken handle or an under-21 birthday writes nothing.
--
-- Every grant is explicit: default privileges can give anon/authenticated ALL on
-- new objects, so each object starts from "revoke all".

-- ---------------------------------------------------------------------------
-- Handle rules
-- ---------------------------------------------------------------------------

-- No rows exist yet (checked before writing this), so the stricter rule applies to everything.
alter table public.profiles drop constraint profiles_handle_check;
alter table public.profiles add constraint profiles_handle_check check (handle ~ '^[a-z][a-z0-9_]{2,19}$');

-- Only called from security-definer code (handle_available, the trigger below).
create function private.handle_reserved(h text) returns boolean
language sql stable set search_path = '' as $$
  select lower(h) = any (array[
      'admin', 'administrator', 'support', 'help', 'staff', 'team', 'official', 'moderator', 'mod',
      'system', 'root', 'api', 'www', 'app', 'null', 'undefined', 'me', 'settings', 'login', 'signup',
      'engine', 'handicapper', 'handicappers', 'handicapfollower', 'handicap_follower',
      'kostos', 'thekostos', 'nickkostos', 'nick_kostos', 'femi', 'abebefe', 'femiabebefe'
    ])
    -- Handicappers' own names on the app (slugs and X handles).
    or exists (select 1 from public.handicappers c where c.slug = lower(h) or lower(c.handle) = lower(h));
$$;
revoke all on function private.handle_reserved(text) from public, anon, authenticated;

-- Definer so it can read the private helper; it only raises, never writes.
create function private.profiles_handle_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.handle_reserved(new.handle) then
    raise exception 'handle "%" is reserved', new.handle using errcode = 'check_violation', constraint = 'profiles_handle_reserved';
  end if;
  return new;
end $$;
revoke all on function private.profiles_handle_guard() from public, anon, authenticated;

create trigger profiles_handle_guard before insert or update of handle on public.profiles
for each row execute function private.profiles_handle_guard();

-- true = this handle is valid, not reserved and not taken.
create function public.handle_available(handle text) returns boolean
language sql stable security definer set search_path = '' as $$
  select handle is not null
    and handle ~ '^[a-z][a-z0-9_]{2,19}$'
    and not private.handle_reserved(handle)
    and not exists (select 1 from public.profiles p where p.handle = handle_available.handle);
$$;
revoke all on function public.handle_available(text) from public, anon, authenticated;
grant execute on function public.handle_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Private per-user row: birthday + PIN
-- ---------------------------------------------------------------------------

create table public.profile_private (
  user_id text primary key default (auth.jwt() ->> 'sub') references public.profiles (id) on delete cascade,
  birthdate date not null check (birthdate >= date '1900-01-01'),
  age_confirmed_at timestamptz not null default now(),
  pin_hash text,                                         -- bcrypt via pgcrypto; never selectable by the app
  pin_set_at timestamptz,                                -- null = no PIN yet
  pin_failed_attempts integer not null default 0 check (pin_failed_attempts >= 0),
  pin_locked_until timestamptz                           -- 'infinity' = locked until the PIN is reset after a code log-in
);

-- 21+ at insert (and if the birthday is ever edited). Compared with the latest
-- calendar date anywhere (UTC+14), so nobody is refused on their 21st birthday
-- because UTC hasn't reached it yet.
create function private.profile_private_age_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.birthdate > ((now() at time zone 'Etc/GMT-14')::date - interval '21 years') then
    raise exception 'must be 21 or older' using errcode = 'check_violation', constraint = 'profile_private_21_plus';
  end if;
  return new;
end $$;
revoke all on function private.profile_private_age_check() from public, anon, authenticated;

create trigger profile_private_age_check before insert or update of birthdate on public.profile_private
for each row execute function private.profile_private_age_check();

alter table public.profile_private enable row level security;

create policy "see your own private row" on public.profile_private
  for select to authenticated using (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "add your own private row" on public.profile_private
  for insert to authenticated with check (user_id = ((select auth.jwt()) ->> 'sub'));
create policy "edit your own private row" on public.profile_private
  for update to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub')) with check (user_id = ((select auth.jwt()) ->> 'sub'));

revoke all on public.profile_private from public, anon, authenticated;
-- Column grants: the app can read everything except pin_hash, and can only write the birthday.
grant select (user_id, birthdate, age_confirmed_at, pin_set_at, pin_failed_attempts, pin_locked_until) on public.profile_private to authenticated;
grant insert (user_id, birthdate) on public.profile_private to authenticated;
grant update (birthdate) on public.profile_private to authenticated;
grant all on public.profile_private to service_role;

-- ---------------------------------------------------------------------------
-- save_my_profile: profile + birthday, all or nothing
-- ---------------------------------------------------------------------------

-- Runs as the caller, so RLS and the grants above still apply.
create function public.save_my_profile(p_handle text, p_display_name text, p_birthdate date) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  sub text := (select auth.jwt()) ->> 'sub';
  h text := lower(trim(p_handle));
  cname text;
begin
  if sub is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  -- (Reserved words are refused by the profiles trigger, below as a check_violation.)
  if h is null or h !~ '^[a-z][a-z0-9_]{2,19}$' then
    return jsonb_build_object('ok', false, 'error', 'handle_invalid');
  end if;

  begin
    insert into public.profiles (id, handle, display_name)
    values (sub, h, left(trim(p_display_name), 60))
    on conflict (id) do update set handle = excluded.handle, display_name = excluded.display_name;

    insert into public.profile_private (user_id, birthdate)
    values (sub, p_birthdate)
    on conflict (user_id) do update set birthdate = excluded.birthdate;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'error', 'handle_taken');
    when check_violation then
      get stacked diagnostics cname = constraint_name;
      return jsonb_build_object('ok', false, 'error',
        case
          when cname = 'profile_private_21_plus' then 'under_21'
          when cname like 'profiles_handle%' then 'handle_invalid'
          when cname = 'profiles_display_name_check' then 'name_invalid'
          else 'invalid'
        end);
  end;
  return jsonb_build_object('ok', true, 'handle', h);
end $$;
revoke all on function public.save_my_profile(text, text, date) from public, anon, authenticated;
grant execute on function public.save_my_profile(text, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- App-lock PIN (4 digits, bcrypt, 5 tries)
-- ---------------------------------------------------------------------------

-- Set or replace your PIN. Replacing an existing PIN (forgot it / locked out)
-- needs a fresh email/phone-code log-in: Clerk's `fva` claim says how many
-- minutes ago the first factor was verified.
create function public.set_pin(pin text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  claims jsonb := (select auth.jwt());
  sub text := claims ->> 'sub';
  has_pin boolean;
  fva integer;
begin
  if sub is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  if pin is null or pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if pin ~ '^(.)\1{3}$' or pin = any (array['1234', '4321', '0123', '3210', '1212', '2580']) then
    return jsonb_build_object('ok', false, 'error', 'weak');
  end if;

  select pp.pin_hash is not null into has_pin from public.profile_private pp where pp.user_id = sub for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_profile');
  end if;
  if has_pin then
    fva := case when jsonb_typeof(claims -> 'fva') = 'array' then (claims -> 'fva' ->> 0)::integer end;
    if fva is null or fva < 0 or fva > 10 then
      return jsonb_build_object('ok', false, 'error', 'reauth_required');
    end if;
  end if;

  update public.profile_private
     set pin_hash = extensions.crypt(pin, extensions.gen_salt('bf', 8)),
         pin_set_at = now(),
         pin_failed_attempts = 0,
         pin_locked_until = null
   where user_id = sub;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_pin(text) from public, anon, authenticated;
grant execute on function public.set_pin(text) to authenticated;

-- Check your PIN. Five wrong tries locks it until it is reset after a code log-in.
create function public.verify_pin(pin text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  sub text := (select auth.jwt()) ->> 'sub';
  max_attempts constant integer := 5;
  r record;
  tries integer;
begin
  if sub is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  select pp.pin_hash, pp.pin_failed_attempts, pp.pin_locked_until into r
    from public.profile_private pp where pp.user_id = sub for update;
  if not found or r.pin_hash is null then
    return jsonb_build_object('ok', false, 'error', 'no_pin');
  end if;
  if r.pin_locked_until is not null and r.pin_locked_until > now() then
    return jsonb_build_object('ok', false, 'locked', true, 'attempts_left', 0);
  end if;

  if pin is not null and pin ~ '^[0-9]{4}$' and extensions.crypt(pin, r.pin_hash) = r.pin_hash then
    update public.profile_private set pin_failed_attempts = 0, pin_locked_until = null where user_id = sub;
    return jsonb_build_object('ok', true, 'attempts_left', max_attempts);
  end if;

  tries := r.pin_failed_attempts + 1;
  update public.profile_private
     set pin_failed_attempts = tries,
         pin_locked_until = case when tries >= max_attempts then 'infinity'::timestamptz end
   where user_id = sub;
  return jsonb_build_object('ok', false, 'locked', tries >= max_attempts, 'attempts_left', greatest(max_attempts - tries, 0));
end $$;
revoke all on function public.verify_pin(text) from public, anon, authenticated;
grant execute on function public.verify_pin(text) to authenticated;
