/**
 * Picks posted on X: read the followed accounts' recent posts, extract the bets in them with
 * Claude, price them with match.ts, and load them as X moments (source_kind 'x', no episode).
 * `pnpm ingest` runs this for every X source (see ingestX); nothing here runs on import.
 *
 *   read     GET /2/users/:id/tweets with since_id = handicapper_sources.cursor (first run:
 *            start_time = the --since window), retweets and replies excluded, at most
 *            MAX_POSTS per account per run. Quote posts are kept (the quoted text is context).
 *   extract  one Claude request per account per run for all its new posts (extract.ts's
 *            model, settings and bet schema, with post_id in place of a timestamp). Posts
 *            whose pick seems to be in a photo are listed by the model and read in a second,
 *            small request with just those photos (capped at MAX_IMAGES).
 *            → out/x/<slug>-<newest post id>.bets.json  (a "batch")
 *   match    match.ts on the batch → out/x/<batch>.matched.json
 *   load     one moment per post that names a bet (external_id = post id, post_url, posted_at
 *            = the post's created_at, text = the post), its ideas through load.ts's plan, so a
 *            reload is the same idempotent upsert as an episode's (review decisions kept).
 *   cursor   moves to the newest post read once every post up to it is loaded (or known).
 *
 * A batch is tracked in ingest_jobs (source_kind 'x', external_id = batch id). Paid calls go
 * through ingest's Budget: never without --spend, never over --max-usd.
 *
 * The parsing, prompts, extraction and loading live in supabase/functions/_shared/x-core.ts
 * (shared with the x-checks Edge Function) and are re-exported here. Accounts the cloud
 * checks (X_CHECK_SCHEDULE in _shared/x-check.ts: Cody Brown) are skipped here while the
 * cloud is healthy, and otherwise checked with the cloud's own pass (`xCheckPass`) under the
 * same lease and database cursor, so a post is never extracted twice.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import type { Budget } from './budget.ts';
import { claudeCost } from './budget.ts';
import { countInputTokens } from './extract.ts';
import {
  IMAGE_TOKENS, MAX_ATTEMPTS, MAX_IMAGES, X_ACCOUNTS, X_MIN_OUTPUT_TOKENS, X_SCHEMA, X_SYSTEM, batchId, etDate, etStamp, extractBatch, idCmp, loadBatch, maxPost,
  newPosts, nextCursor, postsPrompt, readTimeline, xEstimate, type BatchFile, type Estimate, type LoadCtx,
} from '../../supabase/functions/_shared/x-core.ts';
import type { MatchedFile } from './load.ts';
import { RestError, type Supabase } from './sources.ts';
import { rest } from './supabase.ts';
import { randomUUID } from 'node:crypto';
import { datapointsUsed, get as rundownGet } from './match.ts';
import {
  X_CHECK_CAPS, backupDecision, isCloudChecked, xCheckPass, type PassSummary, type PointedGet, type StateRow,
} from '../../supabase/functions/_shared/x-check.ts';
import type { Db } from '../../supabase/functions/_shared/db.ts';

export * from '../../supabase/functions/_shared/x-core.ts';

/** Posts read per account per run. Backfills can read further back once: X_MAX_POSTS=400 pnpm ingest --sources x --since … (capped at 800). */
export const MAX_POSTS = Math.min(800, Number(process.env.X_MAX_POSTS ?? '') || 100);
const OUT = new URL('../out/x/', import.meta.url);

export const batchPath = (batch: string, dir = OUT) => new URL(`${batch}.bets.json`, dir);
export const matchedPath = (batch: string, dir = OUT) => new URL(`${batch}.matched.json`, dir);

/** Every batch already written for this account (they are the extraction cache: a post in one is never re-sent to Claude). */
export function readBatches(slug: string, dir = OUT): BatchFile[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.startsWith(`${slug}-`) && f.endsWith('.bets.json'))
    .flatMap((f) => {
      try {
        return [JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as BatchFile];
      } catch {
        return [];
      }
    })
    .sort((a, b) => idCmp(a.source.newest_id, b.source.newest_id));
}

// ---------------------------------------------------------------------------
// The ingest step
// ---------------------------------------------------------------------------

export interface XRow { slug: string; id: string; title: string; aired: string; status: string; est: Estimate | null; pending: boolean; failed?: boolean }

export interface IngestXOptions {
  sb: Supabase;
  mode: 'dry-run' | 'run' | 'spend';
  budget: Budget;
  since: Date;
  now: Date;
  log: (s: string) => void;
  /** Runs `node src/match.ts <file>` (ingest.ts's child-step runner). */
  runMatch: (file: string) => Promise<string>;
  /** Defaults to out/x/. */
  dir?: URL;
  client?: Anthropic;
}

