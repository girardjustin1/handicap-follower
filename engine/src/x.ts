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
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import type { Budget, Estimate } from './budget.ts';
import { claudeCost } from './budget.ts';
import { BET_SCHEMA, callClaude, countInputTokens, type Content } from './extract.ts';
import {
  applyInMemory, applyPlan, buildDesired, describePlan, planChanges, planLoad, readExisting, validate,
  type Bet, type BetsFile, type Existing, type MatchedFile, type MomentRow, type Plan,
} from './load.ts';
import { RestError, type Supabase } from './sources.ts';
import { rest } from './supabase.ts';

// ---------------------------------------------------------------------------
// Accounts and limits
// ---------------------------------------------------------------------------

/**
 * The X accounts ingested, by handicapper slug, with their X user ids (checked against
 * GET /2/users/by on 2026-10-09). Any other X source in handicapper_sources is skipped:
 * reading an account costs X reads and Claude spend, so it is opted in here.
 */
export const X_ACCOUNTS: Record<string, { userId: string; handle: string }> = {
  kostos: { userId: '19860307', handle: 'TheKostos' },
  abebefe: { userId: '1898745205', handle: 'FemiAbebefe' },
  codybrown: { userId: '1556995661408735233', handle: 'CodyBrownBets' },
  kenbarkley: { userId: '752514584', handle: 'LockyLockerson' },
};
/** Posts read per account per run (one or more pages of up to 100). */
// Backfills can read further back once: X_MAX_POSTS=400 pnpm ingest --sources x --since … (capped at 800).
export const MAX_POSTS = Math.min(800, Number(process.env.X_MAX_POSTS ?? '') || 100);
/** Photos sent to Claude per account per run (second request, only flagged posts). */
export const MAX_IMAGES = 8;
/** Tokens one photo is assumed to cost when the counter can't say (≈ a 1200×1200 image). */
export const IMAGE_TOKENS = 1600;
/**
 * Output/input ratio when there is no past X batch to learn from. Posts are short and the
 * model thinks at effort high, so output is closer to input than for a long transcript
 * (0.3–0.4); MIN_OUTPUT covers the thinking a small batch still does.
 */
export const X_FALLBACK_OUTPUT_RATIO = 1;
export const X_MIN_OUTPUT_TOKENS = 4000;
export const MAX_ATTEMPTS = 3;
const API = 'https://api.x.com/2';
const OUT = new URL('../out/x/', import.meta.url);

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

export interface XPhoto { key: string; url: string; alt: string | null }
export interface XPost {
  id: string;
  url: string;
  created_at: string;
  /** The post's words: full text of long posts, entities decoded, links expanded, media links dropped. */
  text: string;
  photos: XPhoto[];
  videos: number;
  quoted: { author: string | null; text: string } | null;
  /** A post this one replies to (the account's own thread). */
  replyTo: { author: string | null; text: string } | null;
}

interface ApiUrl { start: number; end: number; url: string; expanded_url?: string; media_key?: string }
interface ApiTweet {
  id: string; text: string; created_at: string; author_id?: string;
  note_tweet?: { text: string; entities?: { urls?: ApiUrl[] } };
  entities?: { urls?: ApiUrl[] };
  attachments?: { media_keys?: string[] };
  referenced_tweets?: { type: 'quoted' | 'replied_to' | 'retweeted'; id: string }[];
}
export interface TimelinePage {
  data?: ApiTweet[];
  includes?: {
    media?: { media_key: string; type: string; url?: string; alt_text?: string }[];
    tweets?: ApiTweet[];
    users?: { id: string; username: string }[];
  };
  meta?: { result_count?: number; newest_id?: string; oldest_id?: string; next_token?: string };
  errors?: unknown[];
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
export const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m]);

/** Post text for people and the model: t.co links expanded, links to the post's own media or quoted post dropped. */
export function cleanText(t: ApiTweet, quotedId: string | null) {
  const body = t.note_tweet?.text ?? t.text;
  const urls = (t.note_tweet ? t.note_tweet.entities?.urls : t.entities?.urls) ?? [];
  let out = body;
  for (const u of [...urls].sort((a, b) => b.url.length - a.url.length)) {
    const exp = u.expanded_url ?? '';
    const ownMedia = !!u.media_key || new RegExp(`/status/${t.id}/(photo|video)/\\d+$`).test(exp);
    const quote = quotedId !== null && exp.includes(`/status/${quotedId}`);
    out = out.split(u.url).join(ownMedia || quote ? '' : exp || u.url);
  }
  return decode(out).replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
}

