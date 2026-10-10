/**
 * Web Push in the app: whether this device can get ROAR notifications, turning them on
 * (permission asked only on that tap — never on load), the per-kind switches, and a test.
 *
 *   - public/sw.js shows each push and opens its deep link. It's registered only in
 *     production builds, and only when someone turns notifications on.
 *   - The subscription (endpoint + keys) goes to public.push_subscriptions, owner-only under
 *     RLS. The per-kind switches are profile_settings.push_* (account-wide).
 *   - The engine sends: engine/src/push.ts (`pnpm push`) after `pnpm notify` writes rows.
 *
 * iPhone and iPad only allow Web Push for a site added to the Home Screen (iOS 16.4+), so
 * Safari in a tab gets "Add ROAR to your Home Screen first" instead of a switch.
 * Two implementations behind one shape, like account settings: useLivePush (real) and
 * useDemoPush (Storybook and the demo; in memory, no browser APIs).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Result } from '../account/types';
import { installPlatform, isStandalone } from '../prototype/install';
import { supabase, supabaseConfigured } from './supabase';

export interface PushPrefs {
  /** A handicapper you follow makes a call. */
  newCall: boolean;
  /** A call you tailed is graded. */
  results: boolean;
  /** The line moves on a call you tailed. */
  lineMoves: boolean;
  /** The Daily ROAR. */
  daily: boolean;
  /** Someone @mentions you in a take or a reply. */
  mentions: boolean;
}

/** profile_settings defaults (missing row = these). */
export const DEFAULT_PUSH_PREFS: PushPrefs = { newCall: true, results: true, lineMoves: true, daily: false, mentions: true };

const COLUMN: Record<keyof PushPrefs, string> = { newCall: 'push_new_call', results: 'push_results', lineMoves: 'push_line_moves', daily: 'push_daily', mentions: 'push_mentions' };

/**
 * What this device can do:
 *   ok           can subscribe
 *   ios-install  iPhone/iPad in a browser tab: add to the Home Screen first
 *   unsupported  no Web Push here (old iOS, an in-app browser, …)
 *   unavailable  this build can't send them (dev server, or no VAPID key configured)
 */
export type PushSupport = 'ok' | 'ios-install' | 'unsupported' | 'unavailable';
export type PushPermission = 'default' | 'granted' | 'denied';

export interface PushState {
  status: 'loading' | 'ready' | 'error';
  error?: string;
  support: PushSupport;
  permission: PushPermission;
  /** This device is subscribed (and the subscription is on your account). */
  on: boolean;
  prefs: PushPrefs;
}

export interface PushApi {
  kind: 'demo' | 'real';
  state: PushState;
  /** Asks for permission (this is the only place that does), subscribes, saves the device. */
  turnOn(): Promise<Result>;
  turnOff(): Promise<Result>;
  setPref(patch: Partial<PushPrefs>): Promise<Result>;
  /** Shows a sample alert on this device. */
  sendTest(): Promise<Result>;
  /** Sign-out: stop this device getting your alerts. Never throws. */
  forgetDevice(): Promise<void>;
}

export const PUSH_MESSAGES = {
  denied: 'Notifications are blocked for ROAR on this device. Turn them on in Settings, then come back.',
  unsupported: 'This browser can’t show ROAR notifications.',
  failed: 'Couldn’t turn on notifications. Try again.',
  noServer: 'Notifications can’t be saved on this server yet.',
} as const;

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

export interface PushEnv {
  prod: boolean;
  vapidKey: string;
  serviceWorker: boolean;
  pushManager: boolean;
  notification: boolean;
  platform: 'ios' | 'android' | 'other';
  standalone: boolean;
}

/** What this device can do (see PushSupport). */
export function pushSupport(e: PushEnv): PushSupport {
  // iOS exposes Push only to Home Screen apps; in a tab it looks "unsupported", but the fix is install.
  if (e.platform === 'ios' && !e.standalone) return 'ios-install';
  if (!e.serviceWorker || !e.pushManager || !e.notification) return 'unsupported';
  if (!e.prod || !e.vapidKey) return 'unavailable';
  return 'ok';
}

