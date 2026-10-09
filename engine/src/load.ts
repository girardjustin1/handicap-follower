/**
 * Load one episode's extracted + matched bets into Supabase.
 *
 *   pnpm load out/<video id>.bets.json      (reads out/<video id>.matched.json next to it)
 *
 * Writes episodes, moments, bet_ideas, bet_legs, idea_reasons, line_snapshots and one
 * ingest_jobs row (or, with INGEST_JOB_ID set by ingest.ts, updates that row), with the
 * secret key through PostgREST. Idempotent: an episode that is already loaded has its
 * moments deleted (which cascades to ideas, legs, reasons and line snapshots) and
 * reinserted. Prints statuses and counts only — never keys.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

process.loadEnvFile(new URL('../../.env', import.meta.url));

// Accept either the base URL or one ending in /rest/v1 (as copied from the dashboard).
const SB = process.env.SUPABASE_URL!.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SB || !KEY) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');

const CAPTIONS = new URL('../../episodes/captions/', import.meta.url);

// Which seeded handicapper a YouTube channel belongs to, and who hosts it (a host's
// own picks are not "guest" picks).
const CHANNELS: { match: RegExp; slug: string; hosts: string[] }[] = [
  { match: /kostos/i, slug: 'kostos', hosts: ['Nick Kostos'] },
  { match: /all in sports/i, slug: 'allin', hosts: ['Million Dollar Marco', 'Tony Sharp'] },
];

const SPORTS = ['NFL', 'NCAAF', 'MLB', 'NBA', 'NHL'];
const ATTRIBUTIONS = ['own', 'guest', 'lean'];
const BET_TYPES = ['spread', 'moneyline', 'total', 'player_prop', 'anytime_td', 'teaser', 'parlay'];
const BOOKS = ['draftkings', 'fanduel', 'betmgm', 'caesars'];
const LINK_DEPTHS = ['slip', 'event', 'none'];
const CONFIRM_AT = 0.75;

// ---------------------------------------------------------------------------
// Input shapes (bets.json from extract.ts, matched.json from match.ts)
// ---------------------------------------------------------------------------

interface Leg { sport: string; away: string; home: string; game_date: string; selection: string; stated_line: number | null }
interface Bet {
  who: string; attribution: string; bet_type: string; legs: Leg[];
  teaser_points: number | null; stated_price: number | null;
  quote: string; t: number; reasons: { text: string; t: number | null }[];
  confidence: number; notes?: string;
}
interface BookPrice { line: number | null; price: number; updated_at?: string; link?: { depth: string; url: string | null } }
interface MatchedLeg extends Leg {
  match: 'matched' | 'ambiguous' | 'unmatched';
  away_abbr?: string; home_abbr?: string; starts_at?: string;
  rundown?: { event_id: string; market_id: number | null; market: string | null };
  priced?: { participant: string; participant_id?: number; books: Record<string, BookPrice | null> } | null;
}
interface BetsFile {
  source: { title: string; videoUrl: string; videoId: string; aired: string };
  usage?: { cost_usd?: number };
  bets: Bet[];
}

// ---------------------------------------------------------------------------
// PostgREST
// ---------------------------------------------------------------------------

class RestError extends Error {}

async function rest<T = unknown>(method: string, path: string, body?: unknown, prefer = 'return=minimal'): Promise<T> {
  const res = await fetch(`${SB}/rest/v1/${path}`, {
    method,
    headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: prefer },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new RestError(`${method} ${path.split('?')[0]}: HTTP ${res.status} ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}
const insert = (table: string, rows: object[]) => (rows.length ? rest('POST', table, rows) : Promise.resolve(null));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tsv(name: string) {
  return readFileSync(new URL(name, CAPTIONS), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.split('\t'));
}

/** A stable 2–4 letter abbreviation for a team the matcher could not find. */
function abbreviate(name: string) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.slice(0, 4).map((w) => w[0]).join('').toUpperCase();
  const w = (words[0] ?? 'TBD').toUpperCase();
  return w.length <= 4 ? w.padEnd(2, 'X') : w.slice(0, 3);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function validate(input: BetsFile, matched: { bets: (Bet & { legs: MatchedLeg[] })[] }) {
  const errs: string[] = [];
  if (!isStr(input.source?.videoId) || !isStr(input.source?.videoUrl)) errs.push('source.videoId / videoUrl missing');
  if (!Array.isArray(input.bets)) errs.push('bets is not an array');
  if (!Array.isArray(matched.bets)) errs.push('matched bets is not an array');
  if (errs.length) return errs;
  if (matched.bets.length !== input.bets.length) errs.push(`bets.json has ${input.bets.length} bets, matched.json has ${matched.bets.length}`);
  input.bets.forEach((b, i) => {
    const at = `bet ${i} (${b.legs?.[0]?.selection ?? '?'})`;
    const m = matched.bets[i];
    if (!ATTRIBUTIONS.includes(b.attribution)) errs.push(`${at}: attribution ${b.attribution}`);
    if (!BET_TYPES.includes(b.bet_type)) errs.push(`${at}: bet_type ${b.bet_type}`);
    if (!isStr(b.who)) errs.push(`${at}: who missing`);
    if (!isStr(b.quote)) errs.push(`${at}: quote missing`);
    if (!Number.isInteger(b.t) || b.t < 0) errs.push(`${at}: t ${b.t}`);
    if (!isNum(b.confidence) || b.confidence < 0 || b.confidence > 1) errs.push(`${at}: confidence ${b.confidence}`);
    if (b.stated_price !== null && !Number.isInteger(b.stated_price)) errs.push(`${at}: stated_price ${b.stated_price}`);
    if (b.teaser_points !== null && !isNum(b.teaser_points)) errs.push(`${at}: teaser_points ${b.teaser_points}`);
    if (!Array.isArray(b.legs) || !b.legs.length) errs.push(`${at}: no legs`);
    if (!Array.isArray(b.reasons)) errs.push(`${at}: reasons not an array`);
    for (const r of b.reasons ?? []) if (!isStr(r.text)) errs.push(`${at}: empty reason`);
    if (m && (m.t !== b.t || m.legs?.length !== b.legs?.length)) errs.push(`${at}: matched.json bet does not line up`);
    b.legs?.forEach((l, j) => {
      if (!SPORTS.includes(l.sport)) errs.push(`${at} leg ${j}: sport ${l.sport}`);
      if (!isStr(l.away) || !isStr(l.home)) errs.push(`${at} leg ${j}: teams missing`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.game_date ?? '')) errs.push(`${at} leg ${j}: game_date ${l.game_date}`);
      if (!isStr(l.selection)) errs.push(`${at} leg ${j}: selection missing`);
      const ml = m?.legs?.[j];
      if (ml && !['matched', 'ambiguous', 'unmatched'].includes(ml.match)) errs.push(`${at} leg ${j}: match ${ml.match}`);
    });
  });
  return errs;
}