export const postUrl = (handle: string, id: string) => `https://x.com/${handle}/status/${id}`;

/** One timeline page → posts, oldest first. */
export function parsePage(page: TimelinePage, handle: string): XPost[] {
  const media = new Map((page.includes?.media ?? []).map((m) => [m.media_key, m]));
  const refs = new Map((page.includes?.tweets ?? []).map((t) => [t.id, t]));
  const users = new Map((page.includes?.users ?? []).map((u) => [u.id, u.username]));
  const ref = (t: ApiTweet, type: 'quoted' | 'replied_to') => {
    const id = t.referenced_tweets?.find((r) => r.type === type)?.id ?? null;
    const r = id ? refs.get(id) : undefined;
    return { id, post: r ? { author: r.author_id ? users.get(r.author_id) ?? null : null, text: cleanText(r, null) } : null };
  };
  const posts = (page.data ?? []).filter((t) => !t.referenced_tweets?.some((r) => r.type === 'retweeted')).map((t): XPost => {
    const q = ref(t, 'quoted');
    const keys = t.attachments?.media_keys ?? [];
    const items = keys.map((k) => media.get(k)).filter((m) => !!m);
    return {
      id: t.id,
      url: postUrl(handle, t.id),
      created_at: t.created_at,
      text: cleanText(t, q.id),
      photos: items.filter((m) => m.type === 'photo' && m.url).map((m) => ({ key: m.media_key, url: m.url!, alt: m.alt_text ?? null })),
      videos: items.filter((m) => m.type !== 'photo').length,
      quoted: q.post,
      replyTo: ref(t, 'replied_to').post,
    };
  });
  return sortPosts(posts);
}

/** Snowflake ids compared as numbers ("9" < "10"). */
export const idCmp = (a: string, b: string) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0);
export const maxId = (ids: (string | null | undefined)[]) => ids.filter((x): x is string => !!x).reduce<string | null>((m, x) => (m === null || idCmp(x, m) > 0 ? x : m), null);
export const sortPosts = (posts: XPost[]) => [...posts].sort((a, b) => idCmp(a.id, b.id));

// ---------------------------------------------------------------------------
// Reading the timeline
// ---------------------------------------------------------------------------

type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;
export interface ReadOptions {
  userId: string;
  handle: string;
  sinceId: string | null;
  /** Used only when there is no since_id (the account's first read). */
  startTime: Date;
  max?: number;
  token: string;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (s: string) => void;
}
export interface ReadResult { posts: XPost[]; calls: number; truncated: boolean; rateRemaining: number | null }

/** The request for one page. Exported for the tests. */
export function timelineUrl(o: Pick<ReadOptions, 'userId' | 'sinceId' | 'startTime'>, perPage: number, next?: string) {
  const q = new URLSearchParams({
    max_results: String(Math.max(5, Math.min(100, perPage))),
    exclude: 'retweets,replies',
    'tweet.fields': 'created_at,text,entities,referenced_tweets,attachments,note_tweet,author_id',
    expansions: 'attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id',
    'media.fields': 'type,url,alt_text',
    'user.fields': 'username',
  });
  if (o.sinceId) q.set('since_id', o.sinceId);
  else q.set('start_time', o.startTime.toISOString().replace(/\.\d{3}Z$/, 'Z'));
  if (next) q.set('pagination_token', next);
  return `${API}/users/${o.userId}/tweets?${q}`;
}

/**
 * New posts since since_id (newest first from the API; returned oldest first), following
 * next_token until `max` posts. HTTP 429: wait for x-rate-limit-reset (up to 15 min), twice;
 * 5xx: back off 2 s / 4 s / 8 s. Prints status and rate headers only — never the token.
 */
