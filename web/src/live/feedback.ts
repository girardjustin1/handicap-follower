/**
 * Feedback notes (the "What do you think?" sheet) and the owner's list of them.
 *
 * Two implementations behind one FeedbackApi:
 *   * live — public.feedback (supabase/migrations/20261010000000_feedback.sql) on the
 *     app's shared client. Anyone signed in inserts their own note (user_id defaults to
 *     the Clerk user id); only admins can select (RLS: is_admin()), so a friend never
 *     reads anyone's notes back — not even their own.
 *   * demo — sample notes in memory (Storybook, the demo prototype). Sending in the demo
 *     doesn't come here at all: the sheet keeps its old share-sheet / copy behaviour.
 */
import { useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthAdapter } from '../auth/types';
import { setSupabaseToken, supabase, supabaseConfigured } from './supabase';

export const FEEDBACK_MOODS = ['😍', '🙂', '😐', '😕', '😤'] as const;
export type Mood = (typeof FEEDBACK_MOODS)[number];
export const MAX_FEEDBACK = 4000;

/** What the sheet sends. */
export interface FeedbackNote {
  mood: Mood | null;
  text: string;
  /** "Bet idea · Ravens +3.5" */
  screen: string;
  /** "#/idea/…" */
  route: string;
}

/** One note as the owner sees it. */
export interface FeedbackEntry {
  id: string;
  mood: Mood | null;
  text: string | null;
  screen: string;
  route: string;
  appVersion: string;
  createdAt: string;
  from: { id: string; name: string; handle: string } | null;
}

export type FeedbackSend = { ok: true } | { ok: false; error: string };

export interface FeedbackApi {
  kind: 'live' | 'demo';
  send(note: FeedbackNote): Promise<FeedbackSend>;
  /** Newest first. Admins only: anyone else gets a 42501 FeedbackError. */
  list(opts?: { limit?: number }): Promise<FeedbackEntry[]>;
}

export class FeedbackError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/** The build a note came from: web@<short commit> (set by vite.config.ts). */
export const APP_VERSION = `web@${(import.meta.env.VITE_APP_VERSION as string | undefined) || '0.0.0'}+${(import.meta.env.VITE_APP_COMMIT as string | undefined) || 'dev'}`;

const isMood = (m: unknown): m is Mood => (FEEDBACK_MOODS as readonly unknown[]).includes(m);

/** Trimmed text (or null), and whether there's anything to send. */
export function cleanNote(note: Pick<FeedbackNote, 'mood' | 'text'>): { mood: Mood | null; text: string | null; error: string | null } {
  const text = note.text.trim() || null;
  const mood = isMood(note.mood) ? note.mood : null;
  if (!text && !mood) return { mood, text, error: 'Write a note or pick a face first.' };
  if (text && text.length > MAX_FEEDBACK) return { mood, text, error: `That’s a long one — ${MAX_FEEDBACK.toLocaleString('en-US')} characters max.` };
  return { mood, text, error: null };
}

interface PgError {
  code?: string;
  message?: string;
}

export function sendErrorText(e: PgError): string {
  if (e.code === '23503') return 'Finish setting up your profile first.';
  if (e.code === '23514' && /too much feedback/i.test(e.message ?? '')) return 'That’s a lot of feedback at once — try again in a few minutes.';
  if (e.code === '42501' || e.code === 'PGRST301') return 'Sign in to send feedback.';
  return e.message || 'Couldn’t send it. Try again.';
}

export interface FeedbackRow {
  id: string;
  user_id: string;
  screen: string;
  route: string;
  mood: string | null;
  text: string | null;
  app_version: string;
  created_at: string;
  profiles: { handle: string; display_name: string } | null;
}

export function entryFromRow(r: FeedbackRow): FeedbackEntry {
  return {
    id: r.id,
    mood: isMood(r.mood) ? r.mood : null,
    text: r.text,
    screen: r.screen,
    route: r.route,
    appVersion: r.app_version,
    createdAt: r.created_at,
    from: r.profiles ? { id: r.user_id, name: r.profiles.display_name, handle: r.profiles.handle } : null,
  };
}

