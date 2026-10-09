/**
 * The viewer's Inbox from the `notifications` table (RLS: your rows only; you may
 * set read_at). Nothing writes notifications yet, so a real Inbox is usually
 * empty — the screen says so honestly instead of showing sample alerts.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Notice } from '../domain/types';
import type { SlugOf } from './bets';

export interface NotificationRow {
  id: string;
  kind: Notice['kind'];
  title: string;
  body: string;
  idea_id: string | null;
  handicapper_id: string | null;
  read_at: string | null;
  created_at: string;
}

export function rowToNotice(r: NotificationRow, slugOf: SlugOf): Notice {
  const n: Notice = { id: r.id, kind: r.kind, title: r.title, body: r.body, postedAt: r.created_at };
  if (r.idea_id) n.ideaId = r.idea_id;
  if (r.handicapper_id) n.handicapperId = slugOf(r.handicapper_id);
  if (r.read_at) n.read = true;
  return n;
}

/** Newest first, at most `limit`. */
export async function loadNotifications(sb: SupabaseClient, limit = 100): Promise<Notice[]> {
  const [n, h] = await Promise.all([
    sb.from('notifications').select('id, kind, title, body, idea_id, handicapper_id, read_at, created_at').order('created_at', { ascending: false }).limit(limit),
    sb.from('handicappers').select('id, slug'),
  ]);
  if (n.error) throw new Error(`Couldn’t load your inbox: ${n.error.message}`);
  const slugs = new Map(((h.data ?? []) as { id: string; slug: string }[]).map((r) => [r.id, r.slug]));
  return ((n.data ?? []) as NotificationRow[]).map((r) => rowToNotice(r, (id) => slugs.get(id) ?? id));
}

export async function markNoticeRead(sb: SupabaseClient, id: string): Promise<{ error: string | null }> {
  const { error } = await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null);
  return { error: error ? error.message : null };
}