export async function readTimeline(o: ReadOptions): Promise<ReadResult> {
  const f = o.fetch ?? ((url, init) => fetch(url, init));
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const max = o.max ?? MAX_POSTS;
  const posts: XPost[] = [];
  let calls = 0;
  let next: string | undefined;
  let rateRemaining: number | null = null;
  let truncated = false;
  do {
    const url = timelineUrl(o, max - posts.length, next);
    let res: Response | null = null;
    for (let attempt = 0; ; attempt++) {
      calls++;
      res = await f(url, { headers: { Authorization: `Bearer ${o.token}` } });
      const remaining = res.headers.get('x-rate-limit-remaining');
      if (remaining !== null) rateRemaining = Number(remaining);
      if (res.status === 429 && attempt < 2) {
        const reset = Number(res.headers.get('x-rate-limit-reset') ?? 0) * 1000;
        const wait = Math.max(1000, reset - now() + 1000);
        if (wait > 15 * 60_000) throw new Error(`X API rate limited for ${Math.round(wait / 60_000)} min (x-rate-limit-reset) — try the next run`);
        o.log?.(`  X API 429 — waiting ${Math.round(wait / 1000)} s for the rate-limit window`);
        await sleep(wait);
        continue;
      }
      if (res.status >= 500 && attempt < 3) {
        await sleep(2000 * 2 ** attempt);
        continue;
      }
      break;
    }
    if (!res.ok) throw new Error(`X API GET /users/${o.userId}/tweets: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    const page = (await res.json()) as TimelinePage;
    posts.push(...parsePage(page, o.handle));
    next = page.meta?.next_token;
    if (posts.length >= max) {
      truncated = !!next;
      break;
    }
  } while (next);
  // The API pages newest → oldest; with a cap the oldest new posts are the ones left out.
  const kept = sortPosts(posts).slice(-max);
  return { posts: kept, calls, truncated: truncated || posts.length > max, rateRemaining };
}

// ---------------------------------------------------------------------------
// Extraction (Claude): short-posts mode
// ---------------------------------------------------------------------------

const { t: _t, ...betProps } = BET_SCHEMA.properties;
/** extract.ts's bet, tied to a post id instead of a transcript second. */
export const X_BET_SCHEMA = {
  ...BET_SCHEMA,
  required: [...BET_SCHEMA.required.filter((k) => k !== 't'), 'post_id'],
  properties: {
    ...betProps,
    post_id: { type: 'string', description: 'The id of the post the bet is in.' },
    quote: { type: 'string', description: 'Words copied from the post where the bet is named (at most ~300 characters).' },
  },
} as const;

export const X_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['bets', 'image_checks'],
  properties: {
    bets: { type: 'array', items: X_BET_SCHEMA },
    image_checks: {
      type: 'array',
      description: 'Posts whose bet seems to be in a photo that was not shown.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['post_id', 'why'],
        properties: { post_id: { type: 'string' }, why: { type: 'string' } },
      },
    },
  },
} as const;

export const X_SYSTEM = `You read a sports handicapper's recent posts on X and extract every bet they name, so the bets can be tracked and priced.

Each post is in <post id="…" at="…"> … </post>. Every post is the account owner's own.

Rules:
- A bet is a specific wager the owner says they made, are making, or recommend: a side, total, moneyline, prop, teaser or parlay. Most posts name no bet (show promos, guest announcements, reactions, jokes, live commentary, questions to followers) and produce nothing. A prediction or a reaction ("Cowboys deserved to lose", "Dodgers in 6") is not a bet.
- attribution: "own" = the owner's bet (who = the owner's name); "guest" = a bet the post states and credits to someone else, e.g. "Pizzola's play: Bears +3" (name them in "who"); "lean" = an opinion toward a side or total that stops short of a bet.
- Quoted and replied-to posts are context. A bet inside a quoted post counts only if the owner adopts it ("tailing", "love this", "me too") — then it is the owner's own, at the quoted terms; otherwise nothing.
- Never invent numbers. stated_line and stated_price come only from the post (its text, or a photo that is shown); use null when not given.
- Spreads carry their sign from the bettor's side (dog +, favorite -). Totals and props use the plain number.
- Teasers: one bet with a leg per team, each leg's stated_line as teased; teaser_points if said or clearly implied. Parlays: one bet with a leg per selection.
- Teams: give full names. Work out home/away from the post; if it isn't said, use your knowledge of the schedule and say so in notes.
- game_date: resolve "tonight", "Sunday", "TNF" etc. against the post's own date (US Eastern).
- post_id is the id of the post the bet is in. quote is copied from that post. reasons are short paraphrases of any why the post gives, with t null; empty if it gives none.
- Output one entry per bet; a post may name several. Do not merge different bets; do not repeat the same bet.
- Photos that are not shown are marked [photo not shown]. When a post's words point to a pick in its photo (a bet slip, "my card", "today's plays 👇", "POTD"), put the post in image_checks with why, and do not guess the bet from the words alone. Promo graphics, guest announcements and memes are not image_checks.`;

const etFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** "2026-10-08 20:09 ET (Thu)" */
export function etStamp(iso: string) {
  const p = Object.fromEntries(etFmt.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ET (${p.weekday})`;
}
export const etDate = (iso: string) => etStamp(iso).slice(0, 10);

function postBlock(p: XPost, showPhotos: boolean) {
  const lines = [`<post id="${p.id}" at="${etStamp(p.created_at)}">`, p.text || '(no text)'];
  if (p.replyTo) lines.push(`[in reply to ${p.replyTo.author ? `@${p.replyTo.author}` : 'a post'}: "${p.replyTo.text.slice(0, 400)}"]`);
  if (p.quoted) lines.push(`[quoting ${p.quoted.author ? `@${p.quoted.author}` : 'a post'}: "${p.quoted.text.slice(0, 600)}"]`);
  for (const ph of p.photos) lines.push(showPhotos ? `[photo shown below${ph.alt ? ` — alt text: ${ph.alt}` : ''}]` : `[photo not shown${ph.alt ? ` — alt text: ${ph.alt}` : ''}]`);
  if (p.videos) lines.push(`[${p.videos} video${p.videos === 1 ? '' : 's'} — not transcribed]`);
  lines.push('</post>');
  return lines.join('\n');
}

export interface Account { name: string; handle: string }

/** First request: every new post as text. */
export function postsPrompt(acct: Account, posts: XPost[], readAt: Date): string {
  return `Account: @${acct.handle} (${acct.name}). Bets in these posts are "own" with who = "${acct.name}", unless a rule says otherwise.
Read on: ${etStamp(readAt.toISOString())}

Posts, oldest first:

${posts.map((p) => postBlock(p, false)).join('\n\n')}`;
}

/** Second request: only the posts whose pick is in a photo, with the photos. */
export function photosContent(acct: Account, posts: XPost[], maxImages = MAX_IMAGES): { content: Anthropic.ContentBlockParam[]; images: number } {
  const blocks: Anthropic.ContentBlockParam[] = [{
    type: 'text',
    text: `Account: @${acct.handle} (${acct.name}). Bets in these posts are "own" with who = "${acct.name}", unless a rule says otherwise.
These posts' picks are in their photos, which are shown after each post. Read the bets from the photos and the words. image_checks must be empty.`,
  }];
  let images = 0;
  for (const p of posts) {
    blocks.push({ type: 'text', text: postBlock(p, true) });
    for (const ph of p.photos) {
      if (images >= maxImages) break;
      blocks.push({ type: 'image', source: { type: 'url', url: ph.url } });
      images++;
    }
  }
  return { content: blocks, images };
}

export interface XBet extends Omit<Bet, 't'> { post_id: string }
export interface ExtractOut { bets: XBet[]; image_checks: { post_id: string; why: string }[] }

/** Model output → load-ready bets: only posts in this batch, t 0 (a post has no timeline), reasons without t. */
export function toBets(out: ExtractOut, posts: XPost[], log: (s: string) => void = () => {}): (Bet & { post_id: string })[] {
  const ids = new Set(posts.map((p) => p.id));
  const bets: (Bet & { post_id: string })[] = [];
  for (const b of out.bets) {
    if (!ids.has(b.post_id)) {
      log(`  dropped a bet tied to post ${b.post_id}, which is not in this batch (${b.legs?.[0]?.selection ?? '?'})`);
      continue;
    }
    bets.push({ ...b, t: 0, reasons: (b.reasons ?? []).map((r) => ({ text: r.text, t: null })) });
  }
  // Grouped by post, oldest first; the model's order within a post is kept.
  const order = new Map(sortPosts(posts).map((p, i) => [p.id, i]));
  return bets.map((b, i) => ({ b, i })).sort((x, y) => order.get(x.b.post_id)! - order.get(y.b.post_id)! || x.i - y.i).map((x) => x.b);
}

/** Output tokens expected for an X request: past X batches' mean ratio, else the fallback. */
export function xOutputTokens(inputTokens: number, past: { input: number; output: number }[]) {
  const usable = past.filter((r) => r.input > 0 && r.output > 0);
  const ratio = usable.length ? usable.reduce((a, r) => a + r.output / r.input, 0) / usable.length : X_FALLBACK_OUTPUT_RATIO;
  // The floor holds even with history: a batch with no bets teaches a ~1% ratio, one with ten bets needs thousands.
  return Math.max(X_MIN_OUTPUT_TOKENS, Math.round(inputTokens * ratio));
}

export function xEstimate(inputTokens: number, past: { input: number; output: number }[]): Estimate {
  const outputTokens = xOutputTokens(inputTokens, past);
  const claudeUsd = claudeCost(inputTokens, outputTokens);
  return { inputTokens, outputTokens, whisperUsd: 0, claudeUsd, totalUsd: claudeUsd };
}

// ---------------------------------------------------------------------------
// Batch files
// ---------------------------------------------------------------------------

export interface BatchFile {
  source: { kind: 'x'; slug: string; handle: string; user_id: string; batch: string; newest_id: string; oldest_id: string; read_at: string };
  model: string | null;
  usage: { input_tokens: number; output_tokens: number; cost_usd: number };
  passes: { kind: 'posts' | 'photos'; input_tokens: number; output_tokens: number; cost_usd: number; images?: number }[];
  seconds: number;
  posts: XPost[];
  image_checks: { post_id: string; why: string }[];
  bets: (Bet & { post_id: string })[];
}

export const batchId = (slug: string, posts: XPost[]) => `${slug}-${maxId(posts.map((p) => p.id))}`;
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

/** Posts not yet extracted: not in any batch file, not already a stored moment. */
export function newPosts(posts: XPost[], batches: BatchFile[], storedPostIds: Set<string>) {
  const seen = new Set(batches.flatMap((b) => b.posts.map((p) => p.id)));
  return posts.filter((p) => !seen.has(p.id) && !storedPostIds.has(p.id));
}

/**
 * Where the cursor may move after a run: the newest post read, when every post read is
 * loaded (in a finished batch) or already stored; otherwise it stays where it was.
 */
export function nextCursor(cursor: string | null, read: XPost[], doneBatches: BatchFile[], storedPostIds: Set<string>) {
  const done = new Set(doneBatches.flatMap((b) => b.posts.map((p) => p.id)));
  const allCovered = read.every((p) => done.has(p.id) || storedPostIds.has(p.id));
  const doneNewest = maxId(doneBatches.map((b) => b.source.newest_id));
  return allCovered ? maxId([cursor, maxId(read.map((p) => p.id)), doneNewest]) : cursor;
}

// ---------------------------------------------------------------------------
// Loading a batch
// ---------------------------------------------------------------------------

export interface LoadCtx { handicapperId: string; name: string; byName: Map<string, string> }

/** One post's slice of the batch, in the shapes load.ts validates and plans. */
export function postFiles(batch: BatchFile, matched: MatchedFile, post: XPost): { input: BetsFile; matched: MatchedFile } {
  const idx = batch.bets.map((b, i) => (b.post_id === post.id ? i : -1)).filter((i) => i >= 0);
  return {
    input: { source: { title: `@${batch.source.handle} on X`, videoUrl: post.url, videoId: post.id, aired: etDate(post.created_at) }, bets: idx.map((i) => batch.bets[i]) },
    matched: { bets: idx.map((i) => matched.bets[i]) },
  };
}

/** A stored X moment has no t; inside the plan it is t 0, like every bet in the post. */
export const asPlanned = (e: Existing): Existing => ({ ...e, moments: e.moments.map((m) => ({ ...m, t_seconds: m.t_seconds ?? 0 })) });

/** What one post should be, as a load plan against what is stored for it. */
export function planPost(batch: BatchFile, matched: MatchedFile, post: XPost, existing: Existing, ctx: LoadCtx, opts: { force?: boolean; newId?: () => string; now?: string } = {}) {
  const f = postFiles(batch, matched, post);
  const problems = f.input.bets.length ? validate(f.input, f.matched) : [];
  if (problems.length) throw new Error(`post ${post.id}: invalid input — ${problems.join('; ')}`);
  const desired = buildDesired(f.input, f.matched, { handicapperId: ctx.handicapperId, hosts: [ctx.name], byName: ctx.byName, startedAt: new Date(post.created_at), now: opts.now });
  // The moment is the post itself, not the quote the bets came from.
  desired.moments = desired.moments.map((m) => ({ ...m, text: post.text || m.text }));
  const plan = planLoad(asPlanned(existing), desired, { episodeId: '', force: opts.force, newId: opts.newId });
  return { plan, desired };
}

/** The row a new X moment is inserted as. */
export const xMomentRow = (post: XPost) => (m: MomentRow) => ({
  id: m.id, handicapper_id: m.handicapper_id, source_kind: 'x', episode_id: null, t_seconds: null,
  post_url: post.url, external_id: post.id, posted_at: m.posted_at, text: m.text,
});

export interface LoadResult { posts: number; postsWithBets: number; changes: number; ideas: number; confirmed: number; needsReview: number; matched: number; blocked: string[]; lines: string[] }

/** Load (or, dry, plan) a whole batch. Only posts with bets, or with a stored moment, are touched. */
export async function loadBatch(batch: BatchFile, matched: MatchedFile, ctx: LoadCtx, opts: { dry: boolean; force?: boolean }): Promise<LoadResult> {
  if (matched.bets.length !== batch.bets.length) throw new Error(`${batch.source.batch}: ${batch.bets.length} bets but ${matched.bets.length} matched`);
  const ids = batch.posts.map((p) => p.id);
  const stored = ids.length
    ? await rest<{ external_id: string }[]>('GET', `moments?source_kind=eq.x&external_id=in.(${ids.join(',')})&select=external_id`, undefined, '')
    : [];
  const storedIds = new Set(stored.map((r) => r.external_id));
  const res: LoadResult = { posts: batch.posts.length, postsWithBets: 0, changes: 0, ideas: 0, confirmed: 0, needsReview: 0, matched: 0, blocked: [], lines: [] };
  const plans: { post: XPost; plan: Plan; existing: Existing }[] = [];
  for (const post of batch.posts) {
    const hasBets = batch.bets.some((b) => b.post_id === post.id);
    if (!hasBets && !storedIds.has(post.id)) continue;
    if (hasBets) res.postsWithBets++;
    const existing = storedIds.has(post.id) ? await readExisting({ post: post.id }) : emptyExistingX();
    const { plan } = planPost(batch, matched, post, existing, ctx, { force: opts.force });
    plans.push({ post, plan, existing });
    res.blocked.push(...plan.blocked.map((b) => `post ${post.id}: ${b}`));
  }
  if (res.blocked.length) return res;
  for (const { post, plan, existing } of plans) {
    const n = planChanges(plan);
    res.changes += n;
    if (n) res.lines.push(`  post ${post.id}: ${describePlan(plan).split('\n')[0]}`);
    if (!opts.dry && n) {
      const created = { moments: [] as string[], ideas: [] as string[] };
      try {
        await applyPlan(plan, created, xMomentRow(post));
      } catch (e) {
        // Undo only what this post's load inserted.
        if (created.ideas.length) await rest('DELETE', `bet_ideas?id=in.(${created.ideas.join(',')})`).catch(() => {});
        if (created.moments.length) await rest('DELETE', `moments?id=in.(${created.moments.join(',')})`).catch(() => {});
        throw e;
      }
    }
    const after = applyInMemory(asPlanned(existing), plan);
    res.ideas += after.ideas.length;
    res.confirmed += after.ideas.filter((i) => i.review_status === 'confirmed').length;
    res.needsReview += after.ideas.filter((i) => i.review_status === 'needs_review').length;
    res.matched += after.ideas.filter((i) => i.match_status === 'matched').length;
  }
  return res;
}

const emptyExistingX = (): Existing => ({ moments: [], ideas: [], legs: [], reasons: [], snapshots: [], log: [], takes: {}, notifications: {}, momentReplies: {}, momentReactions: {}, saves: {} });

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
      const read = await readTimeline({ userId: acct.userId, handle: acct.handle, sinceId: s.cursor, startTime: o.since, token, log: o.log });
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
        const user = postsPrompt({ name, handle: acct.handle }, fresh, o.now);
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
        const photoUsd = photoPosts ? claudeCost(Math.min(MAX_IMAGES, fresh.reduce((n, p) => n + p.photos.length, 0)) * IMAGE_TOKENS + 2000, X_MIN_OUTPUT_TOKENS) : 0;
        const row: XRow = { slug, id: `x:${batchId(slug, fresh)}`, title: `@${acct.handle} · ${fresh.length} new post${fresh.length === 1 ? '' : 's'}`, aired: etDate(maxPost(fresh).created_at), status: '', est, pending: true };
        rows.push(row);
        o.log(`  estimate: ${inputTokens.toLocaleString()} input tokens · ~${est.outputTokens.toLocaleString()} output · ~$${est.totalUsd.toFixed(3)}`);
        if (photoPosts) o.log(`  ${photoPosts} post${photoPosts === 1 ? '' : 's'} with photos — sent to Claude only if the first pass flags them (≤ ${MAX_IMAGES} photos, ≤ ~$${photoUsd.toFixed(3)} more)`);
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
          const res = await loadBatch(b, matched, ctx, { dry: false });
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

const maxPost = (posts: XPost[]) => sortPosts(posts).at(-1)!;

async function upsertXJob(sb: Supabase, id: string | null, row: Record<string, unknown>): Promise<string> {
  if (id) {
    await sb.rest('PATCH', `ingest_jobs?id=eq.${id}`, row);
    return id;
  }
  const [r] = await sb.rest<{ id: string }[]>('POST', 'ingest_jobs?select=id', [row], 'return=representation');
  return r.id;
}

/** Pass 1 (all posts, text) and, if it flags any, pass 2 (those posts' photos). Each pass is checked against the budget first. */
async function extractBatch(a: {
  client: Anthropic; slug: string; acct: { userId: string; handle: string }; name: string; posts: XPost[]; readAt: Date; user: string;
  budget: Budget; log: (s: string) => void; past: { input: number; output: number }[];
}): Promise<BatchFile> {
  const started = Date.now();
  const r1 = await callClaude<ExtractOut>(a.client, X_SYSTEM, a.user, X_SCHEMA);
  a.budget.record(r1.cost);
  const passes: BatchFile['passes'] = [{ kind: 'posts', ...r1.usage }];
  let bets = r1.parsed.bets;
  const checks = r1.parsed.image_checks.filter((c) => a.posts.some((p) => p.id === c.post_id && p.photos.length));
  let model = r1.model;
  if (checks.length) {
    const flagged = a.posts.filter((p) => checks.some((c) => c.post_id === p.id));
    const { content, images } = photosContent({ name: a.name, handle: a.acct.handle }, flagged);
    let inTok: number;
    try {
      inTok = await countInputTokens(a.client, X_SYSTEM, content as Content, X_SCHEMA);
    } catch {
      inTok = images * IMAGE_TOKENS + 2000;
    }
    const est = xEstimate(inTok, a.past);
    const ok = a.budget.check(est.claudeUsd);
    if (!ok.ok) {
      a.log(`  photo pass skipped (${ok.reason}) — ${flagged.length} post(s) left in image_checks for review`);
    } else {
      a.log(`  photo pass: ${flagged.length} post(s), ${images} photo(s)`);
      const r2 = await callClaude<ExtractOut>(a.client, X_SYSTEM, content as Content, X_SCHEMA);
      a.budget.record(r2.cost);
      passes.push({ kind: 'photos', ...r2.usage, images });
      // The photo pass replaces whatever pass 1 said about these posts.
      const ids = new Set(flagged.map((p) => p.id));
      bets = [...bets.filter((b) => !ids.has(b.post_id)), ...r2.parsed.bets.filter((b) => ids.has(b.post_id))];
      model = r2.model;
    }
  }
  const usage = passes.reduce((u, p) => ({ input_tokens: u.input_tokens + p.input_tokens, output_tokens: u.output_tokens + p.output_tokens, cost_usd: Number((u.cost_usd + p.cost_usd).toFixed(4)) }), { input_tokens: 0, output_tokens: 0, cost_usd: 0 });
  const posts = sortPosts(a.posts);
  return {
    source: { kind: 'x', slug: a.slug, handle: a.acct.handle, user_id: a.acct.userId, batch: batchId(a.slug, posts), newest_id: posts.at(-1)!.id, oldest_id: posts[0].id, read_at: a.readAt.toISOString() },
    model,
    usage,
    passes,
    seconds: Math.round((Date.now() - started) / 1000),
    posts,
    image_checks: passes.length > 1 ? [] : checks,
    bets: toBets({ bets, image_checks: [] }, posts, a.log),
  };
}
