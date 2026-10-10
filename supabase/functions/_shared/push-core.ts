/**
 * Web Push: which Inbox rows go to which devices, the payload, and the send loop — shared by
 * the Mac's `pnpm push` (engine/src/push.ts re-exports it and sends with the web-push package)
 * and the `x-checks` Edge Function (web-push's request builder + fetch). Pure TypeScript, no
 * Node or Deno APIs: the PostgREST client and the sender are passed in. Idempotent: every row
 * is claimed (pushed_at) before it's sent, so two senders at once send nothing twice. The
 * rules are in engine/src/push.ts's header. Logs counts and titles only — never keys or endpoints.
 */
import { selectAll, type Db } from './db.ts';

export type Kind = 'new_call' | 'line_moved' | 'result' | 'daily' | 'mention';

export interface Row {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  idea_id: string | null;
  handicapper_id: string | null;
  /** Mentions: the conversation, 'take:<uuid>' or 'moment:<uuid>'. Null for other kinds. */
  thread: string | null;
  created_at: string;
}

export interface Sub {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
  failures: number;
}

export interface Prefs {
  user_id: string;
  push_new_call: boolean;
  push_results: boolean;
  push_line_moves: boolean;
  push_daily: boolean;
  push_mentions: boolean;
}

export interface Payload {
  title: string;
  body: string;
  /** The app's hash route to open on tap. */
  hash: string;
  /** Collapses alerts about the same thing (a newer line move replaces the older one). */
  tag: string;
  kind: string;
  id: string;
  at: string;
}

// ---------------------------------------------------------------------------
// Pure
// ---------------------------------------------------------------------------

/** profile_settings defaults (a missing row means these). */
export const DEFAULT_PREFS: Omit<Prefs, 'user_id'> = { push_new_call: true, push_results: true, push_line_moves: true, push_daily: false, push_mentions: true };

const PREF_OF: Record<Kind, keyof Omit<Prefs, 'user_id'>> = {
  new_call: 'push_new_call', result: 'push_results', line_moved: 'push_line_moves', daily: 'push_daily', mention: 'push_mentions',
};

export const isKind = (k: string): k is Kind => k in PREF_OF;

/** Is this kind switched on for this person? Unknown kinds never push. */
export function wants(kind: string, prefs: Omit<Prefs, 'user_id'> | undefined): boolean {
  if (!isKind(kind)) return false;
  return (prefs ?? DEFAULT_PREFS)[PREF_OF[kind]];
}

/** How long the push service should keep trying (seconds): a call is stale by kickoff, a result isn't. */
export const TTL: Record<Kind, number> = { new_call: 6 * 3600, line_moved: 2 * 3600, result: 24 * 3600, daily: 12 * 3600, mention: 12 * 3600 };
export const URGENCY: Record<Kind, 'high' | 'normal'> = { new_call: 'high', line_moved: 'high', result: 'normal', daily: 'normal', mention: 'high' };

/** Lock-screen titles drop the Inbox's closing period: "Kostos called Ravens +3.5". */
export const pushTitle = (t: string) => t.trim().replace(/(?<!\.)\.$/, '');

/** 'take:<uuid>' → the app's thread route, '#/thread/take/<uuid>' (web/src/prototype/router.ts). */
export function threadHash(thread: string | null | undefined): string | null {
  const m = /^(take|moment):([0-9a-f-]{36})$/.exec(thread ?? '');
  return m ? `#/thread/${m[1]}/${m[2]}` : null;
}

/** Where a tap goes — the same places the Inbox opens. A mention opens its conversation. */
export function deepLink(r: Pick<Row, 'kind' | 'idea_id' | 'handicapper_id'> & { thread?: string | null }, slugOf: (id: string) => string | undefined): string {
  const thread = r.kind === 'mention' ? threadHash(r.thread) : null;
  if (thread) return thread;
  if (r.idea_id) return `#/idea/${r.idea_id}`;
  const slug = r.handicapper_id ? slugOf(r.handicapper_id) : undefined;
  if (slug) return `#/capper/${slug}`;
  if (r.kind === 'result') return '#/bets';
  return '#/inbox';
}

export function tagFor(r: Pick<Row, 'id' | 'kind' | 'idea_id'>): string {
  if (r.kind === 'daily') return 'daily';
  // Every mention is its own alert: two people tagging you on the same bet are two pushes.
  if (r.kind === 'mention') return `mention:${r.id}`;
  if (r.idea_id) return `${r.kind === 'line_moved' ? 'line' : r.kind === 'result' ? 'result' : 'call'}:${r.idea_id}`;
  return `${r.kind}:${r.id}`;
}