export function browserEnv(): PushEnv {
  const w = typeof window === 'undefined' ? undefined : window;
  return {
    prod: import.meta.env.PROD,
    vapidKey: (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '',
    serviceWorker: !!w && 'serviceWorker' in navigator,
    pushManager: !!w && 'PushManager' in w,
    notification: !!w && 'Notification' in w,
    platform: installPlatform(),
    standalone: isStandalone(),
  };
}

/** base64url (the VAPID public key) → bytes for pushManager.subscribe. */
export function urlBase64ToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = (s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const bytesToUrlBase64 = (buf: ArrayBuffer | null) => {
  if (!buf) return '';
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Does this subscription use our key? (A key change means re-subscribing.) */
function sameKey(sub: PushSubscription, key: string): boolean {
  const k = sub.options?.applicationServerKey;
  return !k || bytesToUrlBase64(k) === key;
}

export function prefsFromRow(row: Partial<Record<string, unknown>> | null): PushPrefs {
  const p = { ...DEFAULT_PUSH_PREFS };
  if (!row) return p;
  for (const k of Object.keys(COLUMN) as (keyof PushPrefs)[]) if (typeof row[COLUMN[k]] === 'boolean') p[k] = row[COLUMN[k]] as boolean;
  return p;
}

export function prefsToRow(patch: Partial<PushPrefs>): Record<string, boolean> {
  return Object.fromEntries((Object.keys(patch) as (keyof PushPrefs)[]).filter((k) => typeof patch[k] === 'boolean').map((k) => [COLUMN[k], patch[k]!]));
}

/** The sample alert "Send me a test" shows. */
export const TEST_ALERT = {
  title: 'You’re set for ROAR alerts',
  body: 'New calls, results, line moves and mentions land here, like this.',
  hash: '#/account/notifications',
};

// ---------------------------------------------------------------------------
// Service worker + Supabase (real)
// ---------------------------------------------------------------------------

const BASE = import.meta.env.BASE_URL; // "/" or "/handicap-follower/"

async function registration(create: boolean): Promise<ServiceWorkerRegistration | null> {
  const existing = (await navigator.serviceWorker.getRegistration(BASE)) ?? null;
  if (existing || !create) return existing;
  await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE });
  return navigator.serviceWorker.ready;
}

interface PgError {
  code?: string;
  message?: string;
}
const missing = (e: PgError | null) => !!e && (e.code === 'PGRST202' || e.code === 'PGRST204' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42703');
const pgText = (e: PgError) => (missing(e) ? PUSH_MESSAGES.noServer : e.code === '23503' ? 'Finish setting up your account first.' : e.message || PUSH_MESSAGES.failed);

async function isMine(sb: SupabaseClient, endpoint: string): Promise<boolean> {
  const { data, error } = await sb.from('push_subscriptions').select('id').eq('endpoint', endpoint).maybeSingle();
  return !error && !!data;
}

/** Save the device; a browser subscription that's someone else's (unique endpoint) is replaced. */
async function saveDevice(sb: SupabaseClient, reg: ServiceWorkerRegistration, key: string): Promise<Result> {
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe().catch(() => undefined);
    sub = null;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(key) });
    const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { ok: false, error: PUSH_MESSAGES.failed };
    const { error } = await sb.from('push_subscriptions').insert({
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      user_agent: navigator.userAgent.slice(0, 300),
    });
    if (!error) return { ok: true };
    if (error.code !== '23505') return { ok: false, error: pgText(error) };
    if (await isMine(sb, json.endpoint)) return { ok: true }; // already saved
    // This browser's subscription belongs to another account: start a fresh one.
    await sub.unsubscribe().catch(() => undefined);
    sub = null;
  }
  return { ok: false, error: PUSH_MESSAGES.failed };
}

/** The SW's notificationclick posts { type: 'roar:open', hash } to an open window: route there. */
function useOpenFromNotification() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const on = (e: MessageEvent) => {
      const d = e.data as { type?: string; hash?: string } | null;
      if (d?.type === 'roar:open' && typeof d.hash === 'string' && d.hash.startsWith('#/')) window.location.hash = d.hash;
    };
    navigator.serviceWorker.addEventListener('message', on);
    return () => navigator.serviceWorker.removeEventListener('message', on);
  }, []);
}

/**
 * The real thing, for a signed-in account with a profile (`active`). Reads this device's
 * subscription and your switches on mount; everything else happens on a tap.
 */
