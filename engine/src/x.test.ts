/**
 * X posts: reading the timeline (since_id paging, rate limits), dedupe, the post → bet
 * mapping, the cursor, and the load plan for an X moment. No network, no Supabase: the
 * X API is a fake fetch and "stored" rows are what a first plan writes (applyInMemory).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyInMemory, emptyExisting, planChanges, type Existing, type MatchedFile } from './load.ts';
import {
  asPlanned, batchId, cleanText, etStamp, idCmp, maxId, newPosts, nextCursor, parsePage, photosContent, planPost, withoutSettled,
  postsPrompt, readTimeline, timelineUrl, toBets, xEstimate, xMomentRow, X_SCHEMA,
  type BatchFile, type TimelinePage, type XPost,
} from './x.ts';

// ---------------------------------------------------------------------------
// Fixtures (made up; the shapes are the X API v2's)
// ---------------------------------------------------------------------------

const tweet = (id: string, text: string, extra: Record<string, unknown> = {}) => ({ id, text, created_at: '2026-10-10T15:00:00.000Z', author_id: '19860307', ...extra });

const page = (ids: string[], next?: string): TimelinePage => ({
  data: ids.map((id) => tweet(id, `post ${id}`)),
  meta: { result_count: ids.length, newest_id: ids[0], oldest_id: ids.at(-1), ...(next ? { next_token: next } : {}) },
});

function fakeX(pages: Record<string, { status?: number; body?: TimelinePage; headers?: Record<string, string> }[]>) {
  const urls: string[] = [];
  const auth: string[] = [];
  const queue = Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, [...v]]));
  const fetch = async (url: string, init: { headers: Record<string, string> }) => {
    urls.push(url);
    auth.push(init.headers.Authorization);
    const token = new URL(url).searchParams.get('pagination_token') ?? 'first';
    const r = queue[token].shift()!;
    return new Response(JSON.stringify(r.body ?? { errors: [{ message: 'nope' }] }), { status: r.status ?? 200, headers: r.headers ?? {} });
  };
  return { fetch, urls, auth };
}

const post = (id: string, text = `post ${id}`, over: Partial<XPost> = {}): XPost => ({
  id, url: `https://x.com/TheKostos/status/${id}`, created_at: '2026-10-10T15:00:00.000Z', text, photos: [], videos: 0, quoted: null, replyTo: null, ...over,
});

const bet = (post_id: string, selection = 'Eagles -3', over: Record<string, unknown> = {}) => ({
  post_id, who: 'Nick Kostos', attribution: 'own', bet_type: 'spread', teaser_points: null, stated_price: null, confidence: 0.9,
  quote: `Give me the ${selection}`, reasons: [{ text: 'Rams secondary is banged up', t: 12 }], notes: '',
  legs: [{ sport: 'NFL', away: 'Los Angeles Rams', home: 'Philadelphia Eagles', game_date: '2026-10-11', selection, stated_line: -3 }],
  ...over,
});

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

describe('x — reading the timeline', () => {
  const base = { userId: '19860307', handle: 'TheKostos', startTime: new Date('2026-10-07T00:00:00Z'), token: 'tok', sleep: async () => {} };

  it('asks for posts after the cursor (since_id), without retweets or replies', () => {
    const u = new URL(timelineUrl({ ...base, sinceId: '2108588717422117163' }, 100));
    assert.equal(u.pathname, '/2/users/19860307/tweets');
    assert.equal(u.searchParams.get('since_id'), '2108588717422117163');
    assert.equal(u.searchParams.get('start_time'), null, 'since_id wins over the window');
    assert.equal(u.searchParams.get('exclude'), 'retweets,replies');
    assert.equal(u.searchParams.get('max_results'), '100');
    assert.match(u.searchParams.get('tweet.fields')!, /note_tweet/);
    assert.match(u.searchParams.get('expansions')!, /attachments\.media_keys/);
  });

  it('uses the --since window only on the first read', () => {
    const u = new URL(timelineUrl({ ...base, sinceId: null }, 100));
    assert.equal(u.searchParams.get('start_time'), '2026-10-07T00:00:00Z');
    assert.equal(u.searchParams.get('since_id'), null);
  });

  it('follows next_token and returns posts oldest first', async () => {
    const x = fakeX({ first: [{ body: page(['30', '29'], 'p2') }], p2: [{ body: page(['28', '10']) }] });
    const r = await readTimeline({ ...base, sinceId: '5', fetch: x.fetch });
    assert.deepEqual(r.posts.map((p) => p.id), ['10', '28', '29', '30'], 'numeric order, not string order');
    assert.equal(r.calls, 2);
    assert.equal(new URL(x.urls[1]).searchParams.get('pagination_token'), 'p2');
    assert.equal(new URL(x.urls[1]).searchParams.get('since_id'), '5', 'every page keeps since_id');
    assert.equal(x.auth[0], 'Bearer tok');
  });

  it('stops at the cap and says so', async () => {
    const x = fakeX({ first: [{ body: page(['9', '8', '7'], 'p2') }], p2: [{ body: page(['6']) }] });
    const r = await readTimeline({ ...base, sinceId: null, fetch: x.fetch, max: 3 });
    assert.equal(r.calls, 1);
    assert.equal(r.truncated, true);
    assert.deepEqual(r.posts.map((p) => p.id), ['7', '8', '9']);
  });

  it('waits out a 429 until x-rate-limit-reset, then retries', async () => {
    const waits: number[] = [];
    const now = 1_000_000_000_000;
    const x = fakeX({ first: [{ status: 429, headers: { 'x-rate-limit-reset': String(now / 1000 + 30), 'x-rate-limit-remaining': '0' } }, { body: page(['1']) }] });
    const r = await readTimeline({ ...base, sinceId: null, fetch: x.fetch, now: () => now, sleep: async (ms) => void waits.push(ms) });
    assert.equal(r.posts.length, 1);
    assert.equal(r.calls, 2);
    assert.deepEqual(waits, [31_000]);
  });

  it('gives up rather than wait more than 15 minutes', async () => {
    const now = 1_000_000_000_000;
    const x = fakeX({ first: [{ status: 429, headers: { 'x-rate-limit-reset': String(now / 1000 + 3600) } }] });
    await assert.rejects(readTimeline({ ...base, sinceId: null, fetch: x.fetch, now: () => now }), /rate limited for 60 min/);
  });

  it('reports an error status without the token', async () => {
    const x = fakeX({ first: [{ status: 401 }] });
    await assert.rejects(readTimeline({ ...base, sinceId: null, fetch: x.fetch }), (e: Error) => /HTTP 401/.test(e.message) && !e.message.includes('tok'));
  });

  it('decodes entities, expands links, drops its own media and quote links, keeps long posts whole', () => {
    const t = tweet('100', 'Bears +3 &amp; over 44.5 https://t.co/a https://t.co/m https://t.co/q', {
      entities: { urls: [
        { start: 0, end: 0, url: 'https://t.co/a', expanded_url: 'https://example.com/card' },
        { start: 0, end: 0, url: 'https://t.co/m', expanded_url: 'https://x.com/TheKostos/status/100/photo/1', media_key: '3_1' },
        { start: 0, end: 0, url: 'https://t.co/q', expanded_url: 'https://x.com/robpizzola/status/55' },
      ] },
    });
    assert.equal(cleanText(t, '55'), 'Bears +3 & over 44.5 https://example.com/card');
    const long = tweet('101', 'short…', { note_tweet: { text: 'the whole long post &lt;3' } });
    assert.equal(cleanText(long, null), 'the whole long post <3');
  });

  it('parses photos, quoted posts and replies; skips retweets', () => {
    const p = parsePage({
      data: [
        tweet('3', 'Tailing this', { referenced_tweets: [{ type: 'quoted', id: '50' }] }),
        tweet('2', 'My card 👇', { attachments: { media_keys: ['3_1', '7_1'] } }),
        tweet('1', 'RT', { referenced_tweets: [{ type: 'retweeted', id: '9' }] }),
      ],
      includes: {
        media: [{ media_key: '3_1', type: 'photo', url: 'https://pbs.twimg.com/media/a.jpg', alt_text: 'bet slip' }, { media_key: '7_1', type: 'video' }],
        tweets: [{ id: '50', text: 'Bears +3', created_at: '2026-10-10T14:00:00Z', author_id: '77' }],
        users: [{ id: '77', username: 'robpizzola' }],
      },
    }, 'TheKostos');
    assert.deepEqual(p.map((x) => x.id), ['2', '3']);
    assert.deepEqual(p[0].photos, [{ key: '3_1', url: 'https://pbs.twimg.com/media/a.jpg', alt: 'bet slip' }]);
    assert.equal(p[0].videos, 1);
    assert.deepEqual(p[1].quoted, { author: 'robpizzola', text: 'Bears +3' });
    assert.equal(p[1].url, 'https://x.com/TheKostos/status/3');
  });

  it('compares post ids as numbers', () => {
    assert.equal(idCmp('9', '10'), -1);
    assert.equal(maxId(['2108588717422117163', '2108588717422117199', null, '99']), '2108588717422117199');
  });
});

// ---------------------------------------------------------------------------
// Dedupe and the cursor
// ---------------------------------------------------------------------------

const batchOf = (slug: string, posts: XPost[], bets: BatchFile['bets'] = []): BatchFile => ({
  source: { kind: 'x', slug, handle: 'TheKostos', user_id: '19860307', batch: batchId(slug, posts), newest_id: maxId(posts.map((p) => p.id))!, oldest_id: posts[0].id, read_at: '2026-10-10T16:00:00Z' },
  model: 'claude-opus-5-5', usage: { input_tokens: 1, output_tokens: 1, cost_usd: 0 }, passes: [], seconds: 1, posts, image_checks: [], bets,
});

describe('x — dedupe and cursor', () => {
  it('never re-sends a post that is in a batch file or already a moment', () => {
    const read = [post('10'), post('11'), post('12'), post('13')];
    const fresh = newPosts(read, [batchOf('kostos', [post('10'), post('11')])], new Set(['12']));
    assert.deepEqual(fresh.map((p) => p.id), ['13']);
  });

  it('batch id is the slug and the newest post id', () => {
    assert.equal(batchId('kostos', [post('9'), post('100'), post('20')]), 'kostos-100');
  });

  it('moves to the newest post read only when every post read is loaded or stored', () => {
    const read = [post('10'), post('11'), post('12')];
    assert.equal(nextCursor('5', read, [batchOf('kostos', [post('10'), post('11')])], new Set(['12'])), '12');
    assert.equal(nextCursor('5', read, [batchOf('kostos', [post('10')])], new Set()), '5', 'posts 11 and 12 are not loaded yet');
    assert.equal(nextCursor(null, [], [], new Set()), null, 'nothing read, nothing loaded');
    assert.equal(nextCursor('5', [], [batchOf('kostos', [post('8')])], new Set()), '8', 'a batch loaded later still moves it');
    assert.equal(nextCursor('50', [], [batchOf('kostos', [post('8')])], new Set()), '50', 'never backwards');
  });
});

// ---------------------------------------------------------------------------
// Extraction mapping
// ---------------------------------------------------------------------------

describe('x — post → bet mapping', () => {
  it('ties each bet to its post, drops bets for posts not in the batch, orders by post', () => {
    const posts = [post('10'), post('20')];
    const logs: string[] = [];
    const out = toBets({ bets: [bet('20', 'Bears +3'), bet('99', 'Ghost -1'), bet('10', 'Eagles -3'), bet('20', 'Over 44.5')] as never, image_checks: [] }, posts, (s) => logs.push(s));
    assert.deepEqual(out.map((b) => [b.post_id, b.legs[0].selection]), [['10', 'Eagles -3'], ['20', 'Bears +3'], ['20', 'Over 44.5']]);
    assert.ok(out.every((b) => b.t === 0), 'a post has no timeline: t 0');
    assert.ok(out.every((b) => b.reasons.every((r) => r.t === null)), 'reasons carry no second');
    assert.match(logs[0], /post 99/);
  });

  it('uses extract.ts\'s bet schema with post_id instead of t', () => {
    const item = X_SCHEMA.properties.bets.items;
    assert.ok(item.required.includes('post_id'));
    assert.ok(!(item.required as readonly string[]).includes('t'));
    assert.ok('legs' in item.properties && 'confidence' in item.properties && !('t' in item.properties));
  });

  it('prompts with every post, its US-Eastern time, quotes and unseen photos', () => {
    const text = postsPrompt({ name: 'Nick Kostos', handle: 'TheKostos' }, [
      post('10', 'Tailing this', { quoted: { author: 'robpizzola', text: 'Bears +3' } }),
      post('11', 'My card 👇', { photos: [{ key: 'k', url: 'https://pbs.twimg.com/media/a.jpg', alt: null }] }),
    ], new Date('2026-10-10T16:00:00Z'));
    assert.match(text, /<post id="10" at="2026-10-10 11:00 ET \(Sat\)">/);
    assert.match(text, /\[quoting @robpizzola: "Bears \+3"\]/);
    assert.match(text, /\[photo not shown\]/);
    assert.ok(!text.includes('pbs.twimg.com'), 'photo URLs are not in the text pass');
  });

  it('sends photos only in the photo pass, capped', () => {
    const many = post('11', 'card', { photos: Array.from({ length: 5 }, (_, i) => ({ key: `k${i}`, url: `https://pbs.twimg.com/media/${i}.jpg`, alt: null })) });
    const { content, images } = photosContent({ name: 'Nick Kostos', handle: 'TheKostos' }, [many], 3);
    assert.equal(images, 3);
    assert.equal(content.filter((b) => b.type === 'image').length, 3);
  });

  it('leaves out a later post whose photos would not all fit', () => {
    const ph = (id: string, n: number) => post(id, 'slip', { photos: Array.from({ length: n }, (_, i) => ({ key: `${id}${i}`, url: `https://pbs.twimg.com/media/${id}-${i}.jpg`, alt: null })) });
    const { content, images } = photosContent({ name: 'TJ Jordan', handle: 'thomasjordaniv' }, [ph('1', 2), ph('2', 2), ph('3', 1)], 3);
    assert.equal(images, 3);
    const text = content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('\n');
    assert.match(text, /<post id="1"/);
    assert.ok(!/<post id="2"/.test(text), 'post 2 (2 photos, 1 slot left) is left out');
    assert.match(text, /<post id="3"/);
  });

  it("adds an account's own rule to both passes", () => {
    const acct = { name: 'TJ Jordan', handle: 'thomasjordaniv', note: 'Pick\'em slips are parlays.' };
    assert.match(postsPrompt(acct, [post('1', 'NFL PrizePicks 🎯')], new Date('2026-10-22T16:00:00Z')), /About this account: Pick'em slips are parlays\./);
    const { content } = photosContent(acct, [post('1', 'slip', { photos: [{ key: 'k', url: 'https://pbs.twimg.com/media/a.jpg', alt: null }] })]);
    assert.match((content[0] as { text: string }).text, /About this account: Pick'em slips are parlays\./);
    assert.ok(!/About this account/.test(postsPrompt({ name: 'Nick Kostos', handle: 'TheKostos' }, [post('1', 'x')], new Date())));
  });

  it('estimates output from past X batches, else ≈ input with a floor', () => {
    assert.equal(xEstimate(2000, []).outputTokens, 4000);
    assert.equal(xEstimate(10_000, []).outputTokens, 10_000);
    assert.equal(xEstimate(10_000, [{ input: 4000, output: 2000 }]).outputTokens, 5000);
    assert.equal(xEstimate(5000, [{ input: 5000, output: 20 }]).outputTokens, 4000, 'a no-bet batch never lowers the floor');
    assert.equal(xEstimate(10_000, []).totalUsd.toFixed(2), '0.24');
  });

  it('formats US-Eastern time across DST', () => {
    assert.equal(etStamp('2026-10-10T16:00:00Z'), '2026-10-10 12:00 ET (Sat)');
    assert.equal(etStamp('2026-12-10T16:00:00Z'), '2026-12-10 11:00 ET (Thu)');
  });
});

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

const ctx = { handicapperId: 'h-kostos', name: 'Nick Kostos', byName: new Map([['rob pizzola', 'h-pizzola']]) };
const books = { draftkings: { line: -3, price: -110, updated_at: '2026-10-10T15:00:00Z', link: { depth: 'event', url: 'https://dk/e' } }, fanduel: null, betmgm: null, caesars: null };

function fixture() {
  const posts = [post('10', 'Eagles -3 is the play today. Rams secondary is banged up.'), post('11', 'Dodgers are unbelievable')];
  const bets = toBets({ bets: [bet('10')] as never, image_checks: [] }, posts);
  const batch = batchOf('kostos', posts, bets);
  const matched: MatchedFile = {
    bets: bets.map((b) => ({ ...b, legs: [{ ...b.legs[0], away_abbr: 'LAR', home_abbr: 'PHI', starts_at: '2026-10-11T17:00:00Z', match: 'matched' as const, rundown: { event_id: 'ev1', market_id: 2, market: 'Point Spread' }, priced: { participant: 'Philadelphia Eagles', participant_id: 79, books } }] })),
  };
  return { posts, batch, matched };
}

let n = 0;
const newId = () => `id-${++n}`;

/** What Supabase holds after a first load: X moments have no t and no episode. */
const asStored = (e: Existing): Existing => ({ ...e, moments: e.moments.map((m) => ({ ...m, t_seconds: null as unknown as number, episode_id: null as unknown as string })) });

