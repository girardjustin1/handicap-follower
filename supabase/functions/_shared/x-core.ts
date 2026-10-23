/**
 * Picks posted on X — the pure parts and the database steps, shared by the Mac engine
 * (engine/src/x.ts re-exports this and adds batch files and `pnpm ingest`'s X step) and the
 * `x-checks` Edge Function (supabase/functions/_shared/x-check.ts runs a whole check on it).
 * Pure TypeScript with no Node or Deno APIs; fetch, the Anthropic client and the PostgREST
 * client are passed in. engine/src/x.ts's header explains read → extract → match → load → cursor.
 */
import { BET_SCHEMA, callClaude, claudeCost, countInputTokens, type ClaudeClient, type Content, type ContentBlock } from './claude-core.ts';
import type { Db } from './db.ts';
import {
  applyInMemory, applyPlanWith, buildDesired, describePlan, dropBadBets, planChanges, planLoad, readExistingWith,
  type Bet, type BetsFile, type Existing, type MatchedFile, type MomentRow, type Plan,
} from './load-core.ts';

// ---------------------------------------------------------------------------
// Accounts and limits
// ---------------------------------------------------------------------------

/**
 * The X accounts ingested, by handicapper slug, with their X user ids (checked against
 * GET /2/users/by on 2026-10-09). Any other X source in handicapper_sources is skipped:
 * reading an account costs X reads and Claude spend, so it is opted in here.
 */
export const X_ACCOUNTS: Record<string, XAccount> = {
  kostos: { userId: '19860307', handle: 'TheKostos' },
  abebefe: { userId: '1898745205', handle: 'FemiAbebefe' },
  codybrown: { userId: '1556995661408735233', handle: 'CodyBrownBets' },
  kenbarkley: { userId: '752514584', handle: 'LockyLockerson' },
  drewdinsick: { userId: '3222689220', handle: 'whale_capper' },
  joefortenbaugh: { userId: '16402282', handle: 'JoeFortenbaugh' },
  andymolitor: { userId: '776753801436893185', handle: 'AndyMSFW' },
  daftpreviews: { userId: '25940631', handle: 'daft_previews' },
  // Found via who @daft_previews follows (Oct 20): accounts that post their own picks.
  potdjay: { userId: '2049921941109460992', handle: 'POTDJay' },
  gambler77goated: { userId: '1251364850934124550', handle: 'Gambler77Goated' },
  hedginghenry: { userId: '3024175041', handle: 'hedging_henry' },
  uzibets: { userId: '1706415417269383168', handle: 'uzi_bets' },
  '772bets': { userId: '1654948611510226946', handle: '772_Bets' },
  justabetoutside: { userId: '1557262709510377472', handle: 'JustABetOutside' },
  propitlikeit: { userId: '1779983145971916800', handle: 'propitlikeit' },
  blaisebets: { userId: '1105177136179101697', handle: 'BlaiseBets' },
  gauntletgurus: { userId: '1529716258949562368', handle: 'GauntletGurus' },
  zl0ckz21: { userId: '1767198955354697728', handle: 'Zl0ckz21_' },
  bighatprops: { userId: '1599172851852103680', handle: 'bighatprops' },
  underdogsa1: { userId: '1598805955206160386', handle: 'UnderdogSA1' },
  eliteempirepick: { userId: '2026671164551315456', handle: 'eliteempirepick' },
  a1fantasy23: { userId: '1420546218443350021', handle: 'a1fantasy23' },
  betshewins: { userId: '1787952613247369218', handle: 'BetSheWins' },
  fadingcaruso: { userId: '1926382499841671168', handle: 'FadingCaruso' },
  natealgopicks: { userId: '1721211317195829248', handle: 'NateAlgoPicks' },
  propbetguy: { userId: '1214023388605206529', handle: 'PropBetGuy' },
  sloprules: { userId: '423571492', handle: 'sloprules' },
  // TJ Jordan (@thomasjordaniv, owner 2026-10-22): posts his picks as slip screenshots, mostly DFS
  // pick'em (PrizePicks, Betr, Underdog, Courtside), tracked as parlays (owner's call). Heavy on
  // promo for his UpsideTools software and win recaps, so the extractor gets a rule, and enough
  // photos per run to read a day of slips.
  tjjordan: {
    userId: '397778150',
    handle: 'thomasjordaniv',
    maxImages: 40,
    note: 'Most picks are DFS pick\'em slips (PrizePicks, Betr, Underdog, Sleeper, Courtside) shown as screenshots: each slip is ONE parlay with a leg per player prop (More = Over, Less = Under, the line as shown), named for the app and payout (e.g. "PrizePicks 6-pick 25x"); stated_price null unless American odds are shown. Sportsbook-style plays (Novig, a side, a total) are ordinary bets. Not bets: screenshots of the UpsideTools optimizer, Whale Watch or Live Betting tools that he does not say he played, win or cash-out screenshots ("BANG", "cashed", "$600,000", ✅), recaps of other people\'s wins, and promo/free-trial posts. "Link to tail 👇" posts carry no bet of their own.',
  },
  // Matty Betss (@MattyBetss, owner 2026-10-22): UFC and NFL, big parlays and live bets, mostly
  // in the post's words, some on slip photos. Runs a free survivor contest (@Home_of_Fight).
  mattybetss: {
    userId: '845762639498264577',
    handle: 'MattyBetss',
    note: 'Survivor picks (his free @Home_of_Fight survivor contest, "my survivor pick") are a free game, not bets: skip them. Live bets ("Commanders +13.5 live $11,000 -110") are bets. Ladders ("3 pts ladder - 3,4,5 threes") are one bet per rung. Promo for Novig, Whatnot card giveaways, Discord and sweepstakes casinos, and memorabilia pulls are not bets.',
  },
  // IntelliPickz (@IntelliPickz, owner 2026-10-23): a research tool's account. One "POTD" a day per
  // sport, written out in the post; model simulations and win recaps around them.
  intellipickz: {
    userId: '1750381947971403776',
    handle: 'IntelliPickz',
    note: 'The picks are the "POTD" posts ("🏀 NBA POTD 🏀 Christian Braun “O” 6.0 Rebounds + Assists"): “O” = Over, “U” = Under. Their "📈 54% Lean Over" is the model\'s confidence, not a soft lean: a POTD is a full own pick (attribution own, never lean). "Simulation:" posts and "we simulated it 50,000 times" game sims are model output, not bets: skip them. "FOOTY POTD 👇" posts with only a link name no bet. Research heatmaps, promo and free-trial posts are not bets.',
  },
  // PropKitchen (@PropKitchen, owner 2026-10-23): daily NBA/NFL props ("PK Dish #N", "Prop of the
  // Day"), a "Prop Menu" of the day's card, and DFS combos; lots of ✅ recaps and giveaways.
  propkitchen: {
    userId: '1752783290220650496',
    handle: 'PropKitchen',
    note: 'Each "PK Dish #N", "NBA/NFL Prop #N" or "PROP OF THE DAY" post is one bet (🍽️ marks a pick; names and lines may be in bold Unicode letters, read them as plain text). A "Prop Menu" lists the day\'s picks again: extract each 🍽️ line as its own bet. Chalkboard, PrizePicks, Courtside, ParlayPlay or Betr combos, slips and boosted parlays are ONE parlay each, a leg per prop. Not bets: giveaways ("$50 to a random LIKE"), promo codes and deposit offers, VIP or Discord ads, and memes.',
  },
  // Gavin McHugh (@gavinmchughh, owner 2026-10-23), host of Hold The Phone: his own X posts too.
  gavinmchugh: {
    userId: '1362608139040776200',
    handle: 'gavinmchughh',
    note: 'He hosts Hold The Phone. Posts that list the show\'s results ("UPDATE: Texans +2.5 ✅ …", "thank you hold the phone ✅") are recaps, not new bets. Clips, reposts of the show and jokes are not bets.',
  },
};

