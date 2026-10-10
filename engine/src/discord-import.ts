/**
 * Discord picks captured by ROAR Capture (the menu-bar app in mac/RoarCapture) → Supabase.
 *
 *   pnpm discord-import                 # free steps for real: sync captured rows, load stored extractions
 *   pnpm discord-import --dry-run       # what it would do and cost; writes nothing (token count is free)
 *   pnpm discord-import --spend         # also extract new messages with Claude, up to --max-usd (default $0.50)
 *   pnpm discord-import --db <file>     # another SQLite file (default: the app's messages.sqlite)
 *   pnpm discord-import --since 3d      # window on captured_at (default 14d)
 *   pnpm discord-import --cutoff 2026-09-28  # never anything captured before this date (US Eastern; default DISCORD_CUTOFF)
 *   pnpm discord-import --host <slug>   # file unmapped authors' bets under this handicapper (as guests)
 *   pnpm discord-import --include-test  # also ROAR Capture's own test notifications (never by default)
 *
 *   read      the app's SQLite, read-only. Rows from configured channels only (discord-sources.ts).
 *   sync      upsert into captured_messages (hash unique; service role only).
 *   extract   (paid, --spend) one Claude request for all new messages — x.ts's short-post
 *             extraction: same model, settings and bet schema, a message id in place of a post id.
 *             The extraction is stored on each captured_messages row, so it is never paid twice.
 *   match     match.ts on the batch (TheRundown).
 *   load      one moment per message that names a bet (source_kind 'discord', external_id
 *             'discord:<hash>', source_label '#channel'), its ideas through load.ts's plan.
 *             Attribution: discord-sources.ts (mapped author → own; else the channel's host with
 *             the author as a guest; no host → status needs_mapping). Always needs_review.
 *
 * Paid calls go through ingest's Budget: never without --spend, never over --max-usd.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import Anthropic from '@anthropic-ai/sdk';
import { Budget } from './budget.ts';
import { parseSince } from './discover.ts';
import { DISCORD_CUTOFF, attributionFor, channelFor, type Attribution, type DiscordChannel } from './discord-sources.ts';
import { callClaude, countInputTokens } from './extract.ts';
import {
  applyInMemory, applyPlan, buildDesired, describePlan, dropBadBets, planChanges, planLoad, readExisting,
  type Bet, type BetsFile, type Existing, type MatchedFile, type MomentRow,
} from './load.ts';
import { Supabase } from './sources.ts';
import { X_SCHEMA, asPlanned, etDate, etStamp, xEstimate, type ExtractOut } from './x.ts';

export const DEFAULT_DB = `${homedir()}/Library/Application Support/ROAR Capture/messages.sqlite`;
export const DISCORD_MAX_USD = 0.5;
export const MAX_ATTEMPTS = 3;
/** Messages sent to Claude in one request. */
export const MAX_BATCH = 60;
const TEST_APP = 'app.roarbet.capture';
const OUT = new URL('../out/discord/', import.meta.url);

// ---------------------------------------------------------------------------
// The app's database
// ---------------------------------------------------------------------------

/** One row of ROAR Capture's `messages` table (see mac/RoarCapture MessageStore.swift). */
export interface LocalMessage {
  id: number;
  captured_at: string;
  delivered_at: string | null;
  source: 'A' | 'B';
  app: string;
  server: string | null;
  channel: string | null;
  author: string | null;
  title: string;
  body: string;
  raw: string;
  hash: string;
}

/** Rows captured since `since`, read-only (the app may be writing; WAL lets both run). */
export function readLocal(path: string, since: Date): LocalMessage[] {
  if (!existsSync(path)) throw new Error(`${path} does not exist — is ROAR Capture installed and has it captured anything?`);
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const cols = new Set((db.prepare('pragma table_info(messages)').all() as { name: string }[]).map((c) => c.name));
    for (const c of ['captured_at', 'app', 'channel', 'author', 'title', 'body', 'hash']) {
      if (!cols.has(c)) throw new Error(`${path}: table messages has no ${c} column — not a ROAR Capture database?`);
    }
    return db.prepare('select id, captured_at, delivered_at, source, app, server, channel, author, title, body, raw, hash from messages where captured_at >= ? order by captured_at, id')
      .all(since.toISOString()) as unknown as LocalMessage[];
  } finally {
    db.close();
  }
}

