/**
 * The viewer's Inbox from the `notifications` table, written by the engine's
 * `pnpm notify` (engine/src/notify.ts): new_call, result, line_moved and daily; and mention,
 * written by the database itself when someone @mentions you in a take or a reply
 * (supabase/migrations/20261010201000_mention_alerts.sql).
 * RLS: you read only your rows and may set only read_at; nobody but the service
 * role inserts. New rows arrive over Realtime while the app is open.
 *
 * A new_call alert shows when the handicapper published the pick — the moment's posted_at (the
 * stream moment, the X post, the Discord message); the earliest one for a grouped "called 6 bets".
 * If that's unknown, when ROAR found the bet (bet_ideas.created_at); else the alert's own time.
 * Other kinds keep the alert's own time: a result, a line move or The Daily ROAR happens when the
 * alert does.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Notice, NoticeKind, ThreadRef } from '../domain/types';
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
  /** Mentions: 'take:<uuid>' or 'moment:<uuid>'. */
  thread?: string | null;
}

/** Idea id → when its pick was published (moment posted_at, else when ROAR found the bet). */
export type CalledAt = ReadonlyMap<string, string>;

const COLS = 'id, kind, title, body, idea_id, handicapper_id, read_at, created_at, covers, thread';
const KINDS: readonly NoticeKind[] = ['new_call', 'line_moved', 'result', 'daily', 'mention'];
export const isNoticeKind = (k: string): k is NoticeKind => (KINDS as readonly string[]).includes(k);

/** The ideas a new_call alert is about (its covers, plus idea_id). Other kinds: none. */
export const ideaIdsOf = (r: NotificationRow): string[] =>
  r.kind === 'new_call' ? [...new Set([...(r.covers ?? []), ...(r.idea_id ? [r.idea_id] : [])])] : [];

/** When the alert's picks were published: the earliest among its ideas; else the alert's own time. */
export function noticeTime(r: NotificationRow, called: CalledAt): string {
  const times = ideaIdsOf(r).map((id) => called.get(id)).filter((t): t is string => !!t);
  if (!times.length) return r.created_at;
  return times.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
}

type CalledRow = { id: string; created_at: string; moment: { posted_at: string | null } | { posted_at: string | null }[] | null };

/** A bet's published time: its moment's posted_at, else when ROAR found it. */
export const calledAtOf = (x: CalledRow): string => {
  const m = Array.isArray(x.moment) ? x.moment[0] : x.moment;
  return m?.posted_at ?? x.created_at;
};

/** Published times for these rows' ideas, read from bet_ideas + moments (ids the viewer can't read stay out). */
export async function loadCalledAt(sb: SupabaseClient, rows: NotificationRow[]): Promise<CalledAt> {
  const ids = [...new Set(rows.flatMap(ideaIdsOf))];
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const r = await sb.from('bet_ideas').select('id, created_at, moment:moments(posted_at)').in('id', ids.slice(i, i + 100));
    for (const x of (r.data ?? []) as CalledRow[]) out.set(x.id, calledAtOf(x));
  }
  return out;
}

/** 'take:<uuid>' → { kind: 'take', id }; anything else → undefined. */
export function parseThread(t: string | null | undefined): ThreadRef | undefined {
  const m = /^(take|moment):([0-9a-f-]{36})$/.exec(t ?? '');
  return m ? { kind: m[1] as ThreadRef['kind'], id: m[2] } : undefined;
}

/** A row as the app's Notice; null for a kind this app version doesn't know (old enum values). */
export function rowToNotice(r: NotificationRow, slugOf: SlugOf, called: CalledAt = new Map()): Notice | null {
  if (!isNoticeKind(r.kind)) return null;
  const n: Notice = { id: r.id, kind: r.kind, title: r.title, body: r.body, postedAt: noticeTime(r, called) };
  if (r.idea_id) n.ideaId = r.idea_id;
  if (r.handicapper_id) n.handicapperId = slugOf(r.handicapper_id);
  const thread = r.kind === 'mention' ? parseThread(r.thread) : undefined;
  if (thread) n.thread = thread;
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
  const called = await loadCalledAt(sb, rows);
  return rows
    .map((r) => rowToNotice(r, slugOf, called))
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
      void Promise.all([slugs, loadCalledAt(sb, [row]).catch(() => new Map<string, string>())]).then(([slugOf, called]) => {
        const n = rowToNotice(row, slugOf, called);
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