interface SourceRow { id: string; label: string; url: string; external_id: string | null; cursor: string | null; handicapper_id: string; handicappers: { slug: string; name: string } | null }
interface XJob { id: string; external_id: string; stage: string; attempts: number; permanent_failure: boolean; input_tokens: number | null; output_tokens: number | null; created_at: string }

/**
 * Every X source, one at a time: read → (spend) extract → match → load → move the cursor.
 * Returns report rows in ingest.ts's shape, plus the X calls made and the Claude $ spent.
 */
export async function ingestX(o: IngestXOptions): Promise<{ rows: XRow[]; xCalls: number; failed: number; spentUsd: number }> {
  const dir = o.dir ?? OUT;
  const writes = o.mode !== 'dry-run';
  const rows: XRow[] = [];
  let xCalls = 0;
  let failed = 0;
  let spentUsd = 0;
  const token = process.env.X_BEARER_TOKEN;

  const sources = await o.sb.get<SourceRow[]>('handicapper_sources?kind=eq.x&select=id,label,url,external_id,cursor,handicapper_id,handicappers(slug,name)&order=label');
  const jobs = await o.sb.get<XJob[]>('ingest_jobs?source_kind=eq.x&select=id,external_id,stage,attempts,permanent_failure,input_tokens,output_tokens,created_at&order=created_at.desc&limit=1000');
  const jobOf = new Map<string, XJob>();
  for (const j of jobs) if (j.external_id && !jobOf.has(j.external_id)) jobOf.set(j.external_id, j);
  const past = [...jobOf.values()].flatMap((j) => (j.input_tokens && j.output_tokens ? [{ input: j.input_tokens, output: j.output_tokens }] : []));
  const handicappers = await o.sb.get<{ id: string; name: string }[]>('handicappers?select=id,name');

  for (const s of sources) {
    const slug = s.handicappers?.slug ?? '?';
    const acct = X_ACCOUNTS[slug];
    if (!acct) {
      o.log(`skipped: X ${s.label} — not in X_ACCOUNTS (x.ts); add it there to ingest it`);
      continue;
    }
    // Accounts the cloud checks (Cody Brown): skipped while it is healthy, else its own pass.
    if (isCloudChecked(slug)) {
      const r = await backupCloudAccount(o, slug, acct.handle);
      if (r) {
        rows.push(r.row);
        xCalls += r.xCalls;
        spentUsd += r.spentUsd;
        if (r.row.failed) failed++;
        continue;
      }
    }
    if (s.external_id && s.external_id !== acct.userId) {
      failed++;
      o.log(`✗ x ${slug}: handicapper_sources.external_id ${s.external_id} ≠ X_ACCOUNTS user id ${acct.userId} — fix one of them`);
      continue;
    }
    if (!token) {
      failed++;
      o.log(`✗ x ${slug}: X_BEARER_TOKEN is not set`);
      continue;
    }
    const name = s.handicappers?.name ?? acct.handle;
    const ctx: LoadCtx = { handicapperId: s.handicapper_id, name, byName: new Map(handicappers.filter((h) => h.id !== s.handicapper_id).map((h) => [h.name.toLowerCase(), h.id])) };
    const profile = `https://x.com/${acct.handle}`;
    o.log(`\n▸ x ${slug} @${acct.handle} · ${s.cursor ? `since post ${s.cursor}` : `since ${o.since.toISOString().slice(0, 16)}Z (first read)`}`);

    try {
      // 1. Read
      const read = await readTimeline({ userId: acct.userId, handle: acct.handle, sinceId: s.cursor, startTime: o.since, token, log: o.log, max: MAX_POSTS });
      xCalls += read.calls;
      o.log(`  read ${read.posts.length} post${read.posts.length === 1 ? '' : 's'} in ${read.calls} X call${read.calls === 1 ? '' : 's'}${read.rateRemaining !== null ? ` · rate limit left ${read.rateRemaining}` : ''}${read.truncated ? ` · more than ${MAX_POSTS} new — the oldest were left out` : ''}`);
      const stored = read.posts.length
        ? new Set((await o.sb.get<{ external_id: string }[]>(`moments?source_kind=eq.x&external_id=in.(${read.posts.map((p) => p.id).join(',')})&select=external_id`)).map((r) => r.external_id))
        : new Set<string>();
      let batches = readBatches(slug, dir);
      const fresh = newPosts(read.posts, batches, stored);
      for (const p of fresh) o.log(`    ${etStamp(p.created_at).slice(5, 16)} ${p.id}${p.photos.length ? ` [${p.photos.length} photo]` : ''}${p.quoted ? ' [quote]' : ''} ${p.text.replace(/\s+/g, ' ').slice(0, 90)}`);

      // 2. Extract the new posts (paid)
      if (fresh.length) {
        const client = o.client ?? new Anthropic();
        const user = postsPrompt({ name, handle: acct.handle, note: acct.note }, fresh, o.now);
        let inputTokens: number;
        try {
          inputTokens = await countInputTokens(client, X_SYSTEM, user, X_SCHEMA);
        } catch (e) {
          inputTokens = Math.round(user.length / 3);
          o.log(`  token count unavailable (${(e as Error).message.slice(0, 100)}) — estimated from length; confidence lower`);
        }
        const est = xEstimate(inputTokens, past);
        const photoPosts = fresh.filter((p) => p.photos.length).length;
        // Worst case for the photo pass, reserved up front so a flagged slip is never left unread for budget.
        const photoUsd = photoPosts ? claudeCost(Math.min(acct.maxImages ?? MAX_IMAGES, fresh.reduce((n, p) => n + p.photos.length, 0)) * IMAGE_TOKENS + 2000, X_MIN_OUTPUT_TOKENS) : 0;
        const row: XRow = { slug, id: `x:${batchId(slug, fresh)}`, title: `@${acct.handle} · ${fresh.length} new post${fresh.length === 1 ? '' : 's'}`, aired: etDate(maxPost(fresh).created_at), status: '', est, pending: true };
        rows.push(row);
        o.log(`  estimate: ${inputTokens.toLocaleString()} input tokens · ~${est.outputTokens.toLocaleString()} output · ~$${est.totalUsd.toFixed(3)}`);
        if (photoPosts) o.log(`  ${photoPosts} post${photoPosts === 1 ? '' : 's'} with photos — sent to Claude only if the first pass flags them (≤ ${acct.maxImages ?? MAX_IMAGES} photos, ≤ ~$${photoUsd.toFixed(3)} more)`);
        if (o.mode === 'dry-run') {
          row.status = 'new posts — would extract';
        } else {
          const ok = o.budget.check(est.claudeUsd + photoUsd);
          if (!ok.ok) {
            row.status = `new posts — ${ok.reason}`;
          } else {
            const batch = await extractBatch({ client, slug, acct, name, posts: fresh, readAt: o.now, user, budget: o.budget, log: o.log, past });
            spentUsd += batch.usage.cost_usd;
            mkdirSync(dir, { recursive: true });
            writeFileSync(batchPath(batch.source.batch, dir), JSON.stringify(batch, null, 2));
            o.log(`  extracted: ${batch.bets.length} bet${batch.bets.length === 1 ? '' : 's'} in ${new Set(batch.bets.map((b) => b.post_id)).size} post(s) · ${batch.image_checks.length} photo check(s) · ${batch.usage.input_tokens.toLocaleString()} in / ${batch.usage.output_tokens.toLocaleString()} out · $${batch.usage.cost_usd.toFixed(4)} · served by ${batch.model}`);
            const job = await upsertXJob(o.sb, null, {
              source_kind: 'x', handicapper_id: s.handicapper_id, source_url: profile, external_id: batch.source.batch,
              title: row.title, aired_on: row.aired, stage: 'matching', input_tokens: batch.usage.input_tokens, output_tokens: batch.usage.output_tokens,
              cost_usd: batch.usage.cost_usd, est_cost_usd: Number(est.totalUsd.toFixed(4)),
            });
            jobOf.set(batch.source.batch, { id: job, external_id: batch.source.batch, stage: 'matching', attempts: 0, permanent_failure: false, input_tokens: null, output_tokens: null, created_at: o.now.toISOString() });
            row.id = `x:${batch.source.batch}`;
            row.status = 'extracted';
            batches = readBatches(slug, dir);
          }
        }
      }

      // 3. Match + load every batch not loaded yet (this run's, and any an earlier run left)
      for (const b of batches) {
        const job = jobOf.get(b.source.batch);
        if (job?.stage === 'done' || job?.permanent_failure) continue;
        let row = rows.find((r) => r.id === `x:${b.source.batch}`);
        if (!row) {
          row = { slug, id: `x:${b.source.batch}`, title: `@${acct.handle} · ${b.posts.length} posts`, aired: etDate(maxPost(b.posts).created_at), status: '', est: null, pending: true };
          rows.push(row);
        }
        if (o.mode === 'dry-run') {
          row.status = existsSync(matchedPath(b.source.batch, dir)) ? 'extracted+matched — would load' : 'extracted — would match+load';
          continue;
        }
        let step = 'matching';
        let jobId = job?.id ?? null;
        try {
          if (!jobId) {
            jobId = await upsertXJob(o.sb, null, { source_kind: 'x', handicapper_id: s.handicapper_id, source_url: profile, external_id: b.source.batch, title: row.title, aired_on: row.aired, stage: 'matching', input_tokens: b.usage.input_tokens, output_tokens: b.usage.output_tokens, cost_usd: b.usage.cost_usd });
          }
          const mp = matchedPath(b.source.batch, dir);
          const bp = batchPath(b.source.batch, dir);
          if (!b.bets.length) writeFileSync(mp, JSON.stringify({ datapoints: 0, bets: [] }, null, 2));
          else if (!existsSync(mp) || statSync(mp).mtimeMs < statSync(bp).mtimeMs) {
            await o.sb.rest('PATCH', `ingest_jobs?id=eq.${jobId}`, { stage: 'matching' });
            o.log(`  ${(await o.runMatch(bp.pathname)).trim().split('\n').at(-1)}`);
          }
          step = 'loading';
          await o.sb.rest('PATCH', `ingest_jobs?id=eq.${jobId}`, { stage: 'loading' });
          const matched = JSON.parse(readFileSync(mp, 'utf8')) as MatchedFile;
          const res = await loadBatch(rest, b, matched, ctx, { dry: false });
          if (res.blocked.length) throw new Error(`refused — would delete rows people wrote on: ${res.blocked.join('; ')}`);
          for (const l of res.lines) o.log(l);
          o.log(`  loaded ${b.source.batch}: ${res.posts} posts · ${res.postsWithBets} with bets · ${res.ideas} ideas (${res.confirmed} confirmed, ${res.needsReview} need review, ${res.matched} matched) · ${res.changes} change(s)`);
          await o.sb.rest('PATCH', `ingest_jobs?id=eq.${jobId}`, { stage: 'done', picks_found: res.ideas, needs_review: res.needsReview, error: null, failed_step: null });
          jobOf.set(b.source.batch, { ...(job ?? { id: jobId!, external_id: b.source.batch, attempts: 0, permanent_failure: false, input_tokens: null, output_tokens: null, created_at: '' }), stage: 'done' });
          row.status = 'loaded ✓';
          row.pending = false;
        } catch (e) {
          failed++;
          const msg = (e as Error).message;
          const attempts = (job?.attempts ?? 0) + 1;
          row.status = `failed at ${step}: ${msg.slice(0, 80)}`;
          row.failed = true;
          o.log(`  ✗ ${b.source.batch} ${step}: ${msg}`);
          if (jobId) {
            await o.sb.rest('PATCH', `ingest_jobs?id=eq.${jobId}`, { stage: 'failed', failed_step: step, attempts, permanent_failure: attempts >= MAX_ATTEMPTS, error: msg.slice(0, 2000) })
              .catch((e2) => o.log(`  (could not record the failure: ${(e2 as Error).message})`));
          }
        }
      }

      // 4. Cursor
      const done = readBatches(slug, dir).filter((b) => jobOf.get(b.source.batch)?.stage === 'done' || jobOf.get(b.source.batch)?.permanent_failure);
      const cursor = nextCursor(s.cursor, read.posts, done, stored);
      if (cursor !== s.cursor) {
        if (writes) {
          await o.sb.rest('PATCH', `handicapper_sources?id=eq.${s.id}`, { cursor, cursor_at: o.now.toISOString() });
          o.log(`  cursor → ${cursor}`);
        } else o.log(`  cursor would move → ${cursor}`);
      }
      if (!read.posts.length && !rows.some((r) => r.slug === slug)) rows.push({ slug, id: `x:${acct.handle}`, title: `@${acct.handle}`, aired: '', status: 'no new posts', est: null, pending: false });
      else if (!fresh.length && !rows.some((r) => r.slug === slug && r.id.startsWith('x:'))) rows.push({ slug, id: `x:${acct.handle}`, title: `@${acct.handle}`, aired: '', status: `${read.posts.length} post(s) read — all already ingested`, est: null, pending: false });
    } catch (e) {
      failed++;
      const msg = e instanceof RestError || e instanceof Error ? e.message : String(e);
      rows.push({ slug, id: `x:${acct.handle}`, title: `@${acct.handle}`, aired: '', status: `failed: ${msg.slice(0, 80)}`, est: null, pending: false, failed: true });
      o.log(`  ✗ x ${slug}: ${msg}`);
    }
  }
  return { rows, xCalls, failed, spentUsd };
}


