/**
 * X checks in the cloud: one pass of read → extract → match → load → new_call alerts for an X
 * account, run by the `x-checks` Edge Function (pg_cron calls it every 15 minutes) and — only
 * when the cloud has gone quiet — by the Mac's `pnpm ingest` (engine/src/x.ts), the same code.
 *
 * Pure TypeScript with no Node or Deno APIs: the PostgREST client (`Db`), the X fetch, the
 * Anthropic client and the TheRundown client are passed in.
 *
 * Everything that decides *when* and *how much* is in this file, once:
 *   X_CHECK_SCHEDULE  which accounts the cloud checks, and at which US Eastern times
 *   X_CHECK_CRON      the pg_cron schedule that calls the function (the migration's; a test checks it)
 *   X_CHECK_CAPS      Claude $ per pass / per day, TheRundown data points per pass / per day
 *   X_CHECK_LEASE     how long a pass may hold the account, and when the cloud counts as healthy
 *
 * State lives in the database, so either side carries on where the other stopped:
 *   handicapper_sources.cursor  the account's cursor (newest post id done) — the one the Mac has
 *                               always used; read and moved only under the lease.
 *   x_check_state               per account: the lease, the cloud's heartbeat, failing_since
 *                               (a due pass failed or was capped), the Mac's heartbeat, last pass.
 *   x_batches                   each extraction (posts, bets, then the matched legs), so a post is
 *                               sent to Claude once, even if matching or loading fails after.
 *   ingest_jobs                 the batch's stage (matching → loading → done / failed), as the Mac's.
 *   x_check_spend               Claude $ and TheRundown points per US Eastern day, per side.
 *
 * Caps: a pass never starts a Claude call it can't afford under the per-pass and per-day caps
 * (estimate from the free token counter), and stops TheRundown calls at the per-pass cap (no new
 * call once it is spent). Over a cap → skipped and logged, the cursor stays, nothing is lost —
 * and the pass reports itself as not covering the account, so the Mac's next run picks it up.
 */
import { labelOf, rejectRepeats } from './dedupe-core.ts';
import { claudeCost, countInputTokens, type ClaudeClient } from './claude-core.ts';
import type { Db } from './db.ts';
import { matchBets, type Bet, type RundownGet } from './match-core.ts';
import { notifyNewCalls } from './notify-core.ts';
import {
  IMAGE_TOKENS, MAX_ATTEMPTS, MAX_IMAGES, MAX_POSTS_DEFAULT, X_ACCOUNTS, X_SCHEMA, X_SYSTEM, etDate, extractBatch, loadBatch,
  maxPost, newPosts, nextCursor, postsPrompt, readTimeline, xEstimate,
  type BatchFile, type Fetch, type LoadCtx, type SpendGuard, type XPost,
} from './x-core.ts';
import type { MatchedFile } from './load-core.ts';

// ---------------------------------------------------------------------------
// The schedule, the caps and the lease — one place
// ---------------------------------------------------------------------------

/**
 * Accounts the cloud checks, by handicapper slug, and when (US Eastern wall clock, inclusive):
 * every 15 minutes at :03/:18/:33/:48 inside `every15`, and at :03 every hour inside `hourly`.
 * Cody Brown's 22 bet drops in two weeks all came between 8:50 AM and 4:16 PM ET, many on the
 * hour or half hour (the owner's analysis). Femi Abebefe and Nick Kostos stay on the Mac's
 * nine fixed runs: their X posts had no bets.
 */
export const X_CHECK_SCHEDULE: Record<string, { every15: [string, string]; hourly: [string, string] }> = {
  codybrown: { every15: ['08:33', '17:03'], hourly: ['07:03', '23:03'] },
};
/** The minutes past the hour pg_cron calls the function (UTC; the hour's minutes are the same in ET). */
export const X_CHECK_MINUTES = [3, 18, 33, 48] as const;
/** The pg_cron schedule (supabase/migrations/…_cloud_x_checks.sql; engine/src/x-checks.test.ts checks it). */
export const X_CHECK_CRON = `${X_CHECK_MINUTES.join(',')} * * * *`;
/** The accounts the cloud owns: the Mac skips them while the cloud is healthy. */
export const CLOUD_X_ACCOUNTS = Object.keys(X_CHECK_SCHEDULE);
export const isCloudChecked = (slug: string) => slug in X_CHECK_SCHEDULE;