export function liveFeedbackApi(sb: SupabaseClient): FeedbackApi {
  const isAdmin = async () => {
    const { data, error } = await sb.rpc('is_admin');
    if (error) throw new FeedbackError(error.message, error.code);
    return data === true;
  };
  return {
    kind: 'live',
    async send(note) {
      const c = cleanNote(note);
      if (c.error) return { ok: false, error: c.error };
      // No .select(): the sender can't read the row back (RLS), so ask for nothing.
      const { error } = await sb.from('feedback').insert({
        screen: note.screen.slice(0, 120) || 'Unknown screen',
        route: note.route.slice(0, 300),
        mood: c.mood,
        text: c.text,
        app_version: APP_VERSION.slice(0, 80),
      });
      return error ? { ok: false, error: sendErrorText(error) } : { ok: true };
    },
    async list({ limit = 200 } = {}) {
      // RLS returns nothing (not an error) to a non-admin, so check first and say so.
      if (!(await isAdmin())) throw new FeedbackError('Only the owner can read feedback.', '42501');
      const { data, error } = await sb
        .from('feedback')
        .select('id, user_id, screen, route, mood, text, app_version, created_at, profiles(handle, display_name)')
        .order('created_at', { ascending: false })
        .limit(Math.min(Math.max(1, limit), 500));
      if (error) throw new FeedbackError(error.message, error.code);
      return ((data ?? []) as unknown as FeedbackRow[]).map(entryFromRow);
    },
  };
}

// ---- demo -----------------------------------------------------------------------------

/** The demo's clock (fixtures NOW: Oct 8, 2026, 14:10 UTC), so the sample notes read as recent. */
const DEMO_NOW = Date.parse('2026-10-08T14:10:00Z');
const ago = (min: number) => new Date(DEMO_NOW - min * 60_000).toISOString();

export const DEMO_FEEDBACK: FeedbackEntry[] = [
  { id: 'fb-1', mood: '😍', text: 'The timestamp link straight into the show is so good. Tailed Ravens from the toilet.', screen: 'Bet idea · Ravens +3.5', route: '#/idea/i-ravens', appVersion: 'web@4d45951', createdAt: ago(12), from: { id: 'u-sam', name: 'Sam Ortiz', handle: 'samo' } },
  { id: 'fb-2', mood: '😕', text: 'Wasn’t sure what “lean” means. Is that a bet or not?', screen: 'Feed', route: '#/feed', appVersion: 'web@4d45951', createdAt: ago(95), from: { id: 'u-jo', name: 'Jo Park', handle: 'jopark' } },
  { id: 'fb-3', mood: '🙂', text: null, screen: 'Board', route: '#/board', appVersion: 'web@2311821', createdAt: ago(60 * 26), from: { id: 'u-dee', name: 'Dee Wallace', handle: 'deew' } },
  { id: 'fb-4', mood: null, text: 'Would love a record on teasers before I tail one.', screen: 'Profile · Nick Kostos', route: '#/capper/kostos', appVersion: 'web@2311821', createdAt: ago(60 * 50), from: { id: 'u-sam', name: 'Sam Ortiz', handle: 'samo' } },
];

export function demoFeedbackApi(seed: { items?: FeedbackEntry[]; admin?: boolean; fail?: string; delayMs?: number } = {}): FeedbackApi {
  let items = seed.items ?? DEMO_FEEDBACK;
  const wait = () => new Promise<void>((r) => setTimeout(r, seed.delayMs ?? 120));
  return {
    kind: 'demo',
    async send(note) {
      await wait();
      const c = cleanNote(note);
      if (c.error) return { ok: false, error: c.error };
      items = [{ id: `fb-${Date.now()}`, mood: c.mood, text: c.text, screen: note.screen, route: note.route, appVersion: APP_VERSION, createdAt: new Date().toISOString(), from: { id: 'me', name: 'You', handle: 'you' } }, ...items];
      return { ok: true };
    },
    async list() {
      await wait();
      if (seed.fail) throw new FeedbackError(seed.fail);
      if (seed.admin === false) throw new FeedbackError('Only the owner can read feedback.', '42501');
      return items;
    },
  };
}

/**
 * The app's feedback API: demo notes on demo auth; public.feedback for a real Clerk
 * session; null when signed out or Supabase isn't configured.
 */
export function useFeedback(auth: AuthAdapter): FeedbackApi | null {
  setSupabaseToken(auth.getToken);
  const userId = auth.status === 'signedIn' && auth.user ? auth.user.id : null;
  const [demo] = useState(() => demoFeedbackApi());
  return useMemo(
    () => (!userId ? null : auth.kind === 'demo' ? demo : supabaseConfigured ? liveFeedbackApi(supabase()) : null),
    [auth.kind, userId, demo],
  );
}
