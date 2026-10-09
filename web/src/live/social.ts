/**
 * The social layer on real bets: tail/fade votes, takes, replies, reactions, and
 * a Realtime subscription for an idea's counts. App (prototype/liveSync.ts) sends
 * every vote, take, reply and reaction here when signed in for real; the
 * prototype's reducer only applies them optimistically until the server answers.
 *
 * Schema (init migration): takes (one per user per idea: vote + optional note),
 * replies (on a take or a moment), reactions (on a take, moment or reply), and
 * the reaction_counts view. RLS: signed-in users read public takes + their own
 * private ones, all replies and reactions; they write only their own rows
 * (author_id / user_id default to auth.jwt()->>'sub', so inserts never send it).
 * Grants: takes UPDATE is limited to (action, text, is_private) — which is why
 * votes are select-then-insert/update, not an upsert (an upsert would also SET
 * idea_id and be refused).
 *
 * Counters: bet_ideas.tails / fades / comments are kept by security-definer
 * triggers in schema `private` (take_counts, reply_counts), so private votes
 * still count and the app never counts rows itself. A vote with no note is
 * private (is_private default true); posting a note makes the take public.
 *
 * Realtime publication supabase_realtime covers moments, bet_ideas, takes,
 * replies, reactions, notifications (RLS applies to what each subscriber gets).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Person, Reply, Take, ThreadRef } from '../domain/types';

export const REACTION_EMOJI = ['🔥', '🔒', '💰', '🧠', '😬', '🫡', '👎', '🤡'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJI)[number];
export const isReactionEmoji = (e: string): e is ReactionEmoji => (REACTION_EMOJI as readonly string[]).includes(e);

export type ReactionTarget = { kind: 'take' | 'moment' | 'reply'; id: string };

export interface IdeaCounts {
  tails: number;
  fades: number;
  comments: number;
}

interface PgError {
  code?: string;
  message?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the takes trigger says once a bet's game has started (private.takes_lock_votes). */
export const VOTING_CLOSED = 'Voting closed at kickoff.';
export const isVotingClosedError = (e: PgError) => e.code === 'P0001' && e.message === 'voting_closed';

/** A failed write, as a sentence the UI can show. */
function message(e: PgError): string {
  if (isVotingClosedError(e)) return VOTING_CLOSED;
  if (e.code === '42501' || e.code === 'PGRST301') return 'Sign in to do that.';
  if (e.code === '23503') return 'Finish setting up your profile first.';
  if (e.code === '23514') return 'That’s too long (1,000 characters max).';
  return e.message ?? 'Something went wrong.';
}

const MAX_TEXT = 1000;
function cleanText(text: string): string | null {
  const t = text.trim();
  return t.length >= 1 && t.length <= MAX_TEXT ? t : null;
}

// ---- rows → domain ----------------------------------------------------------------------

interface ProfileRow {
  id: string;
  handle: string;
  display_name: string;
  hue: string;
}
export interface TakeRow {
  id: string;
  idea_id: string;
  author_id: string;
  action: 'tail' | 'fade' | null;
  text: string | null;
  is_private: boolean;
  created_at: string;
  updated_at: string;
}
export interface ReplyRow {
  id: string;
  parent_kind: 'take' | 'moment';
  take_id: string | null;
  moment_id: string | null;
  author_id: string;
  text: string;
  created_at: string;
}
export interface ReactionCountRow {
  target_kind: 'take' | 'moment' | 'reply';
  target_id: string;
  emoji: string;
  n: number;
}

export function rowToPerson(r: ProfileRow): Person {
  return { id: r.id, kind: 'user', name: r.display_name, handle: r.handle, hue: r.hue };
}

type Counts = Map<string, Record<string, number>>;
export function reactionMap(rows: ReactionCountRow[]): Counts {
  const m: Counts = new Map();
  for (const r of rows) {
    const key = `${r.target_kind}:${r.target_id}`;
    m.set(key, { ...(m.get(key) ?? {}), [r.emoji]: r.n });
  }
  return m;
}

export function rowToTake(r: TakeRow, counts: Counts = new Map()): Take {
  const t: Take = { id: r.id, ideaId: r.idea_id, authorId: r.author_id, postedAt: r.updated_at, reactions: counts.get(`take:${r.id}`) ?? {} };
  if (r.action) t.action = r.action;
  if (r.text) t.text = r.text;
  if (r.is_private) t.private = true;
  return t;
}