export function payloadFor(r: Row, slugOf: (id: string) => string | undefined): Payload {
  return { title: pushTitle(r.title), body: r.body, hash: deepLink(r, slugOf), tag: tagFor(r), kind: r.kind, id: r.id, at: r.created_at };
}

export interface Planned {
  row: Row;
  /** Devices to send to (empty: nothing to send, mark done). */
  subs: Sub[];
  skip: null | 'kind off' | 'no device' | 'unknown kind';
}

/**
 * For each row: the person's devices that were subscribed when the row was written, if they
 * want that kind. (A device turned on later doesn't get older alerts.)
 */
export function plan(rows: Row[], subs: Sub[], prefs: Prefs[]): Planned[] {
  const subsOf = new Map<string, Sub[]>();
  for (const s of subs) subsOf.set(s.user_id, [...(subsOf.get(s.user_id) ?? []), s]);
  const prefsOf = new Map(prefs.map((p) => [p.user_id, p]));
  return rows.map((row) => {
    if (!isKind(row.kind)) return { row, subs: [], skip: 'unknown kind' as const };
    if (!wants(row.kind, prefsOf.get(row.user_id))) return { row, subs: [], skip: 'kind off' as const };
    const t = Date.parse(row.created_at);
    const devices = (subsOf.get(row.user_id) ?? []).filter((s) => Date.parse(s.created_at) <= t);
    return { row, subs: devices, skip: devices.length ? null : ('no device' as const) };
  });
}

/**
 * What a push service status means for the subscription. 410 Gone: the browser dropped it.
 * 404: usually the same, but FCM can answer 404 for a minutes-old registration that hasn't
 * propagated yet — so a 404 only removes a device after it has been around a while, or failed before.
 */
export function outcome(status: number | undefined, sub?: Pick<Sub, 'created_at' | 'failures'>, now = Date.now()): 'ok' | 'gone' | 'retry' {
  if (status != null && status >= 200 && status < 300) return 'ok';
  if (status === 410) return 'gone';
  if (status === 404) return !sub || sub.failures > 0 || now - Date.parse(sub.created_at) > FRESH_MS ? 'gone' : 'retry';
  return 'retry';
}

/** A subscription younger than this gets one more chance after a 404. */
export const FRESH_MS = 15 * 60_000;

export const MAX_FAILURES = 10;

export const TEST_PAYLOAD = (id: string): Payload => ({
  title: 'You’re set for ROAR alerts',
  body: 'New calls, results, line moves and mentions land here, like this.',
  hash: '#/account/notifications',
  tag: 'roar-test',
  kind: 'test',
  id,
  at: new Date().toISOString(),
});


// ---------------------------------------------------------------------------
// I/O (the PostgREST client and the sender are passed in)
// ---------------------------------------------------------------------------

/** Send one encrypted payload to one device: the push service's HTTP status (none if the request failed) and a short why. */
export type Send = (sub: Sub, body: string, opts: { TTL: number; urgency: 'high' | 'normal' }) => Promise<{ status?: number; why?: string }>;

const inList = (ids: string[]) => `(${ids.map((i) => `"${i}"`).join(',')})`;
const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const enc = encodeURIComponent;

/** Send one payload to one device; prune or count failures. Returns whether it was delivered. */
export async function deliver(db: Db, send: Send, sub: Sub, p: Payload, kind: Kind | null, counts: { gone: number; failed: number }, log: (s: string) => void = () => {}): Promise<boolean> {
  const { status, why = '' } = await send(sub, JSON.stringify(p), { TTL: kind ? TTL[kind] : 600, urgency: kind ? URGENCY[kind] : 'normal' });
  const o = outcome(status, sub);
  if (o === 'ok') {
    await db('PATCH', `push_subscriptions?id=eq.${sub.id}`, { last_success_at: new Date().toISOString(), failures: 0 });
    return true;
  }
  if (o === 'gone' || sub.failures + 1 >= MAX_FAILURES) {
    counts.gone++;
    await db('DELETE', `push_subscriptions?id=eq.${sub.id}`);
  } else {
    counts.failed++;
    await db('PATCH', `push_subscriptions?id=eq.${sub.id}`, { failures: sub.failures + 1 });
    sub.failures++;
  }
  log(`  device ${sub.id.slice(0, 8)}: ${o === 'gone' ? 'gone, removed' : 'failed'} (HTTP ${status ?? 'none'}${why ? `: ${why.replace(/https?:\/\/\S+/g, '<url>').trim().slice(0, 120)}` : ''})`);
  return false;
}

export async function subsFor(db: Db, users: string[]): Promise<Sub[]> {
  const out: Sub[] = [];
  for (const c of chunks([...new Set(users)], 80)) {
    out.push(...(await selectAll<Sub>(db, `push_subscriptions?select=id,user_id,endpoint,p256dh,auth,created_at,failures&user_id=in.${inList(c)}`)));
  }
  return out;
}