export interface XAccount {
  userId: string;
  handle: string;
  /** A rule for the extractor about this account (like YOUTUBE_SHOWS.extractNote), or none. */
  note?: string;
  /** Photos per run for this account, when it posts its picks as images (default MAX_IMAGES). */
  maxImages?: number;
}
/** Posts read per account per run (one or more pages of up to 100); the Mac's X_MAX_POSTS can raise it for a backfill. */
export const MAX_POSTS_DEFAULT = 100;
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

/** What an extraction is expected to cost (budget.ts's Estimate). */
export interface Estimate { inputTokens: number; outputTokens: number; whisperUsd: number; claudeUsd: number; totalUsd: number }
/** The spending guard a paid call asks first (ingest's Budget on the Mac; the cloud's caps in x-check.ts). */
export interface SpendGuard {
  check(estUsd: number): { ok: true } | { ok: false; reason: string };
  record(actualUsd: number): void;
}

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

export type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;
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
  /** The longest a 429 may be waited out (default 15 min); longer → throw, try the next run. */
  maxWaitMs?: number;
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
 * next_token until `max` posts. HTTP 429: wait for x-rate-limit-reset (up to 15 min, or `maxWaitMs`), twice;
 * 5xx: back off 2 s / 4 s / 8 s. Prints status and rate headers only — never the token.
 */