/** Spend caps. Over one → skip and log, leave the cursor (nothing lost), let the Mac cover. */
export const X_CHECK_CAPS = {
  /** Claude, one cloud pass (all its calls: the posts pass and the photo pass). */
  claudeUsdPerPass: 0.5,
  /** Claude, all cloud passes in one US Eastern day (x_check_spend, holder 'cloud'). */
  claudeUsdPerDay: 3,
  /** TheRundown data points, one pass (one 20-bet prop post cost 4,797 on 2026-10-10). */
  rundownPointsPerPass: 6000,
  /** TheRundown data points, all cloud passes in one US Eastern day. */
  rundownPointsPerDay: 20000,
} as const;

export const X_CHECK_LEASE = {
  /** A cloud pass may hold the account this long (the Edge Function wall clock is 400 s). */
  cloudRunSeconds: 390,
  /** A Mac pass may hold it this long. */
  macRunSeconds: 20 * 60,
  /** The cloud is healthy while its last tick is this recent: two cron intervals and 5 minutes. */
  cloudHealthyMs: 35 * 60_000,
  /** A cloud pass waits out an X 429 at most this long (then the next slot tries again). */
  xMaxWaitMs: 60_000,
} as const;

/** Read this far back when an account has no cursor yet. */
export const FIRST_READ_MS = 48 * 3600_000;

// ---------------------------------------------------------------------------
// Which slot is it, and is the account due?
// ---------------------------------------------------------------------------

