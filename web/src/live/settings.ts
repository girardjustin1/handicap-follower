/**
 * Supabase reads and writes for Account & settings. Only account/real.tsx uses
 * this (Storybook and the demo never touch the network).
 *
 * Tables / RPCs:
 *   profiles (handle, display_name)             — init migration
 *   profile_private (age_confirmed_at, pin_*)   — handles_birthdays migration (the birthday itself is never selected)
 *   handle_available / set_pin / verify_pin     — handles_birthdays migration
 *   profile_settings, favorites                 — account_settings migration
 *
 * RLS sees the Clerk user id as auth.jwt()->>'sub' (Supabase third-party auth).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MESSAGES, type PinStatus, type PrivacySettings } from '../account/types';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const settingsConfigured = !!(URL && KEY);

let tokenGetter: () => Promise<string | null> = async () => null;
let client: SupabaseClient | null = null;

/** One client; requests carry whatever token the current session's getter returns. */
export function settingsDb(getToken: () => Promise<string | null>): SupabaseClient {
  tokenGetter = getToken;
  if (!settingsConfigured) throw new Error('Supabase is not configured');
  return (client ??= createClient(URL!, KEY!, { accessToken: () => tokenGetter() }));
}

interface PgError {
  code?: string;
  message?: string;
}

/** The table / function isn't on this database (migration not applied). */
const missing = (e: PgError | null) => !!e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883');

export interface AccountRows {
  handle: string | null;
  displayName: string | null;
  ageVerified: boolean | null;
  pin: PinStatus;
  lock: boolean;
  privacy: PrivacySettings;
  /** Handicapper slugs, newest first. */
  favorites: string[];
}

const DEFAULT_SETTINGS = { app_lock: true, show_votes: false, findable_by_handle: true };

export async function loadAccountRows(sb: SupabaseClient, userId: string): Promise<AccountRows> {
  const [p, pp, st, fav] = await Promise.all([
    sb.from('profiles').select('handle, display_name').eq('id', userId).maybeSingle(),
    sb.from('profile_private').select('age_confirmed_at, pin_set_at, pin_locked_until').eq('user_id', userId).maybeSingle(),
    sb.from('profile_settings').select('app_lock, show_votes, findable_by_handle').eq('user_id', userId).maybeSingle(),
    sb.from('favorites').select('created_at, handicappers(slug)').eq('user_id', userId).order('created_at', { ascending: false }),
  ]);
  if (p.error) throw new Error(p.error.message);
  if (st.error && !missing(st.error)) throw new Error(st.error.message);
  if (fav.error && !missing(fav.error)) throw new Error(fav.error.message);

  let pin: PinStatus = 'unavailable';
  let ageVerified: boolean | null = null;
  if (!pp.error) {
    const row = pp.data as { age_confirmed_at: string | null; pin_set_at: string | null; pin_locked_until: string | null } | null;
    ageVerified = row?.age_confirmed_at ? true : null;
    if (!row?.pin_set_at) pin = 'none';
    else if (row.pin_locked_until && (row.pin_locked_until === 'infinity' || new Date(row.pin_locked_until).getTime() > Date.now())) pin = 'locked';
    else pin = 'set';
  }
  const s = (st.data as typeof DEFAULT_SETTINGS | null) ?? DEFAULT_SETTINGS;
  const favorites = ((fav.data ?? []) as unknown as { handicappers: { slug: string } | null }[])
    .map((r) => r.handicappers?.slug)
    .filter((x): x is string => !!x);
  return {
    handle: (p.data?.handle as string | undefined) ?? null,
    displayName: (p.data?.display_name as string | undefined) ?? null,
    ageVerified,
    pin,
    lock: s.app_lock,
    privacy: { showVotes: s.show_votes, findableByHandle: s.findable_by_handle },
    favorites,
  };
}

export async function saveDisplayName(sb: SupabaseClient, userId: string, name: string) {
  const { error } = await sb.from('profiles').update({ display_name: name.slice(0, 60) }).eq('id', userId);
  return error ? error.message : null;
}