export async function prefsFor(db: Db, users: string[]): Promise<Prefs[]> {
  const out: Prefs[] = [];
  for (const c of chunks([...new Set(users)], 80)) {
    out.push(...(await selectAll<Prefs>(db, `profile_settings?select=user_id,push_new_call,push_results,push_line_moves,push_daily,push_mentions&user_id=in.${inList(c)}`)));
  }
  return out;
}

export interface PushOptions {
  /** Rows written before this are marked done without sending (too old to be news). */
  cutoff: Date;
  onlyUser?: string | null;
  dryRun?: boolean;
  now?: number;
  log?: (s: string) => void;
}
export interface PushResult { queued: number; sent: number; delivered: number; skipped: number; stale: number; gone: number; failed: number }

/** Every Inbox row not pushed yet: claim it, then send it to the devices that want it. `send` is unused on a dry run. */
export async function pushQueued(db: Db, send: Send, o: PushOptions): Promise<PushResult> {
  const now = o.now ?? Date.now();
  const log = o.log ?? (() => {});
  const cutoff = o.cutoff.toISOString();
  const who = o.onlyUser ? `&user_id=eq.${enc(o.onlyUser)}` : '';
  log(`push ${o.dryRun ? '(dry run) ' : ''}· scope ${o.onlyUser ? 'one user' : 'everyone'} · newer than ${cutoff}`);

  // Too old to be news: mark done without sending.
  let stale = 0;
  if (o.dryRun) {
    stale = (await selectAll<{ id: string }>(db, `notifications?select=id&pushed_at=is.null&created_at=lt.${enc(cutoff)}${who}`)).length;
  } else {
    const done = await db<{ id: string }[]>(
      'PATCH', `notifications?pushed_at=is.null&created_at=lt.${enc(cutoff)}${who}&select=id`,
      { pushed_at: new Date(now).toISOString(), push_devices: 0 }, 'return=representation',
    );
    stale = done.length;
  }

  const queued = await selectAll<Row>(
    db, `notifications?select=id,user_id,kind,title,body,idea_id,handicapper_id,thread,created_at&pushed_at=is.null&created_at=gte.${enc(cutoff)}${who}&order=created_at`,
  );
  const users = [...new Set(queued.map((r) => r.user_id))];
  const [subs, prefs, cappers] = users.length
    ? await Promise.all([subsFor(db, users), prefsFor(db, users), selectAll<{ id: string; slug: string }>(db, 'handicappers?select=id,slug')])
    : [[], [], []];
  const slugs = new Map(cappers.map((h) => [h.id, h.slug]));
  const planned = plan(queued, subs, prefs);
  const toSend = planned.filter((p) => p.subs.length);
  const skipped = planned.length - toSend.length;
  log(`queue ${queued.length} · to send ${toSend.length} (${toSend.reduce((n, p) => n + p.subs.length, 0)} device pushes) · nothing to send ${skipped} · too old ${stale}`);
  for (const p of toSend.slice(0, 20)) log(`  ${p.row.kind.padEnd(10)} ${pushTitle(p.row.title)} → ${p.subs.length} device(s)`);
  if (toSend.length > 20) log(`  … and ${toSend.length - 20} more`);

  if (o.dryRun) {
    log(`would send ${toSend.length}`);
    return { queued: queued.length, sent: 0, delivered: 0, skipped, stale, gone: 0, failed: 0 };
  }

  // Claim before sending: only rows still unclaimed come back, so concurrent runs can't double-send.
  const claimedAt = new Date().toISOString();
  const claimed = new Set<string>();
  for (const c of chunks(planned.map((p) => p.row.id), 100)) {
    const rows = await db<{ id: string }[]>('PATCH', `notifications?id=in.${inList(c)}&pushed_at=is.null&select=id`, { pushed_at: claimedAt, push_devices: 0 }, 'return=representation');
    for (const r of rows) claimed.add(r.id);
  }

  const counts = { gone: 0, failed: 0 };
  let sent = 0;
  let delivered = 0;
  for (const p of toSend) {
    if (!claimed.has(p.row.id)) continue;
    const payload = payloadFor(p.row, (id) => slugs.get(id));
    let n = 0;
    for (const s of p.subs) if (await deliver(db, send, s, payload, p.row.kind as Kind, counts, log)) n++;
    if (n) await db('PATCH', `notifications?id=eq.${p.row.id}`, { push_devices: n });
    sent++;
    delivered += n;
  }
  log(`sent ${sent} alert(s) · delivered to ${delivered} device(s) · removed ${counts.gone} dead device(s) · ${counts.failed} failed · marked ${skipped} with nothing to send · ${stale} too old`);
  return { queued: queued.length, sent, delivered, skipped, stale, ...counts };
}