/** A leg is matched only if TheRundown found the game *and* at least one book priced it. */
function legStatus(l: MatchedLeg) {
  if (l.match === 'unmatched' || !l.rundown) return 'unmatched';
  const priced = l.priced && Object.values(l.priced.books).some((b) => b && isNum(b.price));
  return l.match === 'matched' && priced ? 'matched' : 'ambiguous';
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

const file = process.argv[2];
if (!file) throw new Error('usage: pnpm load out/<video id>.bets.json');
const matchedFile = file.replace(/\.bets\.json$/, '.matched.json');
if (!existsSync(file) || !existsSync(matchedFile)) throw new Error(`need both ${file} and ${matchedFile} (run pnpm match first)`);

const input = JSON.parse(readFileSync(file, 'utf8')) as BetsFile;
const matched = JSON.parse(readFileSync(matchedFile, 'utf8')) as { bets: (Bet & { legs: MatchedLeg[] })[] };
const problems = validate(input, matched);
if (problems.length) {
  console.error(`invalid input (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const videoId = input.source.videoId;
const meta = tsv('index.tsv').find((r) => r[0] === videoId); // id, channel, upload_date, title, duration
const start = tsv('starts.tsv').find((r) => r[0] === videoId); // id, release_timestamp, timestamp
if (!start) throw new Error(`${videoId}: no row in episodes/captions/starts.tsv`);
const startSec = Number(start[1] !== 'NA' ? start[1] : start[2]);
if (!Number.isFinite(startSec)) throw new Error(`${videoId}: bad start timestamp in starts.tsv`);
const startedAt = new Date(startSec * 1000);

// Episodes without captions metadata came from a saved .md transcript; their title still names the show.
const channelText = meta?.[1] ?? input.source.title;
const channel = CHANNELS.find((c) => c.match.test(channelText));
if (!channel) throw new Error(`${videoId}: no handicapper for channel "${channelText}"`);
const title = meta?.[3] ?? input.source.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
const duration = meta?.[4] && /^\d+$/.test(meta[4]) ? Number(meta[4]) : null;

const handicappers = await rest<{ id: string; slug: string; name: string }[]>('GET', 'handicappers?select=id,slug,name', undefined, '');
const show = handicappers.find((h) => h.slug === channel.slug);
if (!show) throw new Error(`handicapper ${channel.slug} is not seeded`);
// A guest who is also a handicapper we follow (Pizzola, Kanell, Abebefe) is linked by exact name.
const byName = new Map(handicappers.filter((h) => h.id !== show.id).map((h) => [h.name.toLowerCase(), h.id]));

// Run by ingest.ts, the job row already exists (INGEST_JOB_ID): update it rather than adding
// another. ingest.ts owns that row's cost (Whisper + extract), so it is not overwritten here.
async function recordJob(job: Record<string, unknown>) {
  const id = process.env.INGEST_JOB_ID;
  if (!id) return insert('ingest_jobs', [job]);
  const { stage, picks_found, needs_review, error } = job;
  return rest('PATCH', `ingest_jobs?id=eq.${encodeURIComponent(id)}`, { stage, picks_found, needs_review, error, external_id: videoId });
}

let episodeId: string | null = null;
const summary = { moments: 0, ideas: 0, legs: 0, reasons: 0, snapshots: 0, needs_review: 0 };
try {
  // Episode: upsert on the YouTube id, then clear what an earlier load wrote.
  const [ep] = await rest<{ id: string }[]>(
    'POST',
    'episodes?on_conflict=external_id&select=id',
    [{ handicapper_id: show.id, external_id: videoId, title, video_url: input.source.videoUrl, started_at: startedAt.toISOString(), duration_sec: duration }],
    'resolution=merge-duplicates,return=representation',
  );
  episodeId = ep.id;
  await rest('DELETE', `moments?episode_id=eq.${episodeId}`);

  // Moments: one per distinct timestamp; bets said in the same breath share it.
  const momentByT = new Map<number, { id: string; quotes: string[] }>();
  for (const b of input.bets) {
    const m = momentByT.get(b.t) ?? { id: randomUUID(), quotes: [] };
    if (!m.quotes.includes(b.quote.trim())) m.quotes.push(b.quote.trim());
    momentByT.set(b.t, m);
  }
  const moments = [...momentByT].map(([t, m]) => ({
    id: m.id, handicapper_id: show.id, source_kind: 'youtube', episode_id: episodeId, t_seconds: t,
    posted_at: new Date(startedAt.getTime() + t * 1000).toISOString(), text: m.quotes.join(' '),
  }));

  const ideas: object[] = [];
  const legs: object[] = [];
  const reasons: object[] = [];
  const snapshots: object[] = [];
  const now = new Date().toISOString();

  input.bets.forEach((b, i) => {
    const mlegs = matched.bets[i].legs;
    const statuses = mlegs.map(legStatus);
    const matchStatus = statuses.every((s) => s === 'matched') ? 'matched' : statuses.includes('ambiguous') ? 'ambiguous' : 'unmatched';
    const review = b.confidence >= CONFIRM_AT && b.attribution !== 'lean' ? 'confirmed' : 'needs_review';
    if (review === 'needs_review') summary.needs_review++;
    const isHost = channel.hosts.some((h) => h.toLowerCase() === b.who.trim().toLowerCase());
    const ideaId = randomUUID();
    ideas.push({
      id: ideaId,
      handicapper_id: show.id,
      moment_id: momentByT.get(b.t)!.id,
      attribution: b.attribution,
      // Guests always carry their name; so does a guest's lean, so it is not shown as the host's.
      guest_name: b.attribution === 'guest' || !isHost ? b.who.trim() : null,
      guest_handicapper_id: byName.get(b.who.trim().toLowerCase()) ?? null,
      bet_type: b.bet_type,
      teaser_points: b.teaser_points,
      stated_price: b.stated_price,
      match_status: matchStatus,
      market_label: mlegs[0].rundown?.market ?? null,
      review_status: review,
      extraction_confidence: b.confidence,
    });

    mlegs.forEach((l, position) => {
      const found = l.match !== 'unmatched' && l.rundown;
      const legId = randomUUID();
      legs.push({
        id: legId,
        idea_id: ideaId,
        position,
        sport: l.sport,
        away: l.away,
        home: l.home,
        away_abbr: found && l.away_abbr ? l.away_abbr : abbreviate(l.away),
        home_abbr: found && l.home_abbr ? l.home_abbr : abbreviate(l.home),
        starts_at: found && l.starts_at ? l.starts_at : `${l.game_date}T17:00:00Z`,
        selection: l.selection,
        stated_line: l.stated_line,
        rundown_event_id: found ? l.rundown!.event_id : null,
        rundown_market_id: found ? l.rundown!.market_id : null,
        rundown_participant_id: l.priced?.participant_id != null ? String(l.priced.participant_id) : null,
      });
      for (const [book, p] of Object.entries(l.priced?.books ?? {})) {
        if (!p || !isNum(p.price) || !BOOKS.includes(book)) continue;
        snapshots.push({
          idea_id: ideaId,
          leg_id: legId,
          book,
          line: p.line,
          price: Math.round(p.price),
          link_depth: LINK_DEPTHS.includes(p.link?.depth ?? '') ? p.link!.depth : 'none',
          link_url: p.link?.url ?? null,
          captured_at: p.updated_at ?? now,
        });
      }
    });

    b.reasons.forEach((r, position) =>
      reasons.push({ idea_id: ideaId, position, text: r.text, t_seconds: Number.isInteger(r.t) && r.t! >= 0 ? r.t : null }),
    );
  });

  // Parents before children; ids are generated here so no response ordering is relied on.
  await insert('moments', moments);
  await insert('bet_ideas', ideas);
  await insert('bet_legs', legs);
  await insert('idea_reasons', reasons);
  await insert('line_snapshots', snapshots);
  Object.assign(summary, { moments: moments.length, ideas: ideas.length, legs: legs.length, reasons: reasons.length, snapshots: snapshots.length });

  await recordJob({
    source_kind: 'youtube', handicapper_id: show.id, source_url: input.source.videoUrl, stage: 'done',
    picks_found: ideas.length, needs_review: summary.needs_review, cost_usd: input.usage?.cost_usd ?? null, error: null,
  });
  console.log(
    `${videoId} → ${channel.slug} · ${summary.moments} moments · ${summary.ideas} ideas (${summary.needs_review} need review) · ` +
      `${summary.legs} legs · ${summary.reasons} reasons · ${summary.snapshots} line snapshots`,
  );
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`${videoId}: load failed — ${msg}`);
  // Leave no half-loaded episode behind; record the failure.
  if (episodeId) await rest('DELETE', `moments?episode_id=eq.${episodeId}`).catch(() => {});
  await recordJob({
    source_kind: 'youtube', handicapper_id: show.id, source_url: input.source.videoUrl, stage: 'failed',
    picks_found: 0, needs_review: 0, cost_usd: input.usage?.cost_usd ?? null, error: msg.slice(0, 2000),
  }).catch(() => {});
  process.exit(1);
}
