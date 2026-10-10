/**
 * Web Push: sends the Inbox rows `pnpm notify` wrote (and the @mention rows the database's
 * takes/replies triggers write) to the lock screens of the devices
 * that turned notifications on (public.push_subscriptions), honoring each person's
 * per-kind switches (profile_settings.push_*). Service role; idempotent — every row is
 * claimed (pushed_at) before it's sent, so a second run, or two runs at once, send nothing new.
 *
 *   pnpm push                          # everything not pushed yet
 *   pnpm push --dry-run                # what it would send, writes nothing
 *   pnpm push --only-user user_abc     # one Clerk user only (tests)
 *   pnpm push --max-age 6h             # rows older than this are marked done, not sent (default 6h)
 *   pnpm push --test --only-user user_abc   # a sample alert to that user's devices (no Inbox row)
 *
 * Run it right after notify (the owner's scheduled engine-run.sh):
 *   pnpm -s notify || echo "notify exited $?"
 *   pnpm -s push || echo "push exited $?"
 *
 * Per row: kind switched off, or no device subscribed before the row was written → marked
 * done with push_devices 0. Otherwise one push per device: 2xx counts, 404/410 deletes the
 * subscription (the browser dropped it; a 404 on a minutes-old one gets one more try), anything else bumps its failure count (deleted
 * after 10 in a row). Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT in .env.
 * Prints counts and titles only — never keys or endpoints.
 */
import webpush from 'web-push';
import { rest, selectAll } from './supabase.ts';
import { parseSince } from './notify.ts';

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

