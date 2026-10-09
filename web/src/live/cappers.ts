/**
 * The first live data: handicappers (with real follower counts) and the
 * signed-in user's follows, from Supabase. Only switches on for a real Clerk
 * session — the demo and Storybook stay on fixtures and never touch the network.
 *
 * Supabase accepts the Clerk session token (third-party auth), so RLS sees the
 * Clerk user id as auth.jwt()->>'sub'.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Handicapper } from '../domain/types';
import type { AuthAdapter, AuthUser } from '../auth/types';
import * as fx from '../fixtures';
import { handleCandidate, handleFromEmail } from './handle';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const supabaseConfigured = !!(URL && KEY);

interface HandicapperRow {
  id: string;
  slug: string;
  name: string;
  handle: string;
  tagline: string;
  bio: string;
  hue: string;
  verified: boolean;
  followers: number;
  handicapper_sources: { kind: 'youtube' | 'x'; label: string; url: string }[] | null;
}

/** A Supabase row as the app's Handicapper. Fixture fields fill what the table doesn't have yet. */
function toHandicapper(r: HandicapperRow): Handicapper {
  const f = fx.handicappers.find((h) => h.id === r.slug);
  return {
    id: r.slug,
    kind: 'handicapper',
    name: r.name,
    handle: r.handle,
    hue: r.hue,
    // Photos and banners ship with the app (brand assets), keyed by slug.
    avatarUrl: f?.avatarUrl,
    bannerUrl: f?.bannerUrl,
    // The seed doesn't mark anyone verified yet; keep the fixture badge until it does.
    verified: r.verified || !!f?.verified,
    tagline: r.tagline || f?.tagline || '',
    bio: r.bio || f?.bio || '',
    followers: r.followers,
    following: f?.following ?? 0,
    sources: r.handicapper_sources?.length ? r.handicapper_sources.map(({ kind, label, url }) => ({ kind, label, url })) : (f?.sources ?? []),
  };
}

const fixtureOrder = (slug: string) => {
  const i = fx.handicappers.findIndex((h) => h.id === slug);
  return i < 0 ? fx.handicappers.length : i;
};

// ---- profile -------------------------------------------------------------------------

const profileOnce = new Map<string, Promise<void>>();

/** Create the user's profile the first time they sign in. Safe to call repeatedly / concurrently. */
export function ensureProfile(sb: SupabaseClient, user: AuthUser): Promise<void> {
  let p = profileOnce.get(user.id);
  if (!p) {
    p = createProfile(sb, user);
    profileOnce.set(user.id, p);
    p.catch(() => profileOnce.delete(user.id));
  }
  return p;
}

async function createProfile(sb: SupabaseClient, user: AuthUser) {
  const existing = await sb.from('profiles').select('id').eq('id', user.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return;
  const base = handleFromEmail(user.email);
  const displayName = (user.firstName?.trim() || base).slice(0, 60);
  for (let attempt = 0; attempt < 8; attempt++) {
    const { error } = await sb.from('profiles').insert({ id: user.id, handle: handleCandidate(base, attempt), display_name: displayName });
    if (!error) return;
    if (error.code !== '23505') throw error;
    if (error.message.includes('profiles_pkey')) return; // another tab got there first
    // otherwise the handle is taken: try the next candidate
  }
  throw new Error('Couldn’t find a free handle.');
}

// ---- hook ----------------------------------------------------------------------------

export interface LiveCappers {
  /** True when this session reads and writes Supabase. */
  active: boolean;
  /** Handicappers from Supabase, or null until loaded (and always null when not active). */
  handicappers: Handicapper[] | null;
  /** Slugs the user follows, or null until loaded. */
  following: string[] | null;
  toggleFollow: (slug: string) => Promise<void>;
}

export function useLiveCappers(auth: AuthAdapter, onError: (message: string) => void): LiveCappers {
  const active = supabaseConfigured && auth.kind === 'clerk' && auth.status === 'signedIn' && !!auth.user;
  const userId = active ? auth.user!.id : null;

  const tokenRef = useRef(auth.getToken);
  tokenRef.current = auth.getToken;
  const userRef = useRef(auth.user);
  userRef.current = auth.user;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const clientRef = useRef<SupabaseClient | null>(null);
  const client = useCallback(() => (clientRef.current ??= createClient(URL!, KEY!, { accessToken: () => tokenRef.current() })), []);

  const [rows, setRows] = useState<HandicapperRow[] | null>(null);
  const [following, setFollowing] = useState<string[] | null>(null);
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    setRows(null);
    setFollowing(null);
    if (!userId) return;
    let cancelled = false;
    const sb = client();
    (async () => {
      const [, cappers, follows] = await Promise.all([
        ensureProfile(sb, userRef.current!).catch((e: { message?: string }) => {
          errorRef.current(`Couldn’t set up your profile: ${e.message ?? e}`);
        }),
        sb.from('handicappers').select('id, slug, name, handle, tagline, bio, hue, verified, followers, handicapper_sources(kind, label, url)'),
        sb.from('follows').select('target_id').eq('target_kind', 'handicapper'),
      ]);
      if (cancelled) return;
      if (cappers.error || follows.error) {
        errorRef.current(`Couldn’t load handicappers: ${(cappers.error ?? follows.error)!.message}`);
        return;
      }
      const list = (cappers.data as unknown as HandicapperRow[]).sort((a, b) => fixtureOrder(a.slug) - fixtureOrder(b.slug) || a.name.localeCompare(b.name));
      const ids = new Set(follows.data.map((f) => f.target_id as string));
      setRows(list);
      setFollowing(list.filter((r) => ids.has(r.id)).map((r) => r.slug));
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, client]);

  const toggleFollow = useCallback(
    async (slug: string) => {
      const row = rows?.find((r) => r.slug === slug);
      if (!userId || !row || !following || inFlight.current.has(slug)) return;
      inFlight.current.add(slug);
      const was = following.includes(slug);
      const bump = (d: number) => setRows((rs) => rs && rs.map((r) => (r.id === row.id ? { ...r, followers: Math.max(0, r.followers + d) } : r)));
      // Optimistic: flip it now, put it back if the write fails.
      setFollowing((f) => f && (was ? f.filter((x) => x !== slug) : [...f, slug]));
      bump(was ? -1 : 1);
      const sb = client();
      try {
        await ensureProfile(sb, userRef.current!);
        const { error } = was
          ? await sb.from('follows').delete().eq('user_id', userId).eq('target_kind', 'handicapper').eq('target_id', row.id)
          : await sb.from('follows').insert({ user_id: userId, target_kind: 'handicapper', target_id: row.id });
        if (error && error.code !== '23505') throw error;
        const fresh = await sb.from('handicappers').select('followers').eq('id', row.id).single();
        if (!fresh.error) setRows((rs) => rs && rs.map((r) => (r.id === row.id ? { ...r, followers: fresh.data.followers } : r)));
      } catch (e) {
        setFollowing((f) => f && (was ? [...f, slug] : f.filter((x) => x !== slug)));
        bump(was ? 1 : -1);
        errorRef.current(`Couldn’t ${was ? 'unfollow' : 'follow'} ${row.name}: ${(e as { message?: string }).message ?? e}`);
      } finally {
        inFlight.current.delete(slug);
      }
    },
    [rows, following, userId, client],
  );

  const handicappers = useMemo(() => rows && rows.map(toHandicapper), [rows]);
  return { active, handicappers, following, toggleFollow };
}