/** true = free to take. Your own current handle comes back false (taken — by you). */
export async function handleAvailable(sb: SupabaseClient, handle: string): Promise<boolean | null> {
  const { data, error } = await sb.rpc('handle_available', { handle });
  return error ? null : !!data;
}

export async function saveHandle(sb: SupabaseClient, userId: string, handle: string): Promise<string | null> {
  const { data, error } = await sb.from('profiles').update({ handle }).eq('id', userId).select('handle');
  if (error) {
    if (error.code === '23505') return MESSAGES.handleTaken;
    if (error.code === '23514') return /reserved/.test(error.message) ? MESSAGES.handleReserved : MESSAGES.handleInvalid;
    return error.message;
  }
  return data?.length ? null : MESSAGES.noProfile;
}

/** Upsert only the changed columns; a missing row means "all defaults". */
export async function saveSettings(sb: SupabaseClient, patch: Partial<{ app_lock: boolean; show_votes: boolean; findable_by_handle: boolean }>) {
  const { error } = await sb.from('profile_settings').upsert(patch, { onConflict: 'user_id' });
  if (!error) return null;
  if (error.code === '23503') return MESSAGES.noProfile;
  return missing(error) ? 'Settings can’t be saved on this server yet.' : error.message;
}

export async function insertFavorite(sb: SupabaseClient, slug: string): Promise<string | null> {
  const h = await sb.from('handicappers').select('id').eq('slug', slug).maybeSingle();
  if (h.error) return h.error.message;
  if (!h.data) return 'That handicapper isn’t on the app any more.';
  const { error } = await sb.from('favorites').insert({ handicapper_id: h.data.id });
  if (!error || error.code === '23505') return null; // already a favorite: fine
  if (error.code === '23503') return MESSAGES.noProfile;
  return error.message;
}

export async function deleteFavorite(sb: SupabaseClient, userId: string, slug: string): Promise<string | null> {
  const h = await sb.from('handicappers').select('id').eq('slug', slug).maybeSingle();
  if (h.error) return h.error.message;
  if (!h.data) return null;
  const { error } = await sb.from('favorites').delete().eq('user_id', userId).eq('handicapper_id', h.data.id);
  return error ? error.message : null;
}

export type PinAnswer =
  | { ok: true }
  | { ok: false; error: string; attemptsLeft?: number; locked?: boolean; unavailable?: boolean; reverify?: boolean; noPin?: boolean };

export async function rpcVerifyPin(sb: SupabaseClient, pin: string): Promise<PinAnswer> {
  const { data, error } = await sb.rpc('verify_pin', { pin });
  if (error) return missing(error) ? { ok: false, error: MESSAGES.pinUnavailable, unavailable: true } : { ok: false, error: MESSAGES.offline };
  const r = data as { ok: boolean; locked?: boolean; attempts_left?: number; error?: string };
  if (r.ok) return { ok: true };
  if (r.error === 'no_pin') return { ok: false, error: 'You don’t have a PIN yet.', noPin: true };
  if (r.locked) return { ok: false, error: MESSAGES.pinLocked, locked: true, attemptsLeft: 0 };
  return { ok: false, error: MESSAGES.pinWrong, attemptsLeft: r.attempts_left };
}

export async function rpcSetPin(sb: SupabaseClient, pin: string): Promise<PinAnswer> {
  const { data, error } = await sb.rpc('set_pin', { pin });
  if (error) return missing(error) ? { ok: false, error: MESSAGES.pinUnavailable, unavailable: true } : { ok: false, error: MESSAGES.offline };
  const r = data as { ok: boolean; error?: string };
  if (r.ok) return { ok: true };
  if (r.error === 'weak') return { ok: false, error: MESSAGES.pinWeak };
  if (r.error === 'invalid') return { ok: false, error: 'Use 4 digits.' };
  if (r.error === 'no_profile') return { ok: false, error: MESSAGES.noProfile };
  if (r.error === 'reauth_required') return { ok: false, error: 'Confirm it’s you with a code first.', reverify: true };
  return { ok: false, error: 'Couldn’t save your PIN. Try again.' };
}