export function rowToReply(r: ReplyRow, counts: Counts = new Map()): Reply {
  const parent: ThreadRef = r.parent_kind === 'take' ? { kind: 'take', id: r.take_id! } : { kind: 'moment', id: r.moment_id! };
  return { id: r.id, parent, authorId: r.author_id, text: r.text, postedAt: r.created_at, reactions: counts.get(`reply:${r.id}`) ?? {} };
}

const TAKE_COLS = 'id, idea_id, author_id, action, text, is_private, created_at, updated_at';
const REPLY_COLS = 'id, parent_kind, take_id, moment_id, author_id, text, created_at';

// ---- reads ------------------------------------------------------------------------------

export interface Thread {
  takes: Take[];
  replies: Reply[];
  /** Authors of the takes and replies (profiles are visible to signed-in users). */
  people: Person[];
  /** Reactions on the moment itself, for a moment thread. */
  momentReactions?: Record<string, number>;
  error: string | null;
}

async function countsFor(sb: SupabaseClient, targets: { kind: ReactionTarget['kind']; ids: string[] }[]): Promise<{ counts: Counts; error: PgError | null }> {
  const rows: ReactionCountRow[] = [];
  for (const { kind, ids } of targets) {
    if (!ids.length) continue;
    const { data, error } = await sb.from('reaction_counts').select('target_kind, target_id, emoji, n').eq('target_kind', kind).in('target_id', ids);
    if (error) return { counts: new Map(), error };
    rows.push(...((data ?? []) as ReactionCountRow[]));
  }
  return { counts: reactionMap(rows), error: null };
}

async function peopleFor(sb: SupabaseClient, ids: string[]): Promise<Person[]> {
  if (!ids.length) return [];
  const { data } = await sb.from('profiles').select('id, handle, display_name, hue').in('id', [...new Set(ids)]);
  return ((data ?? []) as ProfileRow[]).map(rowToPerson);
}

/** Everything under a bet: takes you can see (newest first), their replies (oldest first), reactions, authors. */
export async function loadIdeaThread(sb: SupabaseClient, ideaId: string): Promise<Thread> {
  const t = await sb.from('takes').select(TAKE_COLS).eq('idea_id', ideaId).order('updated_at', { ascending: false });
  if (t.error) return { takes: [], replies: [], people: [], error: message(t.error) };
  const takeRows = (t.data ?? []) as TakeRow[];
  const takeIds = takeRows.map((r) => r.id);
  const r = takeIds.length
    ? await sb.from('replies').select(REPLY_COLS).eq('parent_kind', 'take').in('take_id', takeIds).order('created_at')
    : { data: [], error: null };
  if (r.error) return { takes: [], replies: [], people: [], error: message(r.error) };
  const replyRows = (r.data ?? []) as ReplyRow[];
  const { counts, error } = await countsFor(sb, [
    { kind: 'take', ids: takeIds },
    { kind: 'reply', ids: replyRows.map((x) => x.id) },
  ]);
  const people = await peopleFor(sb, [...takeRows.map((x) => x.author_id), ...replyRows.map((x) => x.author_id)]);
  return {
    takes: takeRows.map((x) => rowToTake(x, counts)),
    replies: replyRows.map((x) => rowToReply(x, counts)),
    people,
    error: error ? message(error) : null,
  };
}

/** Replies on a handicapper's moment, oldest first, with reactions on the moment and on each reply. */
export async function loadMomentThread(sb: SupabaseClient, momentId: string): Promise<Thread> {
  const r = await sb.from('replies').select(REPLY_COLS).eq('parent_kind', 'moment').eq('moment_id', momentId).order('created_at');
  if (r.error) return { takes: [], replies: [], people: [], error: message(r.error) };
  const replyRows = (r.data ?? []) as ReplyRow[];
  const { counts, error } = await countsFor(sb, [
    { kind: 'moment', ids: [momentId] },
    { kind: 'reply', ids: replyRows.map((x) => x.id) },
  ]);
  return {
    takes: [],
    replies: replyRows.map((x) => rowToReply(x, counts)),
    people: await peopleFor(sb, replyRows.map((x) => x.author_id)),
    momentReactions: counts.get(`moment:${momentId}`) ?? {},
    error: error ? message(error) : null,
  };
}