describe('x — load', () => {
  it('one moment per post with bets: the post text, its time, no episode', () => {
    const { posts, batch, matched } = fixture();
    const { plan } = planPost(batch, matched, posts[0], emptyExisting(), ctx, { newId });
    assert.equal(plan.momentInserts.length, 1);
    const row = xMomentRow(posts[0])(plan.momentInserts[0]);
    assert.deepEqual(
      { ...row, id: undefined },
      { id: undefined, handicapper_id: 'h-kostos', source_kind: 'x', episode_id: null, t_seconds: null, post_url: 'https://x.com/TheKostos/status/10', external_id: '10', posted_at: '2026-10-10T15:00:00.000Z', text: posts[0].text },
    );
    assert.equal(plan.ideaInserts.length, 1);
    assert.equal(plan.ideaInserts[0].review_status, 'confirmed', '0.9 confidence, own → confirmed, exactly like an episode');
    assert.equal(plan.ideaInserts[0].guest_name, null, 'the account owner is the host');
    assert.equal(plan.ideaInserts[0].match_status, 'matched');
    assert.equal(plan.snapInserts.length, 1);
  });

  it('a pick with no teams and no game is skipped; the post\'s other picks still load', () => {
    const { posts, batch, matched } = fixture();
    const bad = { ...batch.bets[0], legs: [{ ...batch.bets[0].legs[0], selection: 'Mystery ML', away: null, home: null }] } as typeof batch.bets[0];
    batch.bets.push(bad);
    matched.bets.push({ ...bad, legs: [{ ...bad.legs[0], match: 'unmatched' as const }] } as typeof matched.bets[0]);
    const { plan, skipped } = planPost(batch, matched, posts[0], emptyExisting(), ctx, { newId });
    assert.equal(plan.ideaInserts.length, 1, 'the good pick loads');
    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].selection, 'Mystery ML');
    assert.match(skipped[0].problems.join(' '), /teams missing/);
  });

  it('a low-confidence bet needs review; a lean publishes without review, whatever its confidence', () => {
    const { posts, batch, matched } = fixture();
    batch.bets[0] = { ...batch.bets[0], confidence: 0.6 };
    matched.bets[0] = { ...matched.bets[0], confidence: 0.6 };
    assert.equal(planPost(batch, matched, posts[0], emptyExisting(), ctx, { newId }).plan.ideaInserts[0].review_status, 'needs_review');
    batch.bets[0] = { ...batch.bets[0], attribution: 'lean' };
    matched.bets[0] = { ...matched.bets[0], attribution: 'lean' };
    assert.equal(planPost(batch, matched, posts[0], emptyExisting(), ctx, { newId }).plan.ideaInserts[0].review_status, 'confirmed');
  });

  it('reloading the same batch changes nothing (idempotent), and keeps a reviewer\'s decision', () => {
    const { posts, batch, matched } = fixture();
    const first = planPost(batch, matched, posts[0], emptyExisting(), ctx, { newId }).plan;
    let stored = asStored(applyInMemory(emptyExisting(), first));
    assert.equal(planChanges(planPost(batch, matched, posts[0], stored, ctx, { newId }).plan), 0);
    // The owner rejects it in the review queue; a reload keeps that.
    stored = { ...stored, ideas: stored.ideas.map((i) => ({ ...i, review_status: 'rejected' })) };
    const again = planPost(batch, matched, posts[0], stored, ctx, { newId }).plan;
    assert.equal(planChanges(again), 0);
    assert.equal(asPlanned(stored).moments[0].t_seconds, 0, 'a stored X moment plans as t 0');
  });

  it('a post without bets is not loaded', () => {
    const { posts, batch, matched } = fixture();
    assert.equal(planChanges(planPost(batch, matched, posts[1], emptyExisting(), ctx, { newId }).plan), 0);
  });
});

describe('withoutSettled — ✅/❌ lines are results, not picks', () => {
  it('drops the marked lines and keeps the new picks (Blaise, Oct 11)', () => {
    const post = "Here’s my remaining card for today:\n\n👉 Jalen Waddle o49.5recy -118\n👉 Jameson Williams o50.5recy -113\n\nSo far today: 6-2, +3.73\n\n✅ Nabers o54.5recy -114\n✅️ Likely o40.5recy -114\n❌ Vele o35.5recy -112";
    const r = withoutSettled(post);
    assert.equal(r.removed, 3);
    assert.match(r.text, /Jalen Waddle o49.5recy/);
    assert.doesNotMatch(r.text, /Nabers|Likely|Vele/);
  });
  it('a recap keeps only its words', () => {
    assert.deepEqual(withoutSettled('Bang Bang! 🔥💰\n✅️ Kittle Anytime TD'), { text: 'Bang Bang! 🔥💰', removed: 1 });
  });
  it('a post without marks is unchanged', () => {
    assert.deepEqual(withoutSettled('Lions -3\nUnder 47.5'), { text: 'Lions -3\nUnder 47.5', removed: 0 });
  });
});