export interface Args {
  dryRun: boolean;
  onlyUser: string | null;
  maxAge: string;
  test: boolean;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { dryRun: false, onlyUser: null, maxAge: '6h', test: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${k} needs a value`);
      return v;
    };
    if (k === '--dry-run') a.dryRun = true;
    else if (k === '--only-user') a.onlyUser = val();
    else if (k === '--max-age') a.maxAge = val();
    else if (k === '--test') a.test = true;
    else throw new Error(`Unknown option ${k}. Use --dry-run, --only-user <clerk id>, --max-age 6h, --test`);
  }
  if (a.onlyUser && !/^user_[A-Za-z0-9]+$/.test(a.onlyUser)) throw new Error('--only-user takes a Clerk user id (user_…)');
  if (a.test && !a.onlyUser) throw new Error('--test needs --only-user <clerk id>');
  if (!/^\d+\s*[mhd]$/i.test(a.maxAge)) throw new Error('--max-age: use 90m, 6h or 2d');
  return a;
}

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
// I/O
// ---------------------------------------------------------------------------

function vapid() {
  const pub = process.env.VAPID_PUBLIC_KEY ?? '';
  const priv = process.env.VAPID_PRIVATE_KEY ?? '';
  const subject = process.env.VAPID_SUBJECT ?? '';
  if (!pub || !priv || !subject) throw new Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set in .env');
  webpush.setVapidDetails(subject, pub, priv);
}

const inList = (ids: string[]) => `(${ids.map((i) => `"${i}"`).join(',')})`;
const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const enc = encodeURIComponent;

/** Send one payload to one device; prune or count failures. Returns whether it was delivered. */
async function deliver(sub: Sub, p: Payload, kind: Kind | null, counts: { gone: number; failed: number }): Promise<boolean> {
  let status: number | undefined;
  let why = '';
  try {
    const res = await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(p),
      { TTL: kind ? TTL[kind] : 600, urgency: kind ? URGENCY[kind] : 'normal', timeout: 15_000 },
    );
    status = res.statusCode;
  } catch (e) {
    const err = e as { statusCode?: number; body?: string; message?: string };
    status = err.statusCode;
    why = String(err.body || err.message || '').replace(/https?:\/\/\S+/g, '<url>').trim().slice(0, 120);
  }
  const o = outcome(status, sub);
  if (o === 'ok') {
    await rest('PATCH', `push_subscriptions?id=eq.${sub.id}`, { last_success_at: new Date().toISOString(), failures: 0 });
    return true;
  }
  if (o === 'gone' || sub.failures + 1 >= MAX_FAILURES) {
    counts.gone++;
    await rest('DELETE', `push_subscriptions?id=eq.${sub.id}`);
  } else {
    counts.failed++;
    await rest('PATCH', `push_subscriptions?id=eq.${sub.id}`, { failures: sub.failures + 1 });
    sub.failures++;
  }
  console.log(`  device ${sub.id.slice(0, 8)}: ${o === 'gone' ? 'gone, removed' : 'failed'} (HTTP ${status ?? 'none'}${why ? `: ${why}` : ''})`);
  return false;
}

async function subsFor(users: string[]): Promise<Sub[]> {
  const out: Sub[] = [];
  for (const c of chunks([...new Set(users)], 80)) {
    out.push(...(await selectAll<Sub>(`push_subscriptions?select=id,user_id,endpoint,p256dh,auth,created_at,failures&user_id=in.${inList(c)}`)));
  }
  return out;
}

async function prefsFor(users: string[]): Promise<Prefs[]> {
  const out: Prefs[] = [];
  for (const c of chunks([...new Set(users)], 80)) {
    out.push(...(await selectAll<Prefs>(`profile_settings?select=user_id,push_new_call,push_results,push_line_moves,push_daily,push_mentions&user_id=in.${inList(c)}`)));
  }
  return out;
}

export async function runTest(args: Args) {
  vapid();
  const subs = await subsFor([args.onlyUser!]);
  console.log(`push --test · one user · ${subs.length} device(s)`);
  if (args.dryRun) return { sent: 0, devices: subs.length };
  const counts = { gone: 0, failed: 0 };
  let sent = 0;
  for (const s of subs) if (await deliver(s, TEST_PAYLOAD(`test-${Date.now()}`), null, counts)) sent++;
  console.log(`sent ${sent} of ${subs.length} · removed ${counts.gone} · failed ${counts.failed}`);
  return { sent, devices: subs.length };
}

export async function run(args: Args, now = Date.now()) {
  if (!args.dryRun) vapid();
  const cutoff = parseSince(args.maxAge, now).toISOString();
  const who = args.onlyUser ? `&user_id=eq.${enc(args.onlyUser)}` : '';
  console.log(`push ${args.dryRun ? '(dry run) ' : ''}· scope ${args.onlyUser ? 'one user' : 'everyone'} · newer than ${cutoff}`);

  // Too old to be news: mark done without sending.
  let stale = 0;
  if (args.dryRun) {
    stale = (await selectAll<{ id: string }>(`notifications?select=id&pushed_at=is.null&created_at=lt.${enc(cutoff)}${who}`)).length;
  } else {
    const done = await rest<{ id: string }[]>(
      'PATCH', `notifications?pushed_at=is.null&created_at=lt.${enc(cutoff)}${who}&select=id`,
      { pushed_at: new Date(now).toISOString(), push_devices: 0 }, 'return=representation',
    );
    stale = done.length;
  }

  const queued = await selectAll<Row>(
    `notifications?select=id,user_id,kind,title,body,idea_id,handicapper_id,thread,created_at&pushed_at=is.null&created_at=gte.${enc(cutoff)}${who}&order=created_at`,
  );
  const users = [...new Set(queued.map((r) => r.user_id))];
  const [subs, prefs, cappers] = users.length
    ? await Promise.all([subsFor(users), prefsFor(users), selectAll<{ id: string; slug: string }>('handicappers?select=id,slug')])
    : [[], [], []];
  const slugs = new Map(cappers.map((h) => [h.id, h.slug]));
  const planned = plan(queued, subs, prefs);
  const toSend = planned.filter((p) => p.subs.length);
  const skipped = planned.length - toSend.length;
  console.log(`queue ${queued.length} · to send ${toSend.length} (${toSend.reduce((n, p) => n + p.subs.length, 0)} device pushes) · nothing to send ${skipped} · too old ${stale}`);
  for (const p of toSend.slice(0, 20)) console.log(`  ${p.row.kind.padEnd(10)} ${pushTitle(p.row.title)} → ${p.subs.length} device(s)`);
  if (toSend.length > 20) console.log(`  … and ${toSend.length - 20} more`);

  if (args.dryRun) {
    console.log(`would send ${toSend.length}`);
    return { queued: queued.length, sent: 0, delivered: 0, skipped, stale };
  }

  // Claim before sending: only rows still unclaimed come back, so concurrent runs can't double-send.
  const claimedAt = new Date().toISOString();
  const claimed = new Set<string>();
  for (const c of chunks(planned.map((p) => p.row.id), 100)) {
    const rows = await rest<{ id: string }[]>('PATCH', `notifications?id=in.${inList(c)}&pushed_at=is.null&select=id`, { pushed_at: claimedAt, push_devices: 0 }, 'return=representation');
    for (const r of rows) claimed.add(r.id);
  }

  const counts = { gone: 0, failed: 0 };
  let sent = 0;
  let delivered = 0;
  for (const p of toSend) {
    if (!claimed.has(p.row.id)) continue;
    const payload = payloadFor(p.row, (id) => slugs.get(id));
    let n = 0;
    for (const s of p.subs) if (await deliver(s, payload, p.row.kind as Kind, counts)) n++;
    if (n) await rest('PATCH', `notifications?id=eq.${p.row.id}`, { push_devices: n });
    sent++;
    delivered += n;
  }
  console.log(`sent ${sent} alert(s) · delivered to ${delivered} device(s) · removed ${counts.gone} dead device(s) · ${counts.failed} failed · marked ${skipped} with nothing to send · ${stale} too old`);
  return { queued: queued.length, sent, delivered, skipped, stale };
}

if (import.meta.main) {
  try {
    const args = parseArgs(process.argv.slice(2));
    await (args.test ? runTest(args) : run(args));
  } catch (e) {
    console.error(`push failed: ${(e as Error).message}`);
    process.exit(1);
  }
}
