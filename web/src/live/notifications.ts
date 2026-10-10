/**
 * The viewer's Inbox from the `notifications` table, written by the engine's
 * `pnpm notify` (engine/src/notify.ts): new_call, result, line_moved and daily.
 * RLS: you read only your rows and may set only read_at; nobody but the service
 * role inserts. New rows arrive over Realtime while the app is open.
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
}

const COLS = 'id, kind, title, body, idea_id, handicapper_id, read_at, created_at';
const KINDS: readonly NoticeKind[] = ['new_call', 'line_moved', 'result', 'daily'];
export const isNoticeKind = (k: string): k is NoticeKind => (KINDS as readonly string[]).includes(k);

/** A row as the app's Notice; null for a kind this app version doesn't know (old enum values). */
export function rowToNotice(r: NotificationRow, slugOf: SlugOf): Notice | null {
  if (!isNoticeKind(r.kind)) return null;
  const n: Notice = { id: r.id, kind: r.kind, title: r.title, body: r.body, postedAt: r.created_at };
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

/** Newest first, at most `limit`. */
export async function loadNotifications(sb: SupabaseClient, limit = 100): Promise<Notice[]> {
  const [n, slugOf] = await Promise.all([
    sb.from('notifications').select(COLS).order('created_at', { ascending: false }).limit(limit),
    slugMap(sb),
  ]);
  if (n.error) throw new Error(`Couldn’t load your inbox: ${n.error.message}`);
  return ((n.data ?? []) as NotificationRow[]).map((r) => rowToNotice(r, slugOf)).filter((x): x is Notice => !!x);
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
      void slugs.then((slugOf) => {
        const n = rowToNotice(p.new as NotificationRow, slugOf);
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