const etParts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** US Eastern date and minutes since midnight at an instant (EDT or EST, whichever is in force). */
export function etClock(at: Date): { date: string; minutes: number } {
  const p = Object.fromEntries(etParts.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const hhmm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
export const fmtMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * The cron slot an instant belongs to, in ET minutes since midnight: the latest :03/:18/:33/:48
 * at or before it (a call that arrives a few seconds or minutes late still counts for its slot).
 */
export function slotOf(at: Date): number {
  const { minutes } = etClock(at);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const inHour = [...X_CHECK_MINUTES].reverse().find((x) => x <= m);
  return inHour !== undefined ? h * 60 + inHour : ((h + 23) % 24) * 60 + X_CHECK_MINUTES[X_CHECK_MINUTES.length - 1];
}

/** Is this account due in this slot (ET minutes since midnight)? */
export function isDueAt(slug: string, slot: number): boolean {
  const s = X_CHECK_SCHEDULE[slug];
  if (!s) return false;
  const inside = ([a, b]: [string, string]) => slot >= hhmm(a) && slot <= hhmm(b);
  return inside(s.every15) || (slot % 60 === X_CHECK_MINUTES[0] && inside(s.hourly));
}

/** The accounts due at this instant. */
export const dueAccounts = (at: Date) => CLOUD_X_ACCOUNTS.filter((slug) => isDueAt(slug, slotOf(at)));

/** Every due slot of a day for an account, "HH:MM" ET (for the logs and the tests). */
export function dailySlots(slug: string): string[] {
  const out: string[] = [];
  for (let h = 0; h < 24; h++) for (const m of X_CHECK_MINUTES) if (isDueAt(slug, h * 60 + m)) out.push(fmtMinutes(h * 60 + m));
  return out;
}

// ---------------------------------------------------------------------------
// The lease and the Mac's backup decision
// ---------------------------------------------------------------------------

export type Holder = 'cloud' | 'mac';
export interface StateRow {
  slug: string;
  holder: Holder | null;
  lease_until: string | null;
  run_until: string | null;
  heartbeat_at: string | null;
  failing_since: string | null;
  mac_heartbeat_at: string | null;
}

/**
 * Should the Mac check this account now? Only when the cloud isn't covering it: no tick for
 * cloudHealthyMs (paused, missing, broken), or its last due pass failed or was capped
 * (failing_since). Otherwise the Mac makes no X, Claude or TheRundown call for it.
 */
export function backupDecision(row: StateRow | null, now: number): { run: boolean; reason: string } {
  if (!row) return { run: true, reason: 'no x_check_state row: checking here' };
  const mins = (t: string) => `${Math.round((now - Date.parse(t)) / 60_000)} min`;
  if (!row.heartbeat_at) return { run: true, reason: 'the cloud has never checked: checking here' };
  if (now - Date.parse(row.heartbeat_at) >= X_CHECK_LEASE.cloudHealthyMs) return { run: true, reason: `the cloud has been quiet for ${mins(row.heartbeat_at)}: checking here` };
  if (row.failing_since) return { run: true, reason: `the cloud's checks have failed or been capped for ${mins(row.failing_since)}: checking here` };
  return { run: false, reason: `checked in the cloud (last tick ${mins(row.heartbeat_at)} ago)` };
}

export interface Claim { claimed: boolean; holder: Holder | null; lease_until: string | null }
export const claimLease = (db: Db, slug: string, holder: Holder, runId: string) =>
  db<Claim>('POST', 'rpc/x_check_claim', { p_slug: slug, p_holder: holder, p_run_id: runId, p_run_seconds: holder === 'cloud' ? X_CHECK_LEASE.cloudRunSeconds : X_CHECK_LEASE.macRunSeconds }, '');
/**
 * Give the account back. ok: the pass finished (the cloud's heartbeat). covering: true — this
 * due pass did the account's work (clears failing_since); false — it couldn't (failed, capped, a
 * key missing: sets failing_since, so the Mac covers); null — a tick that wasn't due (leaves it).
 */
export const releaseLease = (db: Db, slug: string, runId: string, ok: boolean, covering: boolean | null, summary: unknown) =>
  db('POST', 'rpc/x_check_release', { p_slug: slug, p_run_id: runId, p_ok: ok, p_covering: covering, p_summary: summary }, '');

// ---------------------------------------------------------------------------
// Spend: the caps, and the day's ledger
// ---------------------------------------------------------------------------

export interface SpendRow { claude_usd: number | string; rundown_points: number }

/** What a cloud pass may still spend: the per-pass cap, less what the day has used. */
export function cloudAllowance(today: SpendRow | null, caps = X_CHECK_CAPS) {
  const usd = Number(today?.claude_usd ?? 0);
  const pts = Number(today?.rundown_points ?? 0);
  const claudeUsd = Math.max(0, Math.min(caps.claudeUsdPerPass, caps.claudeUsdPerDay - usd));
  const rundownPoints = Math.max(0, Math.min(caps.rundownPointsPerPass, caps.rundownPointsPerDay - pts));
  return {
    claudeUsd,
    rundownPoints,
    claudeWhy: claudeUsd < caps.claudeUsdPerPass ? `daily Claude cap: $${usd.toFixed(2)} of $${caps.claudeUsdPerDay.toFixed(2)} used today` : `per-pass Claude cap $${caps.claudeUsdPerPass.toFixed(2)}`,
    rundownWhy: rundownPoints < caps.rundownPointsPerPass ? `daily TheRundown cap: ${pts} of ${caps.rundownPointsPerDay} points used today` : `per-pass TheRundown cap ${caps.rundownPointsPerPass} points`,
  };
}

/** A SpendGuard over a fixed allowance for one pass (what extractBatch asks before each call). */
export function allowanceGuard(allowUsd: number, why: string): SpendGuard & { spent: number } {
  const g = {
    spent: 0,
    check(estUsd: number) {
      if (g.spent + estUsd > allowUsd + 1e-9) return { ok: false as const, reason: `over the cap: $${g.spent.toFixed(2)} spent + ~$${estUsd.toFixed(2)} > $${allowUsd.toFixed(2)} (${why})` };
      return { ok: true as const };
    },
    record(usd: number) {
      g.spent += usd;
    },
  };
  return g;
}

export class RundownCapError extends Error {}

/** A TheRundown GET with what it cost (live-core's rundownClient; the Mac wraps match.ts's). */
export type PointedGet = <T>(path: string, opts?: { persist?: boolean }) => Promise<{ body: T; points: number }>;

/**
 * The pass's TheRundown client: one call per path, no new call once `cap` points are used
 * (RundownCapError), the points counted. A call already under way can take it a little over.
 */
export function cappedRundown(get: PointedGet, cap: number) {
  const cache = new Map<string, Promise<unknown>>();
  const c = {
    points: 0,
    calls: 0,
    get: (<T,>(path: string, opts?: { persist?: boolean }) => {
      if (!cache.has(path)) {
        if (c.points >= cap) return Promise.reject(new RundownCapError(`TheRundown cap reached (${c.points} of ${cap} points this pass)`));
        cache.set(path, get<T>(path, opts).then((r) => {
          c.points += r.points;
          c.calls++;
          return r.body;
        }));
      }
      return cache.get(path) as Promise<T>;
    }) as RundownGet,
  };
  return c;
}

/** Add to the day's ledger (US Eastern day), atomically. */
export const addSpend = (db: Db, day: string, holder: Holder, usd: number, points: number, passes: number) =>
  db('POST', 'rpc/x_check_add_spend', { p_day: day, p_holder: holder, p_usd: Number(usd.toFixed(4)), p_points: Math.round(points), p_passes: passes }, '');

export async function spentToday(db: Db, day: string, holder: Holder): Promise<SpendRow | null> {
  const [row] = await db<SpendRow[]>('GET', `x_check_spend?day=eq.${day}&holder=eq.${holder}&select=claude_usd,rundown_points`, undefined, '');
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Batches in the database
// ---------------------------------------------------------------------------

interface BatchRow { batch_id: string; file: BatchFile; matched: MatchedFile | null }
interface JobRow { id: string; external_id: string; stage: string; attempts: number; permanent_failure: boolean; input_tokens: number | null; output_tokens: number | null }

/** This account's recent batches (the extraction cache) — 14 days is far behind any cursor. */
export const readDbBatches = (db: Db, slug: string, now: Date) =>
  db<BatchRow[]>('GET', `x_batches?slug=eq.${slug}&created_at=gte.${encodeURIComponent(new Date(now.getTime() - 14 * 86400_000).toISOString())}&select=batch_id,file,matched&order=created_at`, undefined, '');

// ---------------------------------------------------------------------------
// One pass for one account
// ---------------------------------------------------------------------------

export interface PassDeps {
  db: Db;
  holder: Holder;
  runId: string;
  /** X API bearer token; undefined → the pass can't read (not covering). */
  xToken: string | undefined;
  xFetch?: Fetch;
  /** null when there is no Anthropic key: new posts wait (not covering). */
  claude: ClaudeClient | null;
  rundown: PointedGet;
  /** What this pass may spend: the cloud's caps and ledger, or the Mac's ingest Budget. */
  allowance: () => Promise<{ claudeUsd: number; claudeWhy: string; rundownPoints: number; rundownWhy: string }>;
  now: () => Date;
  log: (s: string) => void;
  /** Read X and count tokens (free); no Claude call, no TheRundown call, no write, no lease. */
  dry?: boolean;
  sleep?: (ms: number) => Promise<void>;
}

export interface PassSummary {
  slug: string;
  holder: Holder;
  dry: boolean;
  ran: boolean;
  /** The pass did the account's work (false: failed, capped or a key missing — the Mac covers). */
  covering: boolean;
  read: number;
  fresh: number;
  extracted: number;
  bets: number;
  loaded_ideas: number;
  confirmed: number;
  needs_review: number;
  alerts: number;
  /** Repeats of earlier picks rejected before alerting (dedupe-core.ts). */
  repeats: number;
  x_calls: number;
  claude_usd: number;
  rundown_points: number;
  cursor_from: string | null;
  cursor_to: string | null;
  skipped: string[];
  errors: string[];
}

const jobsFor = (db: Db, ids: string[]) =>
  ids.length ? db<JobRow[]>('GET', `ingest_jobs?source_kind=eq.x&external_id=in.(${ids.map((i) => `"${i}"`).join(',')})&select=id,external_id,stage,attempts,permanent_failure,input_tokens,output_tokens&order=created_at.desc`, undefined, '') : Promise.resolve([] as JobRow[]);

/**
 * One check of one account: claim → read since the cursor → extract the new posts (only if
 * there are any, and only under the caps) → match + load every batch not done → new_call alerts
 * for the loaded ideas → move the cursor → release. Never throws; the summary says what happened.
 */
export async function xCheckPass(slug: string, d: PassDeps): Promise<PassSummary> {
  const s: PassSummary = {
    slug, holder: d.holder, dry: !!d.dry, ran: false, covering: false, read: 0, fresh: 0, extracted: 0, bets: 0, loaded_ideas: 0, confirmed: 0,
    needs_review: 0, alerts: 0, repeats: 0, x_calls: 0, claude_usd: 0, rundown_points: 0, cursor_from: null, cursor_to: null, skipped: [], errors: [],
  };
  const acct = X_ACCOUNTS[slug];
  if (!acct) {
    s.errors.push(`${slug} is not in X_ACCOUNTS (x-core.ts)`);
    return s;
  }
  if (!d.dry) {
    let c: Claim;
    try {
      c = await claimLease(d.db, slug, d.holder, d.runId);
    } catch (e) {
      s.errors.push(`claim: ${(e as Error).message.slice(0, 300)}`);
      return s;
    }
    if (!c.claimed) {
      s.skipped.push(`lease held by ${c.holder ?? '?'} until ${c.lease_until ?? '?'}`);
      return s;
    }
  }
  s.ran = true;
  const now = d.now();
  const day = etClock(now).date;
  let covering = true;
  const ideaIds: string[] = [];
  let rundownPoints = 0;
  try {
    if (!d.xToken) throw new Error('X_BEARER_TOKEN is not set');
    const [src] = await d.db<{ id: string; external_id: string | null; cursor: string | null; handicapper_id: string; handicappers: { slug: string; name: string } }[]>(
      'GET', `handicapper_sources?kind=eq.x&select=id,external_id,cursor,handicapper_id,handicappers!inner(slug,name)&handicappers.slug=eq.${slug}`, undefined, '',
    );
    if (!src) throw new Error(`no X source for ${slug} in handicapper_sources`);
    if (src.external_id && src.external_id !== acct.userId) throw new Error(`handicapper_sources.external_id ${src.external_id} ≠ X_ACCOUNTS user id ${acct.userId}`);
    s.cursor_from = s.cursor_to = src.cursor;
    const name = src.handicappers.name;
    const profile = `https://x.com/${acct.handle}`;

    // 1. Read (X API; no Claude spend)
    const read = await readTimeline({
      userId: acct.userId, handle: acct.handle, sinceId: src.cursor, startTime: new Date(now.getTime() - FIRST_READ_MS), token: d.xToken,
      fetch: d.xFetch, log: d.log, max: MAX_POSTS_DEFAULT, sleep: d.sleep, maxWaitMs: d.holder === 'cloud' ? X_CHECK_LEASE.xMaxWaitMs : undefined,
    });
    s.read = read.posts.length;
    s.x_calls = read.calls;
    const stored = read.posts.length
      ? new Set((await d.db<{ external_id: string }[]>('GET', `moments?source_kind=eq.x&external_id=in.(${read.posts.map((p) => p.id).join(',')})&select=external_id`, undefined, '')).map((r) => r.external_id))
      : new Set<string>();
    let batchRows = await readDbBatches(d.db, slug, now);
    const fresh = newPosts(read.posts, batchRows.map((b) => b.file), stored);
    s.fresh = fresh.length;
    d.log(`${slug}: read ${read.posts.length} post(s) since ${src.cursor ?? 'the first-read window'} · ${fresh.length} new${read.truncated ? ' · more than a page — the oldest wait for the next pass' : ''}`);

    const allow = await d.allowance();

    // 2. Extract — only when there are new posts
    if (fresh.length) {
      const past = (await d.db<{ input_tokens: number | null; output_tokens: number | null }[]>(
        'GET', 'ingest_jobs?source_kind=eq.x&input_tokens=not.is.null&output_tokens=not.is.null&select=input_tokens,output_tokens&order=created_at.desc&limit=200', undefined, '',
      )).map((j) => ({ input: j.input_tokens!, output: j.output_tokens! }));
      if (!d.claude) {
        covering = false;
        s.skipped.push(`${fresh.length} new post(s) wait: ANTHROPIC_API_KEY is not set`);
      } else {
        const plan = await fitPosts(d.claude, { name, handle: acct.handle }, fresh, now, past, allow.claudeUsd);
        if (!plan) {
          covering = false;
          s.skipped.push(`${fresh.length} new post(s) wait: even the oldest one's estimate is over the Claude allowance $${allow.claudeUsd.toFixed(2)} (${allow.claudeWhy})`);
        } else if (d.dry) {
          s.skipped.push(`dry run: would extract ${plan.posts.length} post(s) (~$${plan.estUsd.toFixed(3)} with the photo reserve; allowance $${allow.claudeUsd.toFixed(2)})`);
        } else {
          if (plan.posts.length < fresh.length) {
            covering = false;
            s.skipped.push(`${fresh.length - plan.posts.length} newer post(s) wait for the next pass: ${allow.claudeWhy}`);
          }
          const guard = allowanceGuard(allow.claudeUsd, allow.claudeWhy);
          let batch: BatchFile;
          try {
            batch = await extractBatch({ client: d.claude, slug, acct, name, posts: plan.posts, readAt: now, user: plan.user, budget: guard, log: d.log, past });
          } finally {
            s.claude_usd += guard.spent;
            if (guard.spent) await addSpend(d.db, day, d.holder, guard.spent, 0, 0);
          }
          await d.db('POST', 'x_batches?on_conflict=batch_id', [{ batch_id: batch.source.batch, slug, holder: d.holder, file: batch }], 'resolution=merge-duplicates,return=minimal');
          await d.db('POST', 'ingest_jobs', [{
            source_kind: 'x', handicapper_id: src.handicapper_id, source_url: profile, external_id: batch.source.batch,
            title: `@${acct.handle} · ${plan.posts.length} new post${plan.posts.length === 1 ? '' : 's'}`, aired_on: etDate(maxPost(plan.posts).created_at),
            stage: 'matching', input_tokens: batch.usage.input_tokens, output_tokens: batch.usage.output_tokens, cost_usd: batch.usage.cost_usd,
            est_cost_usd: Number(plan.estUsd.toFixed(4)),
          }]);
          s.extracted = plan.posts.length;
          s.bets = batch.bets.length;
          d.log(`${slug}: extracted ${batch.bets.length} bet(s) from ${plan.posts.length} post(s) · $${batch.usage.cost_usd.toFixed(4)} · ${batch.model}`);
          batchRows = await readDbBatches(d.db, slug, now);
        }
      }
    }

    // 3. Match + load every batch not done (this pass's, and any an earlier pass left)
    const jobs = await jobsFor(d.db, batchRows.map((b) => b.batch_id));
    const jobOf = new Map<string, JobRow>();
    for (const j of jobs) if (!jobOf.has(j.external_id)) jobOf.set(j.external_id, j);
    const rundown = cappedRundown(d.rundown, allow.rundownPoints);
    const ctx: LoadCtx = { handicapperId: src.handicapper_id, name, byName: new Map() };
    const others = await d.db<{ id: string; name: string }[]>('GET', 'handicappers?select=id,name', undefined, '');
    ctx.byName = new Map(others.filter((h) => h.id !== src.handicapper_id).map((h) => [h.name.toLowerCase(), h.id]));
    for (const b of batchRows) {
      const job = jobOf.get(b.batch_id);
      if (job?.stage === 'done' || job?.permanent_failure) continue;
      if (d.dry) {
        s.skipped.push(`dry run: would ${b.matched ? '' : 'match and '}load ${b.batch_id}`);
        continue;
      }
      let step = 'matching';
      try {
        let matched = b.matched;
        if (!matched) {
          if (b.file.bets.length && rundown.points >= allow.rundownPoints) throw new RundownCapError(`TheRundown allowance used up (${allow.rundownWhy})`);
          const out = b.file.bets.length ? await matchBets(b.file.bets as unknown as Bet[], rundown.get, now.getTime()) : [];
          matched = { bets: out } as unknown as MatchedFile;
          await d.db('PATCH', `x_batches?batch_id=eq.${encodeURIComponent(b.batch_id)}`, { matched, updated_at: new Date().toISOString() });
        }
        step = 'loading';
        if (job) await d.db('PATCH', `ingest_jobs?id=eq.${job.id}`, { stage: 'loading' });
        const res = await loadBatch(d.db, b.file, matched, ctx, { dry: false });
        if (res.blocked.length) throw new Error(`refused — would delete rows people wrote on: ${res.blocked.join('; ')}`);
        for (const l of res.lines) d.log(l);
        ideaIds.push(...res.ideaIds);
        s.loaded_ideas += res.ideas;
        s.confirmed += res.confirmed;
        s.needs_review += res.needsReview;
        const done = { stage: 'done', picks_found: res.ideas, needs_review: res.needsReview, error: null, failed_step: null };
        if (job) await d.db('PATCH', `ingest_jobs?id=eq.${job.id}`, done);
        else await d.db('POST', 'ingest_jobs', [{ source_kind: 'x', handicapper_id: src.handicapper_id, source_url: profile, external_id: b.batch_id, title: `@${acct.handle} · ${b.file.posts.length} posts`, aired_on: etDate(maxPost(b.file.posts).created_at), ...done }]);
        jobOf.set(b.batch_id, { ...(job ?? { id: '', external_id: b.batch_id, attempts: 0, permanent_failure: false, input_tokens: null, output_tokens: null }), stage: 'done' });
        d.log(`${slug}: loaded ${b.batch_id}: ${res.postsWithBets} post(s) with bets · ${res.ideas} idea(s) (${res.confirmed} confirmed, ${res.needsReview} need review) · ${res.changes} change(s)`);
      } catch (e) {
        covering = false;
        const msg = (e as Error).message;
        if (e instanceof RundownCapError) {
          // A cap is not a failure: the batch stays where it is for the next pass.
          s.skipped.push(`${b.batch_id}: ${msg}`);
        } else {
          s.errors.push(`${b.batch_id} ${step}: ${msg.slice(0, 300)}`);
          if (job) {
            const attempts = job.attempts + 1;
            await d.db('PATCH', `ingest_jobs?id=eq.${job.id}`, { stage: 'failed', failed_step: step, attempts, permanent_failure: attempts >= MAX_ATTEMPTS, error: msg.slice(0, 2000) }).catch(() => {});
            jobOf.set(b.batch_id, { ...job, attempts, permanent_failure: attempts >= MAX_ATTEMPTS, stage: 'failed' });
          }
        }
      }
    }
    rundownPoints = rundown.points;
    s.rundown_points = rundown.points;

    // 4. Cursor: past every read post once each is loaded (in a done batch) or already stored
    const done = batchRows.filter((b) => jobOf.get(b.batch_id)?.stage === 'done' || jobOf.get(b.batch_id)?.permanent_failure).map((b) => b.file);
    const cursor = nextCursor(src.cursor, read.posts, done, stored);
    if (cursor !== src.cursor) {
      if (!d.dry) await d.db('PATCH', `handicapper_sources?id=eq.${src.id}`, { cursor, cursor_at: new Date().toISOString() });
      s.cursor_to = cursor;
    }

    // 5. The same pick posted again (an SGP re-posted "at halftime") counts once: reject the
    // repeats among this capper's last week before anyone is alerted (dedupe-core.ts; the Mac's
    // pnpm dedupe runs the same check for everyone).
    if (!d.dry && ideaIds.length) {
      try {
        const r = await rejectRepeats(d.db, { since: new Date(now.getTime() - 7 * 86_400_000).toISOString(), handicapperId: src.handicapper_id });
        const gone = new Set(r.found.map((f) => f.repeat.id));
        s.repeats = gone.size;
        for (const f of r.found) d.log(`${slug}: repeat rejected: "${labelOf(f.repeat)}" (same as ${f.keep.id})`);
        ideaIds.splice(0, ideaIds.length, ...ideaIds.filter((id) => !gone.has(id)));
      } catch (e) {
        s.errors.push(`dedupe: ${(e as Error).message.slice(0, 200)}`);
      }
    }

    // 6. new_call alerts for what was just loaded (pnpm notify would find the same; dedupe keys match)
    if (!d.dry && ideaIds.length) {
      const n = await notifyNewCalls(d.db, ideaIds, now.getTime());
      s.alerts = n.inserted;
    }
  } catch (e) {
    covering = false;
    s.errors.push((e as Error).message.slice(0, 500));
  } finally {
    if (!d.dry) {
      if (rundownPoints) await addSpend(d.db, day, d.holder, 0, rundownPoints, 0).catch((e) => s.errors.push(`ledger: ${(e as Error).message.slice(0, 200)}`));
      await addSpend(d.db, day, d.holder, 0, 0, 1).catch(() => {});
    }
  }
  s.covering = covering && !s.errors.length;
  if (!d.dry) {
    await releaseLease(d.db, slug, d.runId, true, d.holder === 'cloud' ? s.covering : null, s).catch((e) => s.errors.push(`release: ${(e as Error).message.slice(0, 200)}`));
  }
  return s;
}

/**
 * The posts to extract this pass, oldest first: all of them if the estimate (with the worst-case
 * photo pass reserved) fits the allowance, else the longest oldest-first run that does (the rest
 * wait: the cursor can't pass them until they're done). Token counts are free; at most 4 tries.
 */
export async function fitPosts(client: ClaudeClient, acct: { name: string; handle: string }, posts: XPost[], readAt: Date, past: { input: number; output: number }[], allowUsd: number) {
  let n = posts.length;
  for (let tries = 0; tries < 4 && n > 0; tries++) {
    const some = posts.slice(0, n);
    const user = postsPrompt(acct, some, readAt);
    let inputTokens: number;
    try {
      inputTokens = await countInputTokens(client, X_SYSTEM, user, X_SCHEMA);
    } catch {
      inputTokens = Math.round(user.length / 3) + 1600;
    }
    const est = xEstimate(inputTokens, past);
    const photos = some.reduce((k, p) => k + p.photos.length, 0);
    const photoUsd = photos ? claudeCost(Math.min(MAX_IMAGES, photos) * IMAGE_TOKENS + 2000, 4000) : 0;
    const estUsd = est.claudeUsd + photoUsd;
    if (estUsd <= allowUsd + 1e-9) return { posts: some, user, estUsd };
    if (n === 1) return null;
    n = Math.max(1, Math.min(n - 1, Math.floor(n * (allowUsd / estUsd) * 0.9)));
  }
  return null;
}

/**
 * A cron call when the account isn't due: take and give back the lease, so the heartbeat says
 * the cloud is alive (the Mac stands aside). covering null leaves failing_since as the last due
 * pass left it; false (a key is missing) sets it, so the Mac covers. No X, Claude or TheRundown call.
 */
export async function xCheckTick(db: Db, slug: string, runId: string, covering: false | null): Promise<{ ticked: boolean; reason?: string }> {
  const c = await claimLease(db, slug, 'cloud', runId);
  if (!c.claimed) return { ticked: false, reason: `lease held by ${c.holder ?? '?'}` };
  await releaseLease(db, slug, runId, true, covering, { slug, tick: true, at: new Date().toISOString() });
  return { ticked: true };
}
