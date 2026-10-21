/**
 * Find new episodes on the channels we follow and push each one through
 * captions → extract → match → load, tracking every step in `ingest_jobs`.
 *
 *   pnpm ingest                       dry run: list what's new and what it would cost (default)
 *   pnpm ingest --run                 do the free steps for real (captions, match, load of
 *                                     shows already extracted); refuse every paid step
 *   pnpm ingest --spend [--max-usd 3] also do the paid steps (Claude extract, Whisper), up to the cap
 *   pnpm ingest --only <videoId>      just this video
 *   pnpm ingest --since 7d            window (default 14d; also 48h, 2w, YYYY-MM-DD)
 *   pnpm ingest --limit 15            how many of each channel's latest videos to look at
 *   pnpm ingest --sources x           only X (or youtube); default both. --only <videoId> skips X.
 *   pnpm ingest --x-daily-usd 10      X extraction stops for the day (US Eastern) once X batches
 *                                     have cost this much; YouTube keeps the run's own cap
 *
 * X sources (x.ts): new posts since each source's cursor are read (X API, no Claude spend),
 * then — with --spend, under the same cap — extracted in one request per account, matched
 * and loaded as X moments. A dry run lists the new posts and their estimated cost.
 *
 * INGEST_ALLOW_SPEND=1 in the environment is the same as --spend.
 *
 * What a dry run touches: yt-dlp (free), Anthropic token counting (free), Supabase reads.
 * It fetches captions into episodes/captions/ and adds their index.tsv / starts.tsv rows,
 * so a later --spend run is ready; it never writes to Supabase, calls TheRundown or spends.
 *
 * Idempotent and resumable: each video's next step comes from what already exists
 * (caption file → out/<id>.bets.json → out/<id>.matched.json → episodes row), and one
 * video failing never stops the others. A video that fails MAX_ATTEMPTS times is marked
 * permanent_failure and skipped until someone clears that flag. A YouTube rate limit (HTTP 429)
 * is not counted: the video is simply tried again next run.
 */
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { Budget, DEFAULT_MAX_USD, etDayStart, xBudget, estimate, makeEstimator, planSpend, readPastRuns, whisperCost, type Estimate, type PastRun } from './budget.ts';
import {
  MAX_ATTEMPTS, failureRecord, airedAt, airedOn, captionStatus, fetchAudio, fetchCaptions, latestJobs, listChannel, localCaptionFile,
  parseSince, scheduledStart, skipReason, videoInfo, writeTsvRows, type CaptionStatus, type JobRow, type Known, type VideoInfo,
} from './discover.ts';
import { Supabase, channelHandle, readSources, wantsTitle, youtubeSource, type YoutubeSource } from './sources.ts';
import { ingestX } from './x.ts';
import { transcribe } from './whisper.ts';

const run = promisify(execFile);

// Keys come from ../.env locally; in GitHub Actions they are already in the environment.
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // no .env — fine when the environment carries the keys
}

const ENGINE = new URL('../', import.meta.url);
const OUT = new URL('../out/', import.meta.url);
const CAPTIONS = new URL('../../episodes/captions/', import.meta.url);

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const opt = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const OPTIONS = new Set(['--spend', '--run', '--dry-run', '--max-usd', '--only', '--since', '--limit', '--sources', '--x-daily-usd']);
for (const a of argv) if (a.startsWith('--') && !OPTIONS.has(a)) throw new Error(`unknown option ${a}`);

const envSpend = process.env.INGEST_ALLOW_SPEND === '1' || process.env.INGEST_ALLOW_SPEND === 'true';
const spend = flag('--spend') || envSpend;
if (spend && flag('--dry-run')) throw new Error('--dry-run and --spend (or INGEST_ALLOW_SPEND) together: pick one');
const mode: 'dry-run' | 'run' | 'spend' = spend ? 'spend' : flag('--run') ? 'run' : 'dry-run';
const maxUsd = opt('--max-usd') !== undefined ? Number(opt('--max-usd')) : DEFAULT_MAX_USD;
const only = opt('--only');
const now = new Date();
const since = parseSince(opt('--since') ?? '14d', now);
const limit = Number(opt('--limit') ?? 15);
const kinds = new Set((opt('--sources') ?? 'youtube,x').split(',').map((k) => k.trim()));
for (const k of kinds) if (k !== 'youtube' && k !== 'x') throw new Error(`--sources: unknown kind ${k} (youtube, x)`);
const budget = new Budget(mode === 'spend', maxUsd);
const xDailyUsd = opt('--x-daily-usd') !== undefined ? Number(opt('--x-daily-usd')) : null;
if (xDailyUsd !== null && !(xDailyUsd >= 0)) throw new Error(`--x-daily-usd must be a non-negative number, got ${opt('--x-daily-usd')}`);
const writes = mode !== 'dry-run';