async function upsertXJob(sb: Supabase, id: string | null, row: Record<string, unknown>): Promise<string> {
  if (id) {
    await sb.rest('PATCH', `ingest_jobs?id=eq.${id}`, row);
    return id;
  }
  const [r] = await sb.rest<{ id: string }[]>('POST', 'ingest_jobs?select=id', [row], 'return=representation');
  return r.id;
}

/** TheRundown through match.ts's client (cache, ledger), with what each call cost. */
const pointedRundown: PointedGet = async <T,>(path: string, opts?: { persist?: boolean }) => {
  const before = datapointsUsed();
  const body = await rundownGet<T>(path, opts);
  return { body, points: datapointsUsed() - before };
};

/**
 * A cloud-checked account on the Mac: nothing while the cloud is covering it (x_check_state
 * heartbeat fresh, nothing failing); otherwise the cloud's own pass (xCheckPass) as holder 'mac',
 * under the same lease and database cursor, with this run's Budget for Claude and the per-pass
 * TheRundown cap. Returns null when x_check_state can't be read (the migration isn't applied):
 * then the account goes through the usual X path below.
 */
async function backupCloudAccount(o: IngestXOptions, slug: string, handle: string): Promise<{ row: XRow; xCalls: number; spentUsd: number } | null> {
  let state: StateRow | null = null;
  try {
    [state] = await o.sb.get<StateRow[]>(`x_check_state?slug=eq.${slug}&select=slug,holder,lease_until,run_until,heartbeat_at,failing_since,mac_heartbeat_at`);
  } catch (e) {
    o.log(`  (x_check_state unreadable — ${(e as Error).message.slice(0, 120)}; checking ${slug} the usual way)`);
    return null;
  }
  const decision = backupDecision(state ?? null, Date.now());
  o.log(`\n▸ x ${slug} @${handle} · ${decision.reason}`);
  const row: XRow = { slug, id: `x:${handle}`, title: `@${handle}`, aired: '', status: '', est: null, pending: false };
  if (!decision.run) {
    row.status = 'checked in the cloud — skipped here';
    return { row, xCalls: 0, spentUsd: 0 };
  }
  const db: Db = (method, path, body, prefer) => o.sb.rest(method, path, body, prefer ?? 'return=minimal');
  const max = o.budget.maxUsd;
  const sum: PassSummary = await xCheckPass(slug, {
    db,
    holder: 'mac',
    runId: randomUUID(),
    xToken: process.env.X_BEARER_TOKEN,
    claude: o.client ?? (process.env.ANTHROPIC_API_KEY ? new Anthropic() : null),
    rundown: pointedRundown,
    allowance: async () => ({
      claudeUsd: o.mode === 'spend' && o.budget.allowSpend ? o.budget.remaining : o.mode === 'dry-run' ? max : 0,
      claudeWhy: o.mode === 'spend' ? `this run's --max-usd cap $${max.toFixed(2)}` : 'paid step — needs --spend',
      rundownPoints: o.mode === 'dry-run' ? 0 : X_CHECK_CAPS.rundownPointsPerPass,
      rundownWhy: `per-pass TheRundown cap ${X_CHECK_CAPS.rundownPointsPerPass} points`,
    }),
    now: () => o.now,
    log: (line) => o.log(`  ${line}`),
    dry: o.mode === 'dry-run',
  });
  if (sum.claude_usd) o.budget.record(sum.claude_usd);
  for (const k of sum.skipped) o.log(`  skipped: ${k}`);
  for (const e of sum.errors) o.log(`  ✗ ${e}`);
  row.status = !sum.ran ? `not checked: ${sum.skipped[0] ?? sum.errors[0] ?? '?'}`
    : sum.errors.length ? `failed: ${sum.errors[0].slice(0, 80)}`
    : `${sum.read} read · ${sum.fresh} new · ${sum.extracted} extracted · ${sum.loaded_ideas} ideas · ${sum.alerts} alerts${sum.dry ? ' (dry run)' : ''}`;
  row.failed = sum.errors.length > 0;
  row.pending = sum.fresh > sum.extracted;
  if (sum.cursor_to !== sum.cursor_from) o.log(`  cursor ${sum.dry ? 'would move' : '→'} ${sum.cursor_to}`);
  return { row, xCalls: sum.x_calls, spentUsd: sum.claude_usd };
}