export const isTest = (m: LocalMessage) => m.app === TEST_APP || /"test"\s*:\s*"true"/.test(m.raw ?? '');

export interface Selected { msg: LocalMessage; ch: DiscordChannel }

/** Keep configured channels; drop test notifications unless asked. */
export function selectMessages(rows: LocalMessage[], opts: { includeTest?: boolean; channels?: DiscordChannel[] } = {}) {
  const kept: Selected[] = [];
  let test = 0;
  let otherChannel = 0;
  for (const m of rows) {
    if (isTest(m) && !opts.includeTest) { test++; continue; }
    const ch = channelFor(m, opts.channels);
    if (!ch) { otherChannel++; continue; }
    kept.push({ msg: m, ch });
  }
  return { kept, test, otherChannel };
}

// ---------------------------------------------------------------------------
// Extraction (x.ts's short-post mode, for Discord messages)
// ---------------------------------------------------------------------------

export const DISCORD_SYSTEM = `You read messages posted in a sports-betting Discord channel and extract every bet they name, so the bets can be tracked and priced.

The messages were captured from the reader's macOS notifications: each is <message id="…" author="…" channel="#…" server="…" at="…"> … </message>. Text can be cut short, and images (bet-slip screenshots) are never included.

Rules:
- A bet is a specific wager the author says they made, are making, or recommend: a side, total, moneyline, prop, teaser or parlay. Messages with no bet (chat, reactions, results, promos, questions) produce nothing. A prediction without a wager is not a bet.
- attribution: "own" = the author's bet, with who = the author exactly as given in author="…"; "guest" = a bet the message credits to someone else (name them in "who"); "lean" = an opinion toward a side or total that stops short of a bet.
- Units ("2u") are stake size, not part of the bet. "Bet link: https://…" lines are links to a bet slip; the link itself names no bet.
- Never invent numbers. stated_line and stated_price come only from the message; use null when not given.
- Spreads carry their sign from the bettor's side (dog +, favorite -). Totals and props use the plain number.
- Teasers: one bet with a leg per team, each leg's stated_line as teased; teaser_points if said or clearly implied. Parlays: one bet with a leg per selection.
- Teams: give full names. Work out home/away from the message; if it isn't said, use your knowledge of the schedule and say so in notes.
- game_date: resolve "tonight", "Sunday", "SNF", "TNF" etc. against the message's own date (US Eastern).
- A message's sport="…" is the channel's sport, a hint only: use the sport the message is about (NBA/WNBA: pick the right league). Sports outside the schema (soccer, tennis, …) produce nothing.
- post_id is the id of the message the bet is in. quote is copied from that message. reasons are short paraphrases of any why it gives, with t null; empty if none.
- Output one entry per bet; a message may name several. Do not merge different bets; do not repeat the same bet.
- When a message's words point to a pick that is only in its slip image or only behind its link ("tail this 👇", "my card", "POTD" with nothing else), put it in image_checks with why, and do not guess the bet.`;

export const msgId = (m: LocalMessage) => m.hash.slice(0, 12);

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function messagesPrompt(sel: Selected[], readAt: Date): string {
  const blocks = sel.map(({ msg, ch }) => {
    const at = msg.delivered_at ?? msg.captured_at;
    return `<message id="${msgId(msg)}" author="${attr(msg.author ?? 'unknown')}" channel="#${attr(msg.channel ?? ch.label)}" server="${attr(msg.server ?? 'unknown')}" at="${etStamp(at)}"${ch.sport ? ` sport="${ch.sport}"` : ''}>\n${msg.body || '(no text)'}\n</message>`;
  });
  return `Read on: ${etStamp(readAt.toISOString())}\n\nMessages, oldest first:\n\n${blocks.join('\n\n')}`;
}