// ---------------------------------------------------------------------------
// Report rows
// ---------------------------------------------------------------------------

interface Row {
  slug: string;
  id: string;
  title: string;
  aired: string;
  status: string;
  est: Estimate | null;
  /** Counts toward the "to process" total. */
  pending: boolean;
  failed?: boolean;
}
const rows: Row[] = [];
const log = (s: string) => console.log(s);

// ---------------------------------------------------------------------------
// Child steps (the existing CLIs, run exactly as by hand)
// ---------------------------------------------------------------------------

async function node(script: string, args: string[], env: Record<string, string> = {}) {
  try {
    const { stdout } = await run(process.execPath, [script, ...args], {
      cwd: ENGINE.pathname, env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60_000,
    });
    return stdout;
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    const tail = (err.stderr || err.stdout || err.message).trim().split('\n').slice(-6).join(' | ');
    throw new Error(`${script.replace('src/', '')}: ${tail}`.slice(0, 1500));
  }
}

/** `pnpm appearances --only <id>` (free). A failure is logged, never fails the video. */
async function scanAppearances(id: string) {
  try {
    const out = await node('src/appearances.ts', ['--only', id, ...(writes ? [] : ['--dry-run'])]);
    log(indent(out.split('\n').filter((l) => !l.startsWith('appearances ·')).join('\n')));
  } catch (e) {
    log(`  appearances: skipped (${(e as Error).message.slice(0, 160)})`);
  }
}

const indent = (s: string) => s.trim().split('\n').filter(Boolean).map((l) => `    ${l}`).join('\n');

/** extract --dry-run counts tokens with the Anthropic API (free) and prints them. */
const noteArgs = (note: string | null) => (note ? ['--note', note] : []);
async function countInputTokens(file: URL, aired: string, hosts: string[], note: string | null = null): Promise<number> {
  const out = await node('src/extract.ts', [file.pathname, '--aired', aired, '--host', hosts.join(', '), ...noteArgs(note), '--dry-run']);
  const m = out.match(/([\d,]+) input tokens/);
  if (!m) throw new Error(`extract --dry-run printed no token count: ${out.trim().slice(0, 200)}`);
  return Number(m[1].replace(/,/g, ''));
}

// ---------------------------------------------------------------------------
// Supabase state
// ---------------------------------------------------------------------------