/** How many replies each moment's own thread has (for the feed's comment counts). Missing = 0. */
export async function loadMomentReplyCounts(sb: SupabaseClient, momentIds: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const ids = [...new Set(momentIds)];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb.from('replies').select('moment_id').eq('parent_kind', 'moment').in('moment_id', ids.slice(i, i + 100));
    if (error) throw new Error(message(error));
    for (const r of (data ?? []) as { moment_id: string }[]) out[r.moment_id] = (out[r.moment_id] ?? 0) + 1;
  }
  return out;
}

/** Which emojis the viewer already put on these targets (so a tap can toggle). Key: `${kind}:${id}`. */
export async function loadMyReactions(sb: SupabaseClient, viewerId: string, targets: ReactionTarget[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  const ids = [...new Set(targets.map((t) => t.id))];
  if (!ids.length) return out;
  const { data } = await sb.from('reactions').select('target_kind, target_id, emoji').eq('user_id', viewerId).in('target_id', ids);
  for (const r of (data ?? []) as { target_kind: string; target_id: string; emoji: string }[]) {
    const key = `${r.target_kind}:${r.target_id}`;
    out.set(key, (out.get(key) ?? new Set()).add(r.emoji));
  }
  return out;
}

/**
 * One take by id (a shared #/thread/take/<id> link), or null when it doesn't exist or
 * RLS hides it (someone else's private vote). Its bet idea is loaded separately.
 */
export async function loadTake(sb: SupabaseClient, takeId: string): Promise<{ take: Take | null; error: string | null }> {
  if (!UUID.test(takeId)) return { take: null, error: null };
  const { data, error } = await sb.from('takes').select(TAKE_COLS).eq('id', takeId).maybeSingle();
  if (error) return { take: null, error: message(error) };
  return { take: data ? rowToTake(data as TakeRow) : null, error: null };
}

export async function readCounts(sb: SupabaseClient, ideaId: string): Promise<IdeaCounts | undefined> {
  const { data } = await sb.from('bet_ideas').select('tails, fades, comments').eq('id', ideaId).maybeSingle();
  return (data as IdeaCounts | null) ?? undefined;
}

// ---- writes -----------------------------------------------------------------------------

export interface WriteResult {
  error: string | null;
  /** The idea's counters after the write (read back; the triggers own them). */
  counts?: IdeaCounts;
}

async function myTake(sb: SupabaseClient, viewerId: string, ideaId: string) {
  return sb.from('takes').select(TAKE_COLS).eq('idea_id', ideaId).eq('author_id', viewerId).maybeSingle();
}

/**
 * Tail, fade, or clear your vote. A new vote is private until you add a note.
 * Clearing keeps your note (if any) and only drops the vote.
 */
export async function castVote(sb: SupabaseClient, viewerId: string, ideaId: string, vote: 'tail' | 'fade' | null): Promise<WriteResult> {
  const cur = await myTake(sb, viewerId, ideaId);
  if (cur.error) return { error: message(cur.error) };
  const take = cur.data as TakeRow | null;
  let error: PgError | null = null;
  if (vote === null) {
    if (!take) return { error: null, counts: await readCounts(sb, ideaId) };
    ({ error } = take.text
      ? await sb.from('takes').update({ action: null }).eq('id', take.id)
      : await sb.from('takes').delete().eq('id', take.id));
  } else if (take) {
    if (take.action === vote) return { error: null, counts: await readCounts(sb, ideaId) };
    ({ error } = await sb.from('takes').update({ action: vote }).eq('id', take.id));
  } else {
    ({ error } = await sb.from('takes').insert({ idea_id: ideaId, action: vote, is_private: true }));
    if (error?.code === '23505') ({ error } = await sb.from('takes').update({ action: vote }).eq('idea_id', ideaId).eq('author_id', viewerId));
  }
  if (error) return { error: message(error) };
  return { error: null, counts: await readCounts(sb, ideaId) };
}

/** Post (or replace) your note on a bet. This makes your take public, vote included. */
export async function postTake(sb: SupabaseClient, viewerId: string, ideaId: string, text: string): Promise<WriteResult & { take?: Take }> {
  const body = cleanText(text);
  if (!body) return { error: 'Write something first (1,000 characters max).' };
  const cur = await myTake(sb, viewerId, ideaId);
  if (cur.error) return { error: message(cur.error) };
  const existing = cur.data as TakeRow | null;
  const res = existing
    ? await sb.from('takes').update({ text: body, is_private: false }).eq('id', existing.id).select(TAKE_COLS).single()
    : await sb.from('takes').insert({ idea_id: ideaId, text: body, is_private: false }).select(TAKE_COLS).single();
  if (res.error) return { error: message(res.error) };
  return { error: null, take: rowToTake(res.data as TakeRow), counts: await readCounts(sb, ideaId) };
}

/** Delete your whole take (vote and note). */
export async function deleteTake(sb: SupabaseClient, takeId: string): Promise<WriteResult> {
  const { data, error } = await sb.from('takes').delete().eq('id', takeId).select('idea_id');
  if (error) return { error: message(error) };
  const ideaId = (data?.[0] as { idea_id: string } | undefined)?.idea_id;
  return { error: null, counts: ideaId ? await readCounts(sb, ideaId) : undefined };
}

export async function postReply(sb: SupabaseClient, parent: ThreadRef, text: string): Promise<{ error: string | null; reply?: Reply }> {
  const body = cleanText(text);
  if (!body) return { error: 'Write something first (1,000 characters max).' };
  const row: Record<string, string> =
    parent.kind === 'take' ? { parent_kind: 'take', take_id: parent.id, text: body } : { parent_kind: 'moment', moment_id: parent.id, text: body };
  const { data, error } = await sb.from('replies').insert(row).select(REPLY_COLS).single();
  if (error) return { error: message(error) };
  return { error: null, reply: rowToReply(data as ReplyRow) };
}

export async function deleteReply(sb: SupabaseClient, replyId: string): Promise<{ error: string | null }> {
  const { error } = await sb.from('replies').delete().eq('id', replyId);
  return { error: error ? message(error) : null };
}

/** Add (`on`) or remove one of your reactions. Adding one you already have is fine. */
export async function setReaction(sb: SupabaseClient, viewerId: string, target: ReactionTarget, emoji: string, on: boolean): Promise<{ error: string | null }> {
  if (!isReactionEmoji(emoji)) return { error: 'That reaction isn’t available.' };
  const { error } = on
    ? await sb.from('reactions').insert({ target_kind: target.kind, target_id: target.id, emoji })
    : await sb.from('reactions').delete().eq('user_id', viewerId).eq('target_kind', target.kind).eq('target_id', target.id).eq('emoji', emoji);
  if (error && error.code !== '23505') return { error: message(error) };
  return { error: null };
}

// ---- realtime ---------------------------------------------------------------------------

export interface IdeaSubscription {
  /** New tails / fades / comments counts (from the trigger-maintained columns). */
  onCounts?: (counts: IdeaCounts) => void;
  /** A take on this idea was posted or edited (only ones RLS lets you see arrive). */
  onTake?: (take: Take) => void;
  onStatus?: (status: string) => void;
}

/**
 * Live counts for one idea. Returns an unsubscribe function. Uses the client's
 * current access token (the Clerk session) so Realtime applies the viewer's RLS.
 */
export function subscribeIdea(sb: SupabaseClient, ideaId: string, handlers: IdeaSubscription): () => void {
  let closed = false;
  const channel = sb
    .channel(`idea:${ideaId}:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bet_ideas', filter: `id=eq.${ideaId}` }, (p) => {
      const n = p.new as Partial<IdeaCounts>;
      if (typeof n.tails === 'number' && typeof n.fades === 'number' && typeof n.comments === 'number') {
        handlers.onCounts?.({ tails: n.tails, fades: n.fades, comments: n.comments });
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'takes', filter: `idea_id=eq.${ideaId}` }, (p) => handlers.onTake?.(rowToTake(p.new as TakeRow)))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'takes', filter: `idea_id=eq.${ideaId}` }, (p) => handlers.onTake?.(rowToTake(p.new as TakeRow)));
  // Refresh Realtime's token from the accessToken callback, then join.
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