export type MessageBet = Bet & { post_id: string };

/** Model output → bets per message hash (t 0, reasons without t). Bets tied to unknown ids are dropped. */
export function betsByMessage(out: ExtractOut, sel: Selected[], log: (s: string) => void = () => {}) {
  const byId = new Map(sel.map((s) => [msgId(s.msg), s.msg.hash]));
  const bets = new Map<string, MessageBet[]>(sel.map((s) => [s.msg.hash, []]));
  for (const b of out.bets) {
    const hash = byId.get(b.post_id);
    if (!hash) { log(`  dropped a bet tied to message ${b.post_id}, which is not in this batch`); continue; }
    bets.get(hash)!.push({ ...b, t: 0, reasons: (b.reasons ?? []).map((r) => ({ text: r.text, t: null })) } as MessageBet);
  }
  const checks = new Map<string, string>();
  for (const c of out.image_checks ?? []) {
    const hash = byId.get(c.post_id);
    if (hash) checks.set(hash, c.why);
  }
  return { bets, checks };
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

export interface Stored {
  id: string; hash: string; status: string; attempts: number; bets: MessageBet[] | null; matched: MatchedFile['bets'] | null;
  moment_id: string | null; author: string | null; channel: string | null; server: string | null; body: string;
  captured_at: string; delivered_at: string | null;
}

export const momentExternalId = (hash: string) => `discord:${hash}`;
export const postedAt = (m: { delivered_at: string | null; captured_at: string }) => m.delivered_at ?? m.captured_at;

/**
 * One message's desired state as load.ts sees it. Mapped authors' bets are the handicapper's own. Unmapped authors are the host's guests and always need review.
 */
export function planMessage(
  s: Stored, a: Exclude<Attribution, { kind: 'unmapped' }>, ctx: { handicapperId: string; name: string; byName: Map<string, string> },
  existing: Existing, opts: { newId?: () => string; now?: string } = {},
) {
  const bets = (s.bets ?? []).map((raw): Bet => {
    // A message has no timeline: every bet (and reason) is at t 0 / null, whatever was stored.
    const b = { ...raw, t: 0, reasons: (raw.reasons ?? []).map((r) => ({ text: r.text, t: null })) };
    if (a.kind === 'mapped') return { ...b, who: b.attribution === 'guest' ? b.who : ctx.name, attribution: b.attribution };
    return { ...b, who: b.attribution === 'guest' ? b.who : a.guestName, attribution: b.attribution === 'lean' ? 'lean' : 'guest' };
  });
  const all: BetsFile = { source: { title: `#${s.channel ?? '?'} on Discord`, videoUrl: `discord:#${s.channel ?? '?'}`, videoId: s.hash, aired: etDate(postedAt(s)) }, bets };
  const allMatched: MatchedFile = { bets: (s.matched ?? []).map((m, i) => ({ ...m, t: 0, reasons: bets[i]?.reasons ?? [], who: bets[i]?.who ?? m.who, attribution: bets[i]?.attribution ?? m.attribution })) };
  // A bet that can't load (a leg with no team and no game found) is skipped; the rest load.
  let input = all;
  let matched = allMatched;
  let skipped: ReturnType<typeof dropBadBets>['skipped'] = [];
  if (bets.length) {
    try {
      ({ input, matched, skipped } = dropBadBets(all, allMatched));
    } catch (e) {
      throw new Error(`message ${s.hash.slice(0, 12)}: ${(e as Error).message}`);
    }
  }
  const desired = buildDesired(input, matched, { handicapperId: ctx.handicapperId, hosts: a.kind === 'mapped' ? [ctx.name] : [], byName: ctx.byName, startedAt: new Date(postedAt(s)), now: opts.now });
  desired.moments = desired.moments.map((m) => ({ ...m, text: s.body || m.text }));
  // Discord captures are read off notifications (possibly cut short): a person confirms every one.
  for (const d of desired.ideas) d.idea.review_status = 'needs_review';
  const plan = planLoad(asPlanned(existing), desired, { episodeId: '', newId: opts.newId });
  return { plan, desired, skipped };
}

/** Stored, not-yet-loaded messages with a leg TheRundown didn't place (match again: the matcher may know more now). */
export const needsRematch = (s: Pick<Stored, 'status' | 'bets' | 'matched'>) =>
  ['extracted', 'needs_mapping', 'failed'].includes(s.status) && !!s.bets?.length &&
  (!s.matched?.length || s.matched.some((b) => b.legs.some((l) => l.match === 'unmatched')));

/** A cautious TheRundown estimate for matching these legs: ~250 per prop/market call, ~80 per sport-day listing. */
export function rematchEstimate(bets: MessageBet[]) {
  const legs = bets.flatMap((b) => b.legs);
  const days = new Set(legs.map((l) => `${l.sport}:${l.game_date}`));
  return legs.length * 250 + days.size * 80;
}

/** The row a new Discord moment is inserted as. */
export const discordMomentRow = (s: Pick<Stored, 'hash' | 'channel'>) => (m: MomentRow) => ({
  id: m.id, handicapper_id: m.handicapper_id, source_kind: 'discord', episode_id: null, t_seconds: null, post_url: null,
  external_id: momentExternalId(s.hash), posted_at: m.posted_at, text: m.text, source_label: s.channel ? `#${s.channel}` : null,
});

const emptyExisting = (): Existing => ({ moments: [], ideas: [], legs: [], reasons: [], snapshots: [], log: [], takes: {}, notifications: {}, momentReplies: {}, momentReactions: {}, saves: {} });

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const run = promisify(execFile);
const usd = (n: number) => `$${n.toFixed(n < 0.1 ? 4 : 2)}`;

async function main() {
  try {
    process.loadEnvFile(new URL('../../.env', import.meta.url));
  } catch {
    // keys may come from the environment
  }
  const argv = process.argv.slice(2);
  const OPTIONS = new Set(['--dry-run', '--spend', '--max-usd', '--max-datapoints', '--db', '--since', '--cutoff', '--host', '--include-test']);
  for (const a of argv) if (a.startsWith('--') && !OPTIONS.has(a)) throw new Error(`unknown option ${a}`);
  const flag = (n: string) => argv.includes(n);
  const opt = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  const dry = flag('--dry-run');
  const spend = flag('--spend');
  if (dry && spend) throw new Error('--dry-run and --spend together: pick one');
  const maxUsd = opt('--max-usd') !== undefined ? Number(opt('--max-usd')) : DISCORD_MAX_USD;
  const budget = new Budget(spend, maxUsd);
  const now = new Date();
  const cutoff = cutoffDate(opt('--cutoff') ?? DISCORD_CUTOFF);
  const window = parseSince(opt('--since') ?? '14d', now);
  const since = window > cutoff ? window : cutoff;
  const dbPath = opt('--db') ?? DEFAULT_DB;
  const hostOverride = opt('--host') ?? null;
  const log = (s: string) => console.log(s);
  const mode = dry ? 'dry run — writes nothing' : spend ? `spend (cap ${usd(maxUsd)})` : 'free steps only (no Claude; --spend to extract)';
  log(`discord-import · ${mode} · ${dbPath} · since ${since.toISOString().slice(0, 16)}Z (window ${opt('--since') ?? '14d'}, cutoff ${opt('--cutoff') ?? DISCORD_CUTOFF})`);

  // 1. Read
  const local = readLocal(dbPath, since);
  const { kept, test, otherChannel } = selectMessages(local, { includeTest: flag('--include-test') });
  log(`read ${local.length} captured row(s): ${kept.length} in configured channels · ${otherChannel} other channel(s) · ${test} test notification(s) skipped`);
  // The raw author strings, so the owner can confirm the mapping in discord-sources.ts.
  const authors = new Map<string, { n: number; sel: Selected }>();
  for (const k of kept) {
    const key = JSON.stringify([k.msg.author, k.msg.channel, k.msg.server]);
    authors.set(key, { n: (authors.get(key)?.n ?? 0) + 1, sel: k });
  }
  for (const { n, sel } of authors.values()) {
    const a = attributionFor(sel.ch, sel.msg.author, hostOverride);
    log(`  author ${JSON.stringify(sel.msg.author)} in #${sel.msg.channel} (${sel.msg.server ?? '?'}) × ${n} → ${a.kind === 'mapped' ? `${a.slug} (own)` : a.kind === 'guest' ? `guest of ${a.hostSlug}` : 'unmapped'}`);
  }
  if (!kept.length) return;

  const sb = new Supabase(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const SELECT = 'id,hash,status,attempts,bets,matched,moment_id,author,channel,server,body,captured_at,delivered_at';
  const fetchStored = async () => {
    const out = new Map<string, Stored>();
    for (let i = 0; i < kept.length; i += 100) {
      const hashes = kept.slice(i, i + 100).map((k) => k.msg.hash);
      for (const r of await sb.get<Stored[]>(`captured_messages?hash=in.(${hashes.join(',')})&select=${SELECT}`)) out.set(r.hash, r);
    }
    return out;
  };

  // 2. Sync
  let stored = await fetchStored();
  const fresh = kept.filter((k) => !stored.has(k.msg.hash));
  log(`captured_messages: ${stored.size} already synced · ${fresh.length} new`);
  if (fresh.length && !dry) {
    const rows = fresh.map(({ msg }) => ({
      hash: msg.hash, local_id: msg.id, captured_at: msg.captured_at, delivered_at: msg.delivered_at, capture_source: msg.source, app: msg.app,
      server: msg.server, channel: msg.channel, author: msg.author, title: msg.title, body: msg.body, raw: safeJson(msg.raw), status: 'new',
    }));
    await sb.rest('POST', 'captured_messages?on_conflict=hash', rows, 'resolution=ignore-duplicates,return=minimal');
    stored = await fetchStored();
    log(`  synced ${fresh.length} row(s)`);
  }

  // 3. Extract (paid)
  const toExtract = kept.filter((k) => {
    const s = stored.get(k.msg.hash);
    return !s || s.status === 'new' || (s.status === 'failed' && s.bets === null && s.attempts < MAX_ATTEMPTS);
  }).slice(0, MAX_BATCH);
  let spent = 0;
  let batchFile: URL | null = null;
  if (toExtract.length) {
    const client = new Anthropic();
    const user = messagesPrompt(toExtract, now);
    for (const k of toExtract) log(`    ${etStamp(postedAt(k.msg)).slice(5, 16)} #${k.msg.channel} · ${k.msg.author ?? '?'} · ${k.msg.body.replace(/\s+/g, ' ').slice(0, 90)}`);
    let inputTokens: number;
    try {
      inputTokens = await countInputTokens(client, DISCORD_SYSTEM, user, X_SCHEMA);
    } catch (e) {
      inputTokens = Math.round((user.length + DISCORD_SYSTEM.length) / 3) + 1500;
      log(`  token count unavailable (${(e as Error).message.slice(0, 100)}) — estimated from length; confidence lower`);
    }
    const jobs = await sb.get<{ input_tokens: number | null; output_tokens: number | null }[]>('ingest_jobs?source_kind=eq.discord&select=input_tokens,output_tokens&order=created_at.desc&limit=50');
    const past = jobs.flatMap((j) => (j.input_tokens && j.output_tokens ? [{ input: j.input_tokens, output: j.output_tokens }] : []));
    const est = xEstimate(inputTokens, past);
    log(`extract ${toExtract.length} message(s): ${inputTokens.toLocaleString()} input tokens (counted) · ~${est.outputTokens.toLocaleString()} output (estimate) · ~${usd(est.totalUsd)}`);
    const ok = budget.check(est.claudeUsd);
    if (dry || !ok.ok) {
      log(`  not extracted: ${dry ? 'dry run' : ok.ok ? '' : ok.reason}`);
    } else {
      const r = await callClaude<ExtractOut>(client, DISCORD_SYSTEM, user, X_SCHEMA);
      budget.record(r.cost);
      spent += r.cost;
      const { bets, checks } = betsByMessage(r.parsed, toExtract, log);
      const batch = `discord-${now.toISOString().replace(/[:.]/g, '-')}`;
      log(`  extracted ${[...bets.values()].reduce((n, b) => n + b.length, 0)} bet(s) in ${[...bets.values()].filter((b) => b.length).length} message(s) · ${checks.size} image check(s) · ${r.usage.input_tokens.toLocaleString()} in / ${r.usage.output_tokens.toLocaleString()} out · ${usd(r.usage.cost_usd)} · served by ${r.model}`);
      await sb.rest('POST', 'ingest_jobs', [{
        source_kind: 'discord', source_url: 'roar-capture://messages', external_id: batch, title: `Discord · ${toExtract.length} message(s)`,
        aired_on: etDate(now.toISOString()), stage: 'done', picks_found: [...bets.values()].reduce((n, b) => n + b.length, 0),
        input_tokens: r.usage.input_tokens, output_tokens: r.usage.output_tokens, cost_usd: r.usage.cost_usd, est_cost_usd: Number(est.totalUsd.toFixed(4)),
      }]);
      // Batch file for match.ts: every bet, in message order, tagged with its message.
      const all = toExtract.flatMap((k) => bets.get(k.msg.hash)!.map((b) => ({ ...b, post_id: k.msg.hash })));
      mkdirSync(OUT, { recursive: true });
      batchFile = new URL(`${batch}.bets.json`, OUT);
      writeFileSync(batchFile, JSON.stringify({ source: { kind: 'discord', batch, read_at: now.toISOString() }, model: r.model, usage: r.usage, bets: all, image_checks: [...checks].map(([h, why]) => ({ hash: h, why })) }, null, 2));
      for (const k of toExtract) {
        const b = bets.get(k.msg.hash)!;
        await sb.rest('PATCH', `captured_messages?hash=eq.${k.msg.hash}`, {
          bets: b, status: b.length ? 'extracted' : 'no_bets', image_check: checks.get(k.msg.hash) ?? null, extracted_at: now.toISOString(), error: null,
        });
      }
      // 4. Match the batch (TheRundown)
      if (all.length) {
        try {
          const { stdout } = await run(process.execPath, ['src/match.ts', batchFile.pathname], { cwd: new URL('../', import.meta.url).pathname, env: process.env, maxBuffer: 64 << 20, timeout: 20 * 60_000 });
          log(`  ${stdout.trim().split('\n').at(-1)}`);
          const matched = JSON.parse(readFileSync(batchFile.pathname.replace(/\.bets\.json$/, '.matched.json'), 'utf8')) as MatchedFile & { bets: (MatchedFile['bets'][number] & { post_id: string })[] };
          for (const k of toExtract) {
            const m = matched.bets.filter((b) => b.post_id === k.msg.hash);
            if (m.length) await sb.rest('PATCH', `captured_messages?hash=eq.${k.msg.hash}`, { matched: m });
          }
        } catch (e) {
          const err = e as { stderr?: string; message: string };
          log(`  ✗ match failed: ${(err.stderr || err.message).trim().split('\n').slice(-3).join(' | ')}`);
          for (const k of toExtract) if (bets.get(k.msg.hash)!.length) await sb.rest('PATCH', `captured_messages?hash=eq.${k.msg.hash}`, { status: 'failed', error: 'match failed', attempts: (stored.get(k.msg.hash)?.attempts ?? 0) + 1 });
        }
      }
      stored = await fetchStored();
    }
  }

  // 4b. Match again: stored messages (extraction already paid for) with a leg that didn't find
  // its game — e.g. a prop whose opponent the extractor didn't know, now found by its player.
  // Free of Claude; TheRundown capped by --max-datapoints (default 3,000).
  const maxDp = opt('--max-datapoints') !== undefined ? Number(opt('--max-datapoints')) : 3000;
  const again = kept.map((k) => stored.get(k.msg.hash)).filter((s): s is Stored => !!s && needsRematch(s) && !toExtract.some((k) => k.msg.hash === s.hash));
  if (again.length) {
    const bets = again.flatMap((s) => (s.bets ?? []).map((b) => ({ ...b, post_id: s.hash })));
    const est = rematchEstimate(bets);
    log(`match again ${again.length} stored message(s), ${bets.length} bet(s) (no Claude): ~${est.toLocaleString()} TheRundown data points (estimate; cap ${maxDp.toLocaleString()})`);
    if (dry) log('  not matched: dry run');
    else if (est > maxDp) log(`  not matched: estimate over the cap (--max-datapoints ${maxDp})`);
    else {
      mkdirSync(OUT, { recursive: true });
      const file = new URL(`discord-rematch-${now.toISOString().replace(/[:.]/g, '-')}.bets.json`, OUT);
      writeFileSync(file, JSON.stringify({ source: { kind: 'discord', batch: 'rematch', read_at: now.toISOString() }, bets }, null, 2));
      try {
        const { stdout } = await run(process.execPath, ['src/match.ts', file.pathname], { cwd: new URL('../', import.meta.url).pathname, env: { ...process.env, RUNDOWN_MAX_DATAPOINTS: String(maxDp) }, maxBuffer: 64 << 20, timeout: 20 * 60_000 });
        for (const line of stdout.trim().split('\n')) log(`  ${line}`);
        const m = JSON.parse(readFileSync(file.pathname.replace(/\.bets\.json$/, '.matched.json'), 'utf8')) as { bets: (MatchedFile['bets'][number] & { post_id: string })[] };
        for (const s of again) {
          const mine = m.bets.filter((b) => b.post_id === s.hash);
          if (mine.length === (s.bets ?? []).length) await sb.rest('PATCH', `captured_messages?hash=eq.${s.hash}`, { matched: mine, ...(s.status === 'failed' ? { status: 'extracted', error: null } : {}) });
        }
      } catch (e) {
        const err = e as { stderr?: string; message: string };
        log(`  ✗ match failed: ${(err.stderr || err.message).trim().split('\n').slice(-3).join(' | ')}`);
      }
      stored = await fetchStored();
    }
  }

  // 5. Load every extracted + matched message not loaded yet
  const handicappers = await sb.get<{ id: string; slug: string; name: string }[]>('handicappers?select=id,slug,name');
  const bySlug = new Map(handicappers.map((h) => [h.slug, h]));
  let loaded = 0;
  let needsMapping = 0;
  let ideas = 0;
  let review = 0;
  for (const k of kept) {
    const s = stored.get(k.msg.hash);
    if (!s || !s.bets?.length || !s.matched?.length || !['extracted', 'needs_mapping', 'loaded'].includes(s.status)) continue;
    if (s.status === 'loaded') continue;
    const a = attributionFor(k.ch, s.author, hostOverride);
    const slug = a.kind === 'mapped' ? a.slug : a.kind === 'guest' ? a.hostSlug : null;
    const h = slug ? bySlug.get(slug) : undefined;
    if (a.kind === 'unmapped' || !h) {
      needsMapping++;
      log(`  needs mapping: #${s.channel} · ${s.author ?? '?'} — ${a.kind === 'unmapped' ? 'no host handicapper for this channel (discord-sources.ts) and author not mapped' : `handicapper "${slug}" does not exist`}`);
      if (!dry && s.status !== 'needs_mapping') await sb.rest('PATCH', `captured_messages?id=eq.${s.id}`, { status: 'needs_mapping' });
      continue;
    }
    const ctx = { handicapperId: h.id, name: h.name, byName: new Map(handicappers.filter((x) => x.id !== h.id).map((x) => [x.name.toLowerCase(), x.id])) };
    const existing = s.moment_id ? await readExisting({ post: momentExternalId(s.hash), kind: 'discord' }) : emptyExisting();
    let planned: ReturnType<typeof planMessage>;
    try {
      planned = planMessage(s, a, ctx, existing);
    } catch (e) {
      log(`  ✗ ${s.hash.slice(0, 12)}: ${(e as Error).message}`);
      if (!dry) await sb.rest('PATCH', `captured_messages?id=eq.${s.id}`, { error: (e as Error).message.slice(0, 2000) });
      continue;
    }
    const { plan, skipped } = planned;
    for (const k of skipped) log(`  skipped bet ${k.index} (${k.selection}): ${k.problems.join('; ')}`);
    if (plan.blocked.length) { log(`  ✗ ${s.hash.slice(0, 12)}: refused — ${plan.blocked.join('; ')}`); continue; }
    const after = applyInMemory(asPlanned(existing), plan);
    log(`  ${dry ? 'would load' : 'load'} #${s.channel} · ${s.author} → ${h.slug}${a.kind === 'guest' ? ` (guest "${a.guestName}")` : ''}: ${describePlan(plan).split('\n')[0]} · ${planChanges(plan)} change(s)`);
    if (!dry && planChanges(plan)) {
      const created = { moments: [] as string[], ideas: [] as string[] };
      try {
        await applyPlan(plan, created, discordMomentRow(s));
      } catch (e) {
        if (created.ideas.length) await sb.rest('DELETE', `bet_ideas?id=in.(${created.ideas.join(',')})`).catch(() => {});
        if (created.moments.length) await sb.rest('DELETE', `moments?id=in.(${created.moments.join(',')})`).catch(() => {});
        await sb.rest('PATCH', `captured_messages?id=eq.${s.id}`, { status: 'failed', error: (e as Error).message.slice(0, 2000), attempts: s.attempts + 1 });
        log(`  ✗ load ${s.hash.slice(0, 12)}: ${(e as Error).message}`);
        continue;
      }
      const momentId = after.moments[0]?.id ?? null;
      const note = skipped.length ? `skipped ${skipped.length} bet(s): ${skipped.map((k) => `${k.selection} — ${k.problems.join('; ')}`).join(' | ')}`.slice(0, 2000) : null;
      await sb.rest('PATCH', `captured_messages?id=eq.${s.id}`, { status: 'loaded', moment_id: momentId, handicapper_id: h.id, loaded_at: new Date().toISOString(), error: note });
    }
    loaded++;
    ideas += after.ideas.length;
    review += after.ideas.filter((i) => i.review_status === 'needs_review').length;
  }
  log(`${dry ? 'would load' : 'loaded'} ${loaded} message(s) · ${ideas} idea(s) (${review} need review) · ${needsMapping} need a handicapper mapping · Claude spend ${usd(spent)}`);
  if (dry && toExtract.length) log(`dry run — nothing spent. To extract: pnpm discord-import --spend --max-usd ${DISCORD_MAX_USD.toFixed(2)}`);
}

/** "2026-09-28" → that day's midnight, US Eastern. */
export function cutoffDate(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`--cutoff: expected YYYY-MM-DD, got "${day}"`);
  // Midnight Eastern is 04:00Z in daylight time and 05:00Z in standard time.
  const noon = new Date(`${day}T12:00:00Z`);
  const offsetH = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(noon)) - 12;
  return new Date(Date.parse(`${day}T00:00:00Z`) - offsetH * 3600_000);
}

function safeJson(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return { unparsed: s };
  }
}

if (import.meta.main) await main();