export async function readTimeline(o: ReadOptions): Promise<ReadResult> {
  const f = o.fetch ?? ((url, init) => fetch(url, init));
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const max = o.max ?? MAX_POSTS_DEFAULT;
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
        if (wait > (o.maxWaitMs ?? 15 * 60_000)) throw new Error(`X API rate limited for ${Math.round(wait / 60_000)} min (x-rate-limit-reset) — try the next run`);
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
- A bet marked ✅ or ❌ (in the text or on a slip in a photo), or posted as a result ("cashed", "recap", "hit", "we split"), has already been played: never extract it. A recap names no new bet unless it also names one still to come.
- 💰 and 🤑 can go either way: on a new pick they mark the stake ("💰 Risk 0.5U") or hype ("💰 +450 SGP tonight"), so extract it; on a post that announces a win ("BLOWOUT WINNER 💰", "PrizePicks winner! 💰", "we hit our lineup"), it is a result, so don't. 🪜 marks a ladder (stepped lines on one player, "🪜 4+ Rec"), a new bet unless it is also marked ✅/❌.
- Photos that are not shown are marked [photo not shown]. When a post's words point to a pick in its photo (a bet slip, "my card", "today's plays 👇", "POTD"), put the post in image_checks with why, and do not guess the bet from the words alone. Promo graphics, guest announcements and memes are not image_checks.`;

const etFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** "2026-10-08 20:09 ET (Thu)" */
export function etStamp(iso: string) {
  const p = Object.fromEntries(etFmt.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} ET (${p.weekday})`;
}
export const etDate = (iso: string) => etStamp(iso).slice(0, 10);

/**
 * A line marked ✅ or ❌ is a result: a bet that has already been played (a recap, a cashed
 * slip, "✅ Kittle Anytime TD"), never a new pick. Those lines are taken out before the model
 * reads the post, and it is told how many; new picks in the same post still count.
 */
const SETTLED = /[\u2705\u274C]/u;
export function withoutSettled(text: string): { text: string; removed: number } {
  const lines = text.split('\n');
  const kept = lines.filter((l) => !SETTLED.test(l));
  return { text: kept.join('\n').replace(/\n{3,}/g, '\n\n').trim(), removed: lines.length - kept.length };
}

function postBlock(p: XPost, showPhotos: boolean) {
  const own = withoutSettled(p.text);
  const lines = [`<post id="${p.id}" at="${etStamp(p.created_at)}">`, own.text || '(no text)'];
  if (own.removed) lines.push(`[${own.removed} result line${own.removed === 1 ? '' : 's'} marked ✅/❌ removed: bets already played]`);
  if (p.replyTo) lines.push(`[in reply to ${p.replyTo.author ? `@${p.replyTo.author}` : 'a post'}: "${p.replyTo.text.slice(0, 400)}"]`);
  if (p.quoted) lines.push(`[quoting ${p.quoted.author ? `@${p.quoted.author}` : 'a post'}: "${p.quoted.text.slice(0, 600)}"]`);
  for (const ph of p.photos) lines.push(showPhotos ? `[photo shown below${ph.alt ? ` — alt text: ${ph.alt}` : ''}]` : `[photo not shown${ph.alt ? ` — alt text: ${ph.alt}` : ''}]`);
  if (p.videos) lines.push(`[${p.videos} video${p.videos === 1 ? '' : 's'} — not transcribed]`);
  lines.push('</post>');
  return lines.join('\n');
}

export interface Account { name: string; handle: string; note?: string }
const aboutLine = (acct: Account) => (acct.note ? `\nAbout this account: ${acct.note}` : '');

/** First request: every new post as text. */
export function postsPrompt(acct: Account, posts: XPost[], readAt: Date): string {
  return `Account: @${acct.handle} (${acct.name}). Bets in these posts are "own" with who = "${acct.name}", unless a rule says otherwise.${aboutLine(acct)}
Read on: ${etStamp(readAt.toISOString())}

Posts, oldest first:

${posts.map((p) => postBlock(p, false)).join('\n\n')}`;
}

/** Second request: only the posts whose pick is in a photo, with the photos. */
export function photosContent(acct: Account, posts: XPost[], maxImages = MAX_IMAGES): { content: ContentBlock[]; images: number } {
  const blocks: ContentBlock[] = [{
    type: 'text',
    text: `Account: @${acct.handle} (${acct.name}). Bets in these posts are "own" with who = "${acct.name}", unless a rule says otherwise.${aboutLine(acct)}
These posts' picks are in their photos, which are shown after each post. Read the bets from the photos and the words. image_checks must be empty.`,
  }];
  let images = 0;
  for (const p of posts) {
    // Once some photos are in, a post whose photos don't all fit is left out rather than sent
    // half-shown (its bet would be guessed). The first post always goes, up to the cap.
    if (images > 0 && images + p.photos.length > maxImages) continue;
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
// Batches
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
  // A pick that can't load (no teams and no game found) is skipped, not the whole post or batch.
  const all = postFiles(batch, matched, post);
  const f = all.input.bets.length ? dropBadBets(all.input, all.matched) : { ...all, skipped: [] };
  const desired = buildDesired(f.input, f.matched, { handicapperId: ctx.handicapperId, hosts: [ctx.name], byName: ctx.byName, startedAt: new Date(post.created_at), now: opts.now });
  // The moment is the post itself, not the quote the bets came from.
  desired.moments = desired.moments.map((m) => ({ ...m, text: post.text || m.text }));
  const plan = planLoad(asPlanned(existing), desired, { episodeId: '', force: opts.force, newId: opts.newId });
  return { plan, desired, skipped: f.skipped };
}

