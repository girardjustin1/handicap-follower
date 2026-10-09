/**
 * Saved (♥) bets, show moments and games, on the account (public.saves —
 * supabase/migrations/20261010001000_saves.sql). Handicappers aren't here: a hearted
 * handicapper is a Favorite (account settings).
 *
 * For a real signed-in friend, App keeps the prototype store's `saved` list as what's
 * on screen and sends every heart here (optimistic: the heart flips at once; a failed
 * write flips it back with a toast). Before saves had a table they lived in this
 * device's localStorage (`hf-saved:<userId>`); the first time an account loads, those
 * are copied up once (keeping when each was saved) and the local copy is dropped.
 *
 * Demo and Storybook never come here: they keep the store's in-memory / per-device saves.
 * Not in Realtime (Realtime can't apply RLS to deletes): the list re-reads when the app
 * comes back to the foreground, so a heart on another device shows up then.
 */
import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Action, SavedItem, State } from '../prototype/store';
import { readSaved, savedKey } from '../prototype/store';
import { supabase } from './supabase';

export type SavedKind = SavedItem['kind'];
/** The table says 'bet' where the app says 'idea'. */
type DbKind = 'bet' | 'moment' | 'game';
const toDb = (k: SavedKind): DbKind => (k === 'idea' ? 'bet' : k);
const fromDb = (k: string): SavedKind | null => (k === 'bet' ? 'idea' : k === 'moment' || k === 'game' ? k : null);

export interface SaveRow {
  kind: string;
  target_id: string;
  created_at: string;
}

export const rowToSaved = (r: SaveRow): SavedItem | null => {
  const kind = fromDb(r.kind);
  return kind ? { kind, id: r.target_id, savedAt: r.created_at } : null;
};

interface PgError {
  code?: string;
  message?: string;
}
const text = (e: PgError) => (e.code === '23503' ? 'Finish setting up your profile first.' : e.code === '42501' ? 'Sign in to save things.' : e.message || 'Something went wrong.');

/** Everything you saved, newest first. */
export async function loadSaves(sb: SupabaseClient): Promise<SavedItem[]> {
  const { data, error } = await sb.from('saves').select('kind, target_id, created_at').order('created_at', { ascending: false });
  if (error) throw new Error(text(error));
  return ((data ?? []) as SaveRow[]).map(rowToSaved).filter((x): x is SavedItem => !!x);
}

/** Save one thing. Saving something already saved is fine. */
export async function addSave(sb: SupabaseClient, kind: SavedKind, id: string, savedAt?: string): Promise<{ error: string | null }> {
  const row = { kind: toDb(kind), target_id: id, ...(savedAt ? { created_at: savedAt } : {}) };
  const { error } = await sb.from('saves').insert(row);
  return { error: error && error.code !== '23505' ? text(error) : null };
}

/** Unsave (RLS only lets you delete your own). */
export async function removeSave(sb: SupabaseClient, kind: SavedKind, id: string): Promise<{ error: string | null }> {
  const { error } = await sb.from('saves').delete().eq('kind', toDb(kind)).eq('target_id', id);
  return { error: error ? text(error) : null };
}

/**
 * Copy saves made on this device up to the account, keeping when each was saved.
 * Already-saved ones are skipped (on conflict do nothing). A save time in the future
 * (clock skew) becomes "now" so the table's check accepts it.
 */
export async function importSaves(sb: SupabaseClient, items: SavedItem[]): Promise<{ error: string | null }> {
  if (!items.length) return { error: null };
  const now = Date.now();
  const rows = items
    .filter((x) => x.id && x.id.length <= 120)
    .map((x) => {
      const t = Date.parse(x.savedAt);
      return { kind: toDb(x.kind), target_id: x.id, created_at: new Date(Number.isFinite(t) && t <= now ? t : now).toISOString() };
    });
  const { error } = await sb.from('saves').upsert(rows, { onConflict: 'user_id,kind,target_id', ignoreDuplicates: true });
  return { error: error ? text(error) : null };
}

export interface AccountSaves {
  /** True when this session's saves live on the account. */
  active: boolean;
  /** Loaded from the account at least once (the store shows the account's list). */
  ready: boolean;
  /** How many device saves were copied up this session (for a one-time note). */
  imported: number;
  toggle(kind: SavedKind, id: string): void;
  restore(item: SavedItem): void;
}

/**
 * Saves on the account for a real signed-in friend (`active`), into the store's
 * `saved` list. Off: does nothing, and App keeps using usePersistedSaves.
 */
export function useAccountSaves({ active, userId, state: s, dispatch, say, client = supabase }: {
  active: boolean;
  userId: string | null;
  state: State;
  dispatch: Dispatch<Action>;
  say: (title: string, msg: string) => void;
  /** For tests. */
  client?: () => SupabaseClient;
}): AccountSaves {
  const on = active && !!userId;
  const owner = on ? `account:${userId}` : null;
  const [imported, setImported] = useState(0);
  const latest = useRef(s);
  useEffect(() => {
    latest.current = s;
  });

  const refresh = useCallback(async () => {
    if (!owner) return;
    try {
      const items = await loadSaves(client());
      dispatch({ type: 'loadSaved', for: owner, items });
    } catch (e) {
      say('Couldn’t load Saved', (e as Error).message);
    }
  }, [owner, client, dispatch, say]);

  // First load for this account: copy this device's old saves up (once), then read the account.
  useEffect(() => {
    if (!owner || !userId) return;
    let live = true;
    void (async () => {
      const local = readSaved(userId);
      if (local.length) {
        const r = await importSaves(client(), local);
        if (!live) return;
        if (r.error) say('Couldn’t move your saves to your account', r.error);
        else {
          try {
            window.localStorage.removeItem(savedKey(userId));
          } catch {
            /* private mode */
          }
          setImported(local.length);
        }
      }
      if (live) await refresh();
    })();
    return () => {
      live = false;
    };
  }, [owner, userId, client, refresh, say]);

  // Back in the foreground: re-read (a heart on another device shows up).
  useEffect(() => {
    if (!owner) return;
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [owner, refresh]);

  const toggle = useCallback(
    (kind: SavedKind, id: string) => {
      const at = new Date().toISOString();
      const was = latest.current.saved.items.some((x) => x.kind === kind && x.id === id);
      dispatch({ type: 'toggleSave', kind, id, at });
      if (!owner) return;
      void (async () => {
        const r = was ? await removeSave(client(), kind, id) : await addSave(client(), kind, id);
        if (r.error) {
          say('Couldn’t update Saved', r.error);
          // Put it back the way it was.
          if (was) dispatch({ type: 'restoreSave', item: { kind, id, savedAt: at } });
          else dispatch({ type: 'toggleSave', kind, id, at });
        }
      })();
    },
    [owner, client, dispatch, say],
  );

  const restore = useCallback(
    (item: SavedItem) => {
      dispatch({ type: 'restoreSave', item });
      if (!owner) return;
      void (async () => {
        const r = await addSave(client(), item.kind, item.id, Date.parse(item.savedAt) <= Date.now() ? item.savedAt : undefined);
        if (r.error) {
          say('Couldn’t update Saved', r.error);
          dispatch({ type: 'toggleSave', kind: item.kind, id: item.id, at: item.savedAt });
        }
      })();
    },
    [owner, client, dispatch, say],
  );

  return { active: on, ready: !!owner && s.saved.for === owner, imported, toggle, restore };
}