const sb = new Supabase(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const JOB_COLS = 'id,external_id,source_url,stage,attempts,permanent_failure,failed_step,error,created_at,input_tokens,output_tokens,cost_usd';

async function readKnown(): Promise<{ known: Known; slugById: Map<string, string>; durationById: Map<string, number>; dbRuns: PastRun[] }> {
  const eps = await sb.get<{ external_id: string; started_at: string; duration_sec: number | null; handicappers: { slug: string } | null }[]>(
    'episodes?select=external_id,started_at,duration_sec,handicappers(slug)',
  );
  const jobs = await sb.get<(JobRow & { input_tokens: number | null; output_tokens: number | null; cost_usd: number | null })[]>(
    `ingest_jobs?select=${JOB_COLS}&source_kind=eq.youtube&order=created_at.desc&limit=2000`,
  );
  const slugById = new Map(eps.flatMap((e) => (e.handicappers ? [[e.external_id, e.handicappers.slug] as const] : [])));
  const durationById = new Map(eps.flatMap((e) => (e.duration_sec ? [[e.external_id, e.duration_sec] as const] : [])));
  const latest = latestJobs(jobs);
  const dbRuns: PastRun[] = [...latest.values()].flatMap((j) => {
    const r = j as (typeof jobs)[number];
    return r.input_tokens && r.output_tokens && r.external_id
      ? [{ videoId: r.external_id, slug: slugById.get(r.external_id) ?? null, inputTokens: r.input_tokens, outputTokens: r.output_tokens, costUsd: Number(r.cost_usd ?? 0), durationSec: durationById.get(r.external_id) ?? null }]
      : [];
  });
  return { known: { loaded: new Map(eps.map((e) => [e.external_id, e.started_at])), jobs: latest }, slugById, durationById, dbRuns };
}

/** Create this video's job row, or update the one it already has. Dry runs write nothing. */
async function upsertJob(src: YoutubeSource, v: VideoInfo, aired: string, patch: Record<string, unknown>, existingId: string | null): Promise<string | null> {
  if (!writes) return existingId;
  if (existingId) {
    await sb.rest('PATCH', `ingest_jobs?id=eq.${existingId}`, patch);
    return existingId;
  }
  const [row] = await sb.rest<{ id: string }[]>('POST', 'ingest_jobs?select=id', [{
    source_kind: 'youtube', handicapper_id: src.handicapperId, source_url: `https://www.youtube.com/watch?v=${v.id}`,
    external_id: v.id, title: v.title, aired_on: aired, stage: 'queued', ...patch,
  }], 'return=representation');
  return row.id;
}

async function patchJob(id: string | null, patch: Record<string, unknown>) {
  if (writes && id) await sb.rest('PATCH', `ingest_jobs?id=eq.${id}`, patch);
}

// ---------------------------------------------------------------------------
// One video
// ---------------------------------------------------------------------------

interface Candidate { src: YoutubeSource; v: VideoInfo; infoPath: URL; job?: JobRow }

async function processVideo(c: Candidate, est: ReturnType<typeof makeEstimator>, failed: { n: number }) {
  const { src, v } = c;
  const at = airedAt(v);
  const aired = at ? airedOn(at) : (v.uploadDate ?? '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const row: Row = { slug: src.slug, id: v.id, title: v.title, aired, status: '', est: null, pending: true };
  rows.push(row);
  const bets = new URL(`${v.id}.bets.json`, OUT);
  const matched = new URL(`${v.id}.matched.json`, OUT);
  const retry = c.job?.stage === 'failed' ? ` (retry ${c.job.attempts + 1}/${MAX_ATTEMPTS})` : '';
  let jobId: string | null = c.job?.id ?? null;
  let step = 'captions';
  let spentHere = 0;
  log(`\n▸ ${src.slug} ${v.id} · ${aired} · ${v.title}${retry}`);

  try {
    // index.tsv / starts.tsv rows: extract reads the title, load reads the start time.
    writeTsvRows(CAPTIONS, v);
    jobId = await upsertJob(src, v, aired, { title: v.title, aired_on: aired }, jobId);

    // 1. Transcript
    let file = localCaptionFile(CAPTIONS, v.id);
    let status: CaptionStatus = captionStatus(v, !!file, now, src.whisperAfterMin);
    if (status === 'available') {
      file = await fetchCaptions(c.infoPath, CAPTIONS, v.id);
      status = file ? 'local' : 'needs_whisper';
      log(file ? `  captions fetched → episodes/captions/${file.pathname.split('/').pop()}` : '  captions listed but none downloaded');
    }
    // Who's on the show, or talked about (free): right after captions, so every new stream is
    // scanned. Before the first load there's no episode row to attach clips to yet; the scan
    // after the load (step 7) writes them.
    if (file) await scanAppearances(v.id);
    const haveBets = existsSync(bets);
    if (status === 'waiting_for_captions' && !haveBets) {
      row.status = v.liveStatus === 'is_live' ? 'live now — waiting for captions' : 'waiting for captions';
      row.pending = false;
      // What it should cost once captions arrive (from its length; no transcript to count yet).
      row.est = estimate(est, src.slug, { inputTokens: null, needsWhisper: false, durationSec: v.duration });
      await patchJob(jobId, { stage: 'waiting_for_captions', error: null, est_cost_usd: Number(row.est.totalUsd.toFixed(4)) });
      log(`  ${row.status}`);
      return;
    }

    // 2. Estimate the paid steps still to do.
    let inputTokens: number | null = null;
    if (!haveBets && file) {
      try {
        inputTokens = await countInputTokens(file, aired, src.hosts, src.extractNote);
      } catch (e) {
        log(`  token count unavailable (${(e as Error).message.slice(0, 120)}) — estimating from duration; confidence lower`);
      }
    }
    const needsWhisper = status === 'needs_whisper' && !haveBets;
    row.est = haveBets ? null : estimate(est, src.slug, { inputTokens, needsWhisper, durationSec: v.duration });
    const estUsd = row.est?.totalUsd ?? 0;
    await patchJob(jobId, { est_cost_usd: Number(estUsd.toFixed(4)) });

    if (mode === 'dry-run') {
      row.status = haveBets ? (existsSync(matched) ? 'extracted+matched — would load' : 'extracted — would match+load') : needsWhisper ? 'needs whisper (paid)' : 'captions ready';
      return;
    }

    // 3. Whisper (paid)
    if (needsWhisper) {
      const ok = budget.check(estUsd);
      if (!ok.ok) {
        row.status = `needs whisper — ${ok.reason}`;
        await patchJob(jobId, { stage: 'needs_whisper', error: null });
        log(`  ${row.status}`);
        return;
      }
      step = 'transcribing';
      await patchJob(jobId, { stage: 'transcribing' });
      const work = new URL(`file://${mkdtempSync(join(tmpdir(), `whisper-${v.id}-`))}/`);
      try {
        const audio = await fetchAudio(v.id, work);
        log(`  audio ${(statSync(audio).size / 1e6).toFixed(1)} MB → Whisper`);
        const t = await transcribe(audio, new URL(`${v.id}.whisper.json3`, CAPTIONS), work);
        const cost = whisperCost(t.minutes * 60);
        budget.record(cost);
        spentHere += cost;
        file = t.file;
        log(`  transcribed ${t.minutes} min · ~$${cost.toFixed(3)}`);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    }

    // 4. Extract (paid)
    if (!existsSync(bets)) {
      if (!file) throw new Error('no transcript file');
      const claudeEst = row.est?.claudeUsd ?? 0;
      const ok = budget.check(claudeEst);
      if (!ok.ok) {
        row.status = `captions ready — ${ok.reason}`;
        await patchJob(jobId, { stage: 'queued', error: null, cost_usd: spentHere || null });
        log(`  ${row.status}`);
        return;
      }
      step = 'extracting';
      await patchJob(jobId, { stage: 'extracting' });
      log(indent(await node('src/extract.ts', [file.pathname, '--aired', aired, '--host', src.hosts.join(', '), ...noteArgs(src.extractNote)])));
      const usage = (JSON.parse(readFileSync(bets, 'utf8')) as { usage?: { input_tokens?: number; output_tokens?: number; cost_usd?: number } }).usage ?? {};
      budget.record(usage.cost_usd ?? 0);
      spentHere += usage.cost_usd ?? 0;
      await patchJob(jobId, { input_tokens: usage.input_tokens ?? null, output_tokens: usage.output_tokens ?? null, cost_usd: Number(spentHere.toFixed(4)) });
    }

    // 5. Match (TheRundown, free) — redo if extract is newer than the last match.
    if (!existsSync(matched) || statSync(matched).mtimeMs < statSync(bets).mtimeMs) {
      step = 'matching';
      await patchJob(jobId, { stage: 'matching' });
      const out = await node('src/match.ts', [bets.pathname]);
      log(`  ${out.trim().split('\n').at(-1)}`);
    }

    // 6. Load (Supabase). load.ts marks this job done.
    step = 'loading';
    await patchJob(jobId, { stage: 'loading' });
    const out = await node('src/load.ts', [bets.pathname], jobId ? { INGEST_JOB_ID: jobId } : {});
    log(indent(out));
    if (spentHere) await patchJob(jobId, { cost_usd: Number(spentHere.toFixed(4)) });
    // 7. Appearances again, now that the episode (and any bet credited to a guest) is stored.
    await scanAppearances(v.id);
    row.status = 'loaded ✓';
    row.pending = false;
  } catch (e) {
    failed.n++;
    const msg = (e as Error).message;
    const { attempts, permanent, rateLimited } = failureRecord(c.job?.attempts ?? 0, msg);
    row.status = rateLimited ? `rate-limited by YouTube at ${step} — retry next run` : `failed at ${step}: ${msg.slice(0, 80)}`;
    row.failed = true;
    log(`  ✗ ${step}: ${msg}`);
    if (writes && jobId) {
      await patchJob(jobId, {
        stage: 'failed', failed_step: step, attempts, permanent_failure: permanent, error: msg.slice(0, 2000),
        ...(spentHere ? { cost_usd: Number(spentHere.toFixed(4)) } : {}),
      }).catch((e2) => log(`  (could not record the failure: ${(e2 as Error).message})`));
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

log(`ingest · ${mode}${mode === 'spend' ? ` · cap $${maxUsd.toFixed(2)}` : ''} · since ${since.toISOString().slice(0, 16)}Z${only ? ` · only ${only}` : ''}`);

const sources = await readSources(sb);
const failed = { n: 0 };

// X first: posts are short (cents to extract) and their games are usually soon.
let xCalls = 0;
if (kinds.has('x') && !only) {
  // The day's X spend so far (what each X batch cost when it was extracted).
  const spentToday = xDailyUsd === null ? 0
    : (await sb.rest<{ cost_usd: number | null }[]>('GET', `ingest_jobs?select=cost_usd&source_kind=eq.x&created_at=gte.${encodeURIComponent(etDayStart(now))}`, undefined, 'return=representation'))
      .reduce((n, j) => n + (j.cost_usd ?? 0), 0);
  const xb = xBudget(budget, xDailyUsd, spentToday);
  if (xDailyUsd !== null) log(`X today: $${spentToday.toFixed(2)} of $${xDailyUsd.toFixed(2)} a day · this run up to $${xb.maxUsd.toFixed(2)}`);
  const x = await ingestX({
    sb, mode, budget: xb, since, now, log,
    runMatch: (file) => node('src/match.ts', [file]),
  });
  budget.record(xb.spent);
  rows.push(...x.rows);
  xCalls = x.xCalls;
  failed.n += x.failed;
} else if (sources.some((s) => s.kind === 'x')) log(`skipped: X sources (${only ? '--only' : '--sources'})`);

const youtube = kinds.has('youtube') ? sources.filter((s) => s.kind === 'youtube').map(youtubeSource) : [];
for (const s of youtube) for (const n of s.notes) log(`note: ${s.slug} — ${n}`);

const { known, slugById, durationById, dbRuns } = await readKnown();
const fileRuns = readPastRuns(OUT, (id) => slugById.get(id) ?? null, (id) => durationById.get(id) ?? null);
const fileIds = new Set(fileRuns.map((r) => r.videoId));
const est = makeEstimator([...fileRuns, ...dbRuns.filter((r) => !fileIds.has(r.videoId))]);

const infoDir = mkdtempSync(join(tmpdir(), 'ingest-info-'));
const candidates: Candidate[] = [];

for (const src of youtube) {
  // Every tab the show is followed on (Videos and Streams for some), one list, no repeats.
  const entries: Awaited<ReturnType<typeof listChannel>> = [];
  for (const url of src.listUrls) {
    try {
      const got = await listChannel(url, limit);
      for (const e of got) if (!entries.some((x) => x.id === e.id)) entries.push(e);
      log(`${src.slug}: ${got.length} latest on ${url}`);
    } catch (e) {
      failed.n++;
      log(`✗ ${src.slug}: could not list ${url}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  if (!entries.length) continue;
  for (const e of entries) {
    if (only && e.id !== only) continue;
    if (!only && !wantsTitle(src, e.title ?? '')) continue;
    const skip = only ? (known.loaded.has(e.id) ? 'loaded' : null) : skipReason(e, since, known);
    if (skip === 'too old') continue;
    if (skip) {
      const started = known.loaded.get(e.id);
      rows.push({ slug: src.slug, id: e.id, title: e.title, aired: started ? airedOn(Date.parse(started) / 1000) : '', status: `${skip} — skip`, est: null, pending: false });
      continue;
    }
    try {
      const infoPath = pathToFileURL(join(infoDir, `${e.id}.info.json`));
      const v = await videoInfo(e.id, infoPath);
      const at = airedAt(v);
      if (!only && at && at * 1000 < since.getTime()) continue;
      candidates.push({ src, v, infoPath, job: known.jobs.get(e.id) });
    } catch (err) {
      // A scheduled stream isn't up yet: list it, don't count it as a failure (it's tried next run).
      const when = scheduledStart((err as Error).message);
      if (when) {
        rows.push({ slug: src.slug, id: e.id, title: e.title, aired: '', status: `scheduled — starts ${when}`, est: null, pending: false });
        continue;
      }
      failed.n++;
      rows.push({ slug: src.slug, id: e.id, title: e.title, aired: '', status: `failed at metadata: ${(err as Error).message.slice(0, 60)}`, est: null, pending: false, failed: true });
    }
  }
}

// --only for a video that is not among the latest listed: look it up directly.
if (only && !rows.some((r) => r.id === only) && !candidates.some((c) => c.v.id === only)) {
  const infoPath = pathToFileURL(join(infoDir, `${only}.info.json`));
  const v = await videoInfo(only, infoPath);
  const src = youtube.find((s) => channelHandle(s.url) === v.uploaderId);
  if (!src) throw new Error(`${only} is on ${v.channel} (${v.uploaderId}), which is not a followed channel`);
  if (known.loaded.has(only)) rows.push({ slug: src.slug, id: only, title: v.title, aired: '', status: 'loaded — skip', est: null, pending: false });
  else candidates.push({ src, v, infoPath, job: known.jobs.get(only) });
}

// Oldest first, so a backlog is cleared in air order and the cap falls on the newest.
candidates.sort((a, b) => (airedAt(a.v) ?? 0) - (airedAt(b.v) ?? 0));
for (const c of candidates) await processVideo(c, est, failed);
rmSync(infoDir, { recursive: true, force: true });

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

rows.sort((a, b) => a.slug.localeCompare(b.slug) || a.aired.localeCompare(b.aired));
const usd = (n: number) => `$${n.toFixed(2)}`;
const tok = (n: number) => `${(n / 1000).toFixed(1)}k`;
const table = rows.map((r) => [
  r.slug, r.id, r.title.length > 46 ? `${r.title.slice(0, 45)}…` : r.title, r.aired || '—', r.status,
  r.est ? `${tok(r.est.inputTokens)} / ${tok(r.est.outputTokens)}` : '—',
  r.est ? usd(r.est.totalUsd) + (r.est.whisperUsd ? ' (incl. whisper)' : '') : '—',
]);
const head = ['channel', 'video', 'title', 'aired', 'status', 'est. tokens in/out', 'est. $'];
const widths = head.map((h, i) => Math.max(h.length, ...table.map((r) => r[i].length)));
const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
const pending = rows.filter((r) => r.pending && r.est);
const pendingUsd = pending.reduce((a, r) => a + r.est!.totalUsd, 0);
const basis = [...new Set(rows.filter((r) => r.est && !r.id.startsWith('x:')).map((r) => `${r.slug}: ${est.basis(r.slug)}`))];
if (rows.some((r) => r.est && r.id.startsWith('x:'))) basis.push('X posts: past X batches (ingest_jobs) or, with none yet, output ≈ input (min 4k)');

log(`\n${line(head)}\n${widths.map((w) => '─'.repeat(w)).join('  ')}`);
for (const r of table) log(line(r));
if (kinds.has('x') && !only) log(`\nX API: ${xCalls} call${xCalls === 1 ? '' : 's'} this run`);
log(`\n${pending.length} episode${pending.length === 1 ? '' : 's'} / X batch${pending.length === 1 ? '' : 'es'} to process · estimated ${usd(pendingUsd)} (claude-opus-5-5 at $4 / $20 per MTok${pending.some((r) => r.est!.whisperUsd) ? ', Whisper $0.006/min' : ''})`);
const waiting = rows.filter((r) => !r.pending && r.est && !r.id.startsWith('x:'));
if (waiting.length) log(`${waiting.length} waiting for captions · ~${usd(waiting.reduce((a, r) => a + r.est!.totalUsd, 0))} once they arrive (estimated from duration)`);
for (const b of basis) log(`  output tokens estimated from ${b}`);
if (mode === 'spend') log(`spent this run: ${usd(budget.spent)} of ${usd(maxUsd)} cap`);
if (mode === 'dry-run' && pending.length) {
  // Same order the real run uses (oldest first): what one --spend run at this cap would take.
  const plan = planSpend([...pending].sort((a, b) => a.aired.localeCompare(b.aired)).map((r) => ({ id: r.id, estUsd: r.est!.totalUsd })), maxUsd);
  log(`at the ${usd(maxUsd)} cap one --spend run would take ${plan.fits.length} (${usd(plan.totalUsd)})${plan.deferred.length ? ` and leave ${plan.deferred.length} for the next run` : ''}`);
}
if (mode === 'dry-run' && pending.length) log(`dry run — nothing spent. To process: pnpm ingest --spend --max-usd ${Math.max(DEFAULT_MAX_USD, Math.ceil(pendingUsd)).toFixed(2)}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [
    `### Ingest · ${mode}${mode === 'spend' ? ` · cap ${usd(maxUsd)} · spent ${usd(budget.spent)}` : ''}`,
    '',
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...table.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`),
    '',
    `**${pending.length} to process · estimated ${usd(pendingUsd)}**${waiting.length ? ` · ${waiting.length} waiting for captions` : ''}`,
    ...basis.map((b) => `- output tokens estimated from ${b}`),
    '',
  ].join('\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

process.exitCode = failed.n ? 1 : 0;
