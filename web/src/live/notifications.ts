/**
 * The viewer's Inbox from the `notifications` table, written by the engine's
 * `pnpm notify` (engine/src/notify.ts): new_call, result, line_moved and daily.
 * RLS: you read only your rows and may set only read_at; nobody but the service
 * role inserts. New rows arrive over Realtime while the app is open.
 *
 * A new_call alert shows when ROAR found the bet (its bet_ideas.created_at; the earliest one for a
 * grouped "called 6 bets"), not when the alert was written. Other kinds keep the alert's own time:
 * a result, a line move or The Daily ROAR happens when the alert does.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Notice, NoticeKind } from '../domain/types';
import type { SlugOf } from './bets';

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  idea_id: string | null;
  handicapper_id: string | null;
  read_at: string | null;
  created_at: string;
  /** Every target the alert speaks for; idea ids for new_call. */
  covers?: string[] | null;
}

/** Idea id → when ROAR found that bet (bet_ideas.created_at). */
export type FoundAt = ReadonlyMap<string, string>;

const COLS = 'id, kind, title, body, idea_id, handicapper_id, read_at, created_at, covers';
const KINDS: readonly NoticeKind[] = ['new_call', 'line_moved', 'result', 'daily'];
export const isNoticeKind = (k: string): k is NoticeKind => (KINDS as readonly string[]).includes(k);

/** The ideas a new_call alert is about (its covers, plus idea_id). Other kinds: none. */
export const ideaIdsOf = (r: NotificationRow): string[] =>
  r.kind === 'new_call' ? [...new Set([...(r.covers ?? []), ...(r.idea_id ? [r.idea_id] : [])])] : [];

/** When the alert's bets were found: the earliest found time among its ideas; else the alert's own time. */
export function noticeTime(r: NotificationRow, found: FoundAt): string {
  const times = ideaIdsOf(r).map((id) => found.get(id)).filter((t): t is string => !!t);
  if (!times.length) return r.created_at;
  return times.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
}

/** Found times for these rows' ideas, read from bet_ideas (ids the viewer can't read just stay out). */
export async function loadFoundAt(sb: SupabaseClient, rows: NotificationRow[]): Promise<FoundAt> {
  const ids = [...new Set(rows.flatMap(ideaIdsOf))];
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const r = await sb.from('bet_ideas').select('id, created_at').in('id', ids.slice(i, i + 100));
    for (const x of (r.data ?? []) as { id: string; created_at: string }[]) out.set(x.id, x.created_at);
  }
  return out;
}

/** A row as the app's Notice; null for a kind this app version doesn't know (old enum values). */
export function rowToNotice(r: NotificationRow, slugOf: SlugOf, found: FoundAt = new Map()): Notice | null {
  if (!isNoticeKind(r.kind)) return null;
  const n: Notice = { id: r.id, kind: r.kind, title: r.title, body: r.body, postedAt: noticeTime(r, found) };
  if (r.idea_id) n.ideaId = r.idea_id;
  if (r.handicapper_id) n.handicapperId = slugOf(r.handicapper_id);
  if (r.read_at) n.read = true;
  return n;
}

async function slugMap(sb: SupabaseClient): Promise<SlugOf> {
  const h = await sb.from('handicappers').select('id, slug');
  const slugs = new Map(((h.data ?? []) as { id: string; slug: string }[]).map((r) => [r.id, r.slug]));
  return (id) => slugs.get(id) ?? id;
}

/** The newest `limit` alerts, newest first by the time each one shows. */
export async function loadNotifications(sb: SupabaseClient, limit = 100): Promise<Notice[]> {
  const [n, slugOf] = await Promise.all([
    sb.from('notifications').select(COLS).order('created_at', { ascending: false }).limit(limit),
    slugMap(sb),
  ]);
  if (n.error) throw new Error(`Couldn’t load your inbox: ${n.error.message}`);
  const rows = (n.data ?? []) as NotificationRow[];
  const found = await loadFoundAt(sb, rows);
  return rows
    .map((r) => rowToNotice(r, slugOf, found))
    .filter((x): x is Notice => !!x)
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}

export async function markNoticeRead(sb: SupabaseClient, id: string): Promise<{ error: string | null }> {
  const { error } = await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null);
  return { error: error ? error.message : null };
}

/** Every unread row of yours (RLS keeps it to yours either way). */
export async function markAllNoticesRead(sb: SupabaseClient, userId: string): Promise<{ error: string | null }> {
  const { error } = await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
  return { error: error ? error.message : null };
}

/**
 * New alerts for `userId` as they're written. Calls `onNotice` with each new row
 * (handicapper ids mapped to slugs). Returns an unsubscribe.
 */
/**
 * New or newly confirmed bet ideas (engine loads, the owner's review queue). Calls `onChange`
 * once per burst so the feed can reload. Returns an unsubscribe.
 */
export function subscribeNewBets(sb: SupabaseClient, onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = (p: { new?: { review_status?: string } }) => {
    if (p.new?.review_status !== 'confirmed') return;
    clearTimeout(timer);
    timer = setTimeout(onChange, 1500);
  };
  const channel = sb
    .channel(`bets:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bet_ideas' }, fire)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bet_ideas' }, fire)
    .subscribe();
  return () => {
    clearTimeout(timer);
    void sb.removeChannel(channel);
  };
}

export function subscribeNotifications(
  sb: SupabaseClient,
  userId: string,
  handlers: { onNotice: (n: Notice) => void; onStatus?: (status: string) => void },
): () => void {
  let closed = false;
  let slugs: Promise<SlugOf> | null = null;
  const channel = sb
    .channel(`notifications:${userId}:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (p) => {
      slugs ??= slugMap(sb);
      const row = p.new as NotificationRow;
      void Promise.all([slugs, loadFoundAt(sb, [row]).catch(() => new Map<string, string>())]).then(([slugOf, found]) => {
        const n = rowToNotice(row, slugOf, found);
        if (n && !closed) handlers.onNotice(n);
      });
    });
  // Refresh Realtime's token from the accessToken callback (the Clerk session), then join.
  void sb.realtime
    .setAuth()
    .catch(() => undefined)
    .then(() => {
      if (!closed) channel.subscribe((status) => handlers.onStatus?.(status));
    });
  return () => {
    closed = true;
    void sb.removeChannel(channel);
  };
}