export function useLivePush({ active, userId, env = browserEnv }: { active: boolean; userId: string | null; env?: () => PushEnv }): PushApi {
  useOpenFromNotification();
  const [state, setState] = useState<PushState>(() => ({ status: 'loading', support: pushSupport(env()), permission: 'default', on: false, prefs: DEFAULT_PUSH_PREFS }));
  // `env` is read when needed (it's a plain function; tests pass their own).
  const envRef = useRef(env);
  const prefsRef = useRef(state.prefs);
  useEffect(() => {
    envRef.current = env;
    prefsRef.current = state.prefs;
  });

  useEffect(() => {
    if (!active || !userId || !supabaseConfigured) return;
    let live = true;
    void (async () => {
      const e = envRef.current();
      const support = pushSupport(e);
      const permission: PushPermission = e.notification ? (Notification.permission as PushPermission) : 'default';
      const sb = supabase();
      const st = await sb.from('profile_settings').select('push_new_call, push_results, push_line_moves, push_daily, push_mentions').eq('user_id', userId).maybeSingle();
      let on = false;
      if (support === 'ok' && permission === 'granted') {
        const reg = await registration(false).catch(() => null);
        const sub = await reg?.pushManager.getSubscription().catch(() => null);
        on = !!sub && sameKey(sub, e.vapidKey) && (await isMine(sb, sub.endpoint));
      }
      if (!live) return;
      if (st.error && !missing(st.error)) setState({ status: 'error', error: st.error.message, support, permission, on, prefs: DEFAULT_PUSH_PREFS });
      else setState({ status: 'ready', support, permission, on, prefs: prefsFromRow(st.data as Record<string, unknown> | null) });
    })().catch((err: Error) => live && setState((s) => ({ ...s, status: 'error', error: err.message })));
    return () => {
      live = false;
    };
  }, [active, userId]);

  const turnOn = useCallback(async (): Promise<Result> => {
    const e = envRef.current();
    const support = pushSupport(e);
    if (support !== 'ok') return { ok: false, error: PUSH_MESSAGES.unsupported };
    let permission: PushPermission;
    try {
      permission = (await Notification.requestPermission()) as PushPermission;
    } catch {
      permission = Notification.permission as PushPermission;
    }
    setState((s) => ({ ...s, permission }));
    if (permission !== 'granted') return { ok: false, error: permission === 'denied' ? PUSH_MESSAGES.denied : 'Allow notifications to turn them on.' };
    try {
      const reg = await registration(true);
      if (!reg) return { ok: false, error: PUSH_MESSAGES.failed };
      const r = await saveDevice(supabase(), reg, e.vapidKey);
      if (r.ok) setState((s) => ({ ...s, on: true }));
      return r;
    } catch (err) {
      return { ok: false, error: (err as Error).message || PUSH_MESSAGES.failed };
    }
  }, []);

  const turnOff = useCallback(async (): Promise<Result> => {
    try {
      const reg = await registration(false);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const { error } = await supabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        if (error && !missing(error)) return { ok: false, error: pgText(error) };
        await sub.unsubscribe().catch(() => undefined);
      }
      setState((s) => ({ ...s, on: false }));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message || 'Couldn’t turn off notifications. Try again.' };
    }
  }, []);

  const setPref = useCallback(async (patch: Partial<PushPrefs>): Promise<Result> => {
    const before = prefsRef.current;
    setState((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
    const { error } = await supabase().from('profile_settings').upsert(prefsToRow(patch), { onConflict: 'user_id' });
    if (!error) return { ok: true };
    setState((s) => ({ ...s, prefs: before }));
    return { ok: false, error: pgText(error) };
  }, []);

  const sendTest = useCallback(async (): Promise<Result> => {
    try {
      const reg = await registration(false);
      if (!reg) return { ok: false, error: 'Turn on notifications first.' };
      await reg.showNotification(TEST_ALERT.title, {
        body: TEST_ALERT.body,
        icon: `${BASE}icons/icon-192.png`,
        badge: `${BASE}icons/favicon-32.png`,
        tag: 'roar-test',
        data: { hash: TEST_ALERT.hash },
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message || 'Couldn’t show a test alert.' };
    }
  }, []);

  const forgetDevice = useCallback(async () => {
    try {
      if (!('serviceWorker' in navigator)) return;
      const reg = await registration(false);
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) return;
      await supabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    } catch {
      /* best effort: the engine prunes dead endpoints anyway */
    }
  }, []);

  return { kind: 'real', state, turnOn, turnOff, setPref, sendTest, forgetDevice };
}

// ---------------------------------------------------------------------------
// Demo (Storybook, the demo app)
// ---------------------------------------------------------------------------

export interface DemoPushSeed {
  status?: PushState['status'];
  support?: PushSupport;
  permission?: PushPermission;
  on?: boolean;
  prefs?: Partial<PushPrefs>;
  /** What the permission prompt answers when tapped (default: allow). */
  answer?: 'granted' | 'denied';
  /** Every save fails with this. */
  failWith?: string;
}

const pause = (ms = 350) => new Promise((r) => setTimeout(r, ms));

/** In memory, no browser APIs and no network. */
export function useDemoPush(seed: DemoPushSeed = {}): PushApi {
  const [state, setState] = useState<PushState>(() => ({
    status: seed.status ?? 'ready',
    support: seed.support ?? 'ok',
    permission: seed.permission ?? (seed.on ? 'granted' : 'default'),
    on: !!seed.on,
    prefs: { ...DEFAULT_PUSH_PREFS, ...seed.prefs },
  }));
  const fail = seed.failWith;
  const answer = seed.answer ?? 'granted';
  return {
    kind: 'demo',
    state,
    turnOn: async () => {
      await pause();
      if (state.permission === 'denied') return { ok: false, error: PUSH_MESSAGES.denied };
      if (answer === 'denied') {
        setState((s) => ({ ...s, permission: 'denied' }));
        return { ok: false, error: PUSH_MESSAGES.denied };
      }
      if (fail) return { ok: false, error: fail };
      setState((s) => ({ ...s, permission: 'granted', on: true }));
      return { ok: true };
    },
    turnOff: async () => {
      await pause();
      if (fail) return { ok: false, error: fail };
      setState((s) => ({ ...s, on: false }));
      return { ok: true };
    },
    setPref: async (patch) => {
      await pause(250);
      if (fail) return { ok: false, error: fail };
      setState((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
      return { ok: true };
    },
    sendTest: async () => {
      await pause();
      return fail ? { ok: false, error: fail } : { ok: true };
    },
    forgetDevice: async () => undefined,
  };
}