/** The row a new X moment is inserted as. */
export const xMomentRow = (post: XPost) => (m: MomentRow) => ({
  id: m.id, handicapper_id: m.handicapper_id, source_kind: 'x', episode_id: null, t_seconds: null,
  post_url: post.url, external_id: post.id, posted_at: m.posted_at, text: m.text,
});

export interface LoadResult { posts: number; postsWithBets: number; changes: number; ideas: number; confirmed: number; needsReview: number; matched: number; blocked: string[]; lines: string[]; /** Every idea the loaded posts now have (for new_call alerts). */ ideaIds: string[] }

/** Load (or, dry, plan) a whole batch. Only posts with bets, or with a stored moment, are touched. */
export async function loadBatch(db: Db, batch: BatchFile, matched: MatchedFile, ctx: LoadCtx, opts: { dry: boolean; force?: boolean }): Promise<LoadResult> {
  if (matched.bets.length !== batch.bets.length) throw new Error(`${batch.source.batch}: ${batch.bets.length} bets but ${matched.bets.length} matched`);
  const ids = batch.posts.map((p) => p.id);
  const stored = ids.length
    ? await db<{ external_id: string }[]>('GET', `moments?source_kind=eq.x&external_id=in.(${ids.join(',')})&select=external_id`, undefined, '')
    : [];
  const storedIds = new Set(stored.map((r) => r.external_id));
  const res: LoadResult = { posts: batch.posts.length, postsWithBets: 0, changes: 0, ideas: 0, confirmed: 0, needsReview: 0, matched: 0, blocked: [], lines: [], ideaIds: [] };
  const plans: { post: XPost; plan: Plan; existing: Existing }[] = [];
  for (const post of batch.posts) {
    const hasBets = batch.bets.some((b) => b.post_id === post.id);
    if (!hasBets && !storedIds.has(post.id)) continue;
    if (hasBets) res.postsWithBets++;
    const existing = storedIds.has(post.id) ? await readExistingWith(db, { post: post.id }) : emptyExistingX();
    const { plan, skipped } = planPost(batch, matched, post, existing, ctx, { force: opts.force });
    for (const k of skipped) res.lines.push(`  post ${post.id}: skipped "${k.selection}" (${k.problems.join('; ')})`);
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
        await applyPlanWith(db, plan, created, xMomentRow(post));
      } catch (e) {
        // Undo only what this post's load inserted.
        if (created.ideas.length) await db('DELETE', `bet_ideas?id=in.(${created.ideas.join(',')})`).catch(() => {});
        if (created.moments.length) await db('DELETE', `moments?id=in.(${created.moments.join(',')})`).catch(() => {});
        throw e;
      }
    }
    const after = applyInMemory(asPlanned(existing), plan);
    res.ideas += after.ideas.length;
    res.ideaIds.push(...after.ideas.map((i) => i.id));
    res.confirmed += after.ideas.filter((i) => i.review_status === 'confirmed').length;
    res.needsReview += after.ideas.filter((i) => i.review_status === 'needs_review').length;
    res.matched += after.ideas.filter((i) => i.match_status === 'matched').length;
  }
  return res;
}

export const emptyExistingX = (): Existing => ({ moments: [], ideas: [], legs: [], reasons: [], snapshots: [], log: [], takes: {}, notifications: {}, momentReplies: {}, momentReactions: {}, saves: {} });

/** Pass 1 (all posts, text) and, if it flags any, pass 2 (those posts' photos). Each pass is checked against the budget first. */
export async function extractBatch(a: {
  client: ClaudeClient; slug: string; acct: XAccount; name: string; posts: XPost[]; readAt: Date; user: string;
  budget: SpendGuard; log: (s: string) => void; past: { input: number; output: number }[];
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
    const { content, images } = photosContent({ name: a.name, handle: a.acct.handle, note: a.acct.note }, flagged, a.acct.maxImages ?? MAX_IMAGES);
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


const maxPost = (posts: XPost[]) => sortPosts(posts).at(-1)!;
export { maxPost };
