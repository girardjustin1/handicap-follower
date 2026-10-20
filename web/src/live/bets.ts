/**
 * Real bets from Supabase, as the app's domain types (Episode, Moment, BetIdea,
 * Leg, Game, Line). Pure mappers first, then the queries. live/source.ts wraps
 * this behind the DataSource interface; App reads it through prototype/liveSync.ts.
 *
 * Rules the mappers follow:
 *   * Missing data stays missing: null / empty / `match.status`, never a guess.
 *     (A matched idea with no price at a book simply has no Line for that book.)
 *   * Ids the router carries: ideas, moments and episodes keep their UUIDs
 *     (#/idea/<uuid>); handicappers use their slug, like live/cappers.ts.
 *   * `linesAreSample` is false — these are TheRundown prices the engine stored.
 *
 * Who can read: signed-in users (RLS role `authenticated`) see every handicapper,
 * episode, moment, line and every bet idea except rejected extractions. Signed
 * out (anon) gets nothing — the init migration's design is "Nothing for anon".
 * Tables: handicappers, episodes, moments, bet_ideas, bet_legs, idea_reasons,
 * current_lines (view, latest price per idea+book), line_snapshots, takes.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BetIdea, BookId, Episode, Game, Leg, Line, Moment, Reason } from '../domain/types';
import type { EpisodeRow, HandicapperRefRow, IdeaRow, LegRow, LineRow, MomentRow, MyTakeRow, Numeric, RawBets } from './rows';

// ---- pure helpers -------------------------------------------------------------------

/** The books the app shows, in display order. Rows for any other book are dropped. */
export const LIVE_BOOKS: readonly BookId[] = ['draftkings', 'fanduel', 'betmgm', 'caesars'];
const isBook = (b: string): b is BookId => (LIVE_BOOKS as readonly string[]).includes(b);

/** numeric → number. PostgREST sends numbers; recorded SQL output may send strings. */
export function num(v: Numeric | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** TheRundown market keys as the engine stores them → words for the match chip. */
const MARKET_NAMES: Record<string, string> = {
  handicap: 'Spread',
  totals: 'Total',
  moneyline: 'Moneyline',
  player_receiving_yards: 'Player receiving yards',
  rushing_yards: 'Rushing yards',
  passing_touchdowns: 'Passing touchdowns',
  touchdowns: 'Touchdowns',
};

export function marketName(key: string | null | undefined): string | undefined {
  if (!key) return undefined;
  const known = MARKET_NAMES[key];
  if (known) return known;
  const words = key.replace(/_/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : undefined;
}

export type SlugOf = (handicapperUuid: string) => string;

/** Handicapper UUID → slug (the app's handicapper id). An unknown UUID stays as-is rather than being guessed. */
export function slugLookup(rows: HandicapperRefRow[]): SlugOf {
  const map = new Map(rows.map((r) => [r.id, r.slug]));
  return (id) => map.get(id) ?? id;
}

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
const newestFirst = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
/** ISO timestamps from Postgres all carry an offset; compare as instants, not strings. */
const ms = (iso: string) => new Date(iso).getTime();

// ---- mappers ------------------------------------------------------------------------

export function rowToEpisode(r: EpisodeRow, slugOf: SlugOf): Episode {
  return {
    id: r.id,
    handicapperId: slugOf(r.handicapper_id),
    title: r.title,
    videoUrl: r.video_url,
    startedAt: r.started_at,
    durationSec: r.duration_sec,
  };
}

/** Shown for a team the show didn't name (stored as null). */
export const UNNAMED_TEAM = 'TBD';

export function rowToGame(r: LegRow): Game {
  return {
    sport: r.sport,
    away: r.away ?? UNNAMED_TEAM,
    home: r.home ?? UNNAMED_TEAM,
    awayAbbr: r.away_abbr ?? UNNAMED_TEAM,
    homeAbbr: r.home_abbr ?? UNNAMED_TEAM,
    startsAt: r.starts_at,
  };
}

export function rowToLeg(r: LegRow): Leg {
  return { game: rowToGame(r), selection: r.selection, statedLine: num(r.stated_line), result: r.result === 'void' ? 'push' : (r.result ?? 'pending') };
}

/** One stored price → a Line. Unknown books → null. A `none` link carries no URL (the stored one is a homepage). */
export function rowToLine(r: LineRow): Line | null {
  if (!isBook(r.book)) return null;
  const url = r.link_depth !== 'none' && r.link_url ? r.link_url : undefined;
  return { book: r.book, line: num(r.line), price: r.price, link: url ? { depth: r.link_depth, url } : { depth: r.link_depth } };
}

/** Latest row per book, in LIVE_BOOKS order. */
function latestPerBook(rows: LineRow[]): { lines: Line[]; asOf: string | null } {
  const best = new Map<BookId, LineRow>();
  for (const r of rows) {
    if (!isBook(r.book)) continue;
    const cur = best.get(r.book);
    if (!cur || ms(r.captured_at) > ms(cur.captured_at)) best.set(r.book, r);
  }
  const kept = LIVE_BOOKS.flatMap((b) => (best.has(b) ? [best.get(b)!] : []));
  const asOf = kept.reduce<string | null>((a, r) => (!a || ms(r.captured_at) > ms(a) ? r.captured_at : a), null);
  return { lines: kept.map(rowToLine).filter((l): l is Line => !!l), asOf };
}

/** A youtube moment needs its episode and offset; an X moment needs its post URL; a Discord moment needs nothing more. Anything else is skipped. */
export function rowToMoment(r: MomentRow, slugOf: SlugOf): Moment | null {
  let source: Moment['source'];
  if (r.source_kind === 'youtube' && r.episode_id && r.t_seconds !== null) source = { kind: 'youtube', episodeId: r.episode_id, t: r.t_seconds };
  else if (r.source_kind === 'x' && r.post_url) source = { kind: 'x', url: r.post_url };
  else if (r.source_kind === 'discord') source = { kind: 'discord', channel: discordChannel(r.source_label) };
  else return null;
  const ideas = [...(r.bet_ideas ?? [])].sort(ideaOrder);
  return { id: r.id, handicapperId: slugOf(r.handicapper_id), source, postedAt: r.posted_at, text: r.text, ideaIds: ideas.map((i) => i.id) };
}

/** Ideas inside one moment: in the order the engine wrote them. */
const ideaOrder = (a: IdeaRow, b: IdeaRow) => ms(a.created_at) - ms(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A BetIdea plus what the database knows that the design type doesn't. Assignable to BetIdea. */
export interface LiveIdea extends BetIdea {
  linesAreSample: false;
  reviewStatus: 'needs_review' | 'confirmed';
  /** TheRundown market key as stored (e.g. `handicap`); `match.market` is its display name. */
  marketKey: string | null;
  extractionConfidence: number | null;
  /** When the newest price in `lines` (or `legLines`) was captured; null with no prices. */
  linesAsOf: string | null;
  /**
   * Multi-leg ideas (teasers, parlays): the latest price per book for each leg,
   * in leg order. The engine stores no combined price, so `lines` stays empty
   * for them unless a snapshot without a leg is stored. Single-leg: undefined.
   */
  legLines?: Line[][];
  /** The bet was voided (stake returned). `result` shows it as 'push', the closest state the app has. */
  voided: boolean;
  gradedAt: string | null;
  createdAt: string;
}

export interface IdeaContext {
  slugOf: SlugOf;
  /** Offset of the idea's own moment — a reason at the same second needs no timestamp link. */
  momentT: number | null;
  /** Price rows for this idea (current_lines, or line_snapshots for multi-leg ideas). */
  lines: LineRow[];
  myVote?: 'tail' | 'fade' | null;
}

export function rowToIdea(r: IdeaRow, ctx: IdeaContext): LiveIdea {
  const legRows = [...(r.bet_legs ?? [])].sort(byPosition);
  const reasons: Reason[] = [...(r.idea_reasons ?? [])].sort(byPosition).map((x) =>
    x.t_seconds !== null && x.t_seconds !== ctx.momentT ? { text: x.text, t: x.t_seconds } : { text: x.text },
  );

  const own = ctx.lines.filter((l) => l.idea_id === r.id);
  let lines: Line[];
  let asOf: string | null;
  let legLines: Line[][] | undefined;
  if (legRows.length > 1) {
    const combined = latestPerBook(own.filter((l) => l.leg_id === null));
    const perLeg = legRows.map((leg) => latestPerBook(own.filter((l) => l.leg_id === leg.id)));
    lines = combined.lines;
    legLines = perLeg.map((p) => p.lines);
    asOf = [combined.asOf, ...perLeg.map((p) => p.asOf)].reduce<string | null>((a, x) => (x && (!a || ms(x) > ms(a)) ? x : a), null);
  } else {
    ({ lines, asOf } = latestPerBook(own));
  }

  const market = marketName(r.market_label);
  const teaser = num(r.teaser_points);
  const idea: LiveIdea = {
    id: r.id,
    handicapperId: ctx.slugOf(r.handicapper_id),
    momentId: r.moment_id,
    attribution: r.attribution,
    betType: r.bet_type,
    legs: legRows.map(rowToLeg),
    statedPrice: r.stated_price,
    reasons,
    match: market ? { status: r.match_status, market } : { status: r.match_status },
    lines,
    linesAreSample: false,
    tails: r.tails,
    fades: r.fades,
    comments: r.comments,
    result: r.result === 'void' ? 'push' : r.result,
    reviewStatus: r.review_status === 'confirmed' ? 'confirmed' : 'needs_review',
    marketKey: r.market_label,
    extractionConfidence: num(r.extraction_confidence),
    linesAsOf: asOf,
    voided: r.result === 'void',
    gradedAt: r.graded_at,
    createdAt: r.created_at,
  };
  if (r.guest_name) idea.guestName = r.guest_name;
  if (r.guest_handicapper_id) idea.guestId = ctx.slugOf(r.guest_handicapper_id);
  if (teaser !== null) idea.teaserPoints = teaser;
  if (legLines) idea.legLines = legLines;
  if (ctx.myVote) idea.myVote = ctx.myVote;
  return idea;
}

export interface LiveBets {
  /** Newest broadcast first. */
  episodes: Episode[];
  /** Newest first. */
  moments: Moment[];
  /** Newest moment first; within a moment, in the order the engine wrote them. */
  ideas: LiveIdea[];
}

/** Raw rows → domain objects, newest first. Pure: recorded snapshots go straight through this. */
export function assemble(raw: RawBets): LiveBets {
  const slugOf = slugLookup(raw.handicappers);
  const momentRows = [...raw.moments].sort((a, b) => ms(b.posted_at) - ms(a.posted_at) || newestFirst(a.id, b.id));
  const lineRows = [...raw.currentLines, ...raw.legSnapshots];
  const votes = new Map(raw.myTakes.map((t: MyTakeRow) => [t.idea_id, t.action]));

  const moments: Moment[] = [];
  const ideas: LiveIdea[] = [];
  const seen = new Set<string>();
  for (const mr of momentRows) {
    const m = rowToMoment(mr, slugOf);
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    moments.push(m);
    const momentT = mr.source_kind === 'youtube' ? mr.t_seconds : null;
    for (const ir of [...(mr.bet_ideas ?? [])].sort(ideaOrder)) {
      ideas.push(rowToIdea(ir, { slugOf, momentT, lines: lineRows, myVote: votes.get(ir.id) }));
    }
  }
  const episodes = raw.episodes
    .map((e) => rowToEpisode(e, slugOf))
    .sort((a, b) => ms(b.startedAt) - ms(a.startedAt));
  return { episodes, moments, ideas };
}

/** A timestamped link into an episode's video (the same `&t=` form the fixtures use). */
export function videoAt(episode: Pick<Episode, 'videoUrl'>, t: number): string {
  try {
    const u = new URL(episode.videoUrl);
    u.searchParams.set('t', `${Math.max(0, Math.floor(t))}s`);
    return u.toString();
  } catch {
    return episode.videoUrl;
  }
}

// ---- errors ---------------------------------------------------------------------------

export type LiveErrorKind = 'signed-out' | 'not-found' | 'other';

export class LiveDataError extends Error {
  kind: LiveErrorKind;
  code: string | undefined;
  constructor(kind: LiveErrorKind, message: string, code?: string) {
    super(message);
    this.name = 'LiveDataError';
    this.kind = kind;
    this.code = code;
  }
}

interface PgError {
  code?: string;
  message?: string;
}

/** 42501 = no grant for this role (anon); PGRST301/302 = no / bad JWT. */
function fail(what: string, e: PgError): never {
  if (e.code === '42501' || e.code === 'PGRST301' || e.code === 'PGRST302') {
    throw new LiveDataError('signed-out', 'Sign in to see live bets.', e.code);
  }
  throw new LiveDataError('other', `Couldn’t load ${what}: ${e.message ?? 'unknown error'}`, e.code);
}

// ---- queries --------------------------------------------------------------------------

const MOMENT_COLS = 'id, handicapper_id, source_kind, episode_id, t_seconds, post_url, source_label, posted_at, text';

/** "#🏈-nfl-picks" → "nfl-picks": the channel as people say it (emoji and "#" dropped). */
export function discordChannel(label: string | null | undefined): string | null {
  const t = (label ?? '').replace(/^#/, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
  return t || null;
}
const LEG_COLS = 'id, position, sport, away, home, away_abbr, home_abbr, starts_at, selection, stated_line, result';
const IDEA_COLS =
  'id, handicapper_id, moment_id, attribution, guest_name, guest_handicapper_id, bet_type, teaser_points, stated_price, ' +
  'match_status, market_label, review_status, extraction_confidence, result, graded_at, tails, fades, comments, created_at, ' +
  `bet_legs(${LEG_COLS}), idea_reasons(position, text, t_seconds)`;
const LINE_COLS = 'idea_id, leg_id, book, line, price, link_depth, link_url, captured_at';
const EPISODE_COLS = 'id, handicapper_id, external_id, title, video_url, started_at, duration_sec';

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;
/** Keeps `in.(...)` filters well under URL limits. */
const CHUNK = 100;

export interface BetsQuery {
  /** Handicapper slugs (the app's handicapper ids). Omitted = everyone. */
  handicapperIds?: string[];
  /** Slugs: only posts with a pick credited to one of them as a guest (on someone else's show). */
  guestIds?: string[];
  /** ISO time: only moments posted at or after it. */
  since?: string;
  /** Cursor from a previous page's `nextCursor`. */
  cursor?: string | null;
  /** Moments per page (default 50, max 200). Ideas come with their moments. */
  limit?: number;
  /** Only ideas a human confirmed (default: everything RLS shows, i.e. confirmed + needs_review). */
  confirmedOnly?: boolean;
  /** The signed-in Clerk user id, to fill `myVote`. */
  viewerId?: string | null;
}

export interface LiveBetsPage extends LiveBets {
  /** Pass back as `cursor` for the next (older) page; null when this was the last page. */
  nextCursor: string | null;
}

async function inChunks<T>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: unknown; error: PgError | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await run(ids.slice(i, i + CHUNK));
    if (error) fail(what, error);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];

/** `posted_at|id` of the last moment on a page. */
const encodeCursor = (m: MomentRow) => `${m.posted_at}|${m.id}`;
function decodeCursor(c: string): { postedAt: string; id: string } | null {
  const i = c.lastIndexOf('|');
  if (i <= 0) return null;
  const postedAt = c.slice(0, i);
  const id = c.slice(i + 1);
  return Number.isNaN(new Date(postedAt).getTime()) || !UUID.test(id) ? null : { postedAt, id };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchHandicappers(sb: SupabaseClient): Promise<HandicapperRefRow[]> {
  const { data, error } = await sb.from('handicappers').select('id, slug, name');
  if (error) fail('handicappers', error);
  return (data ?? []) as HandicapperRefRow[];
}

/** Episodes, lines and the viewer's votes for a set of moments. */
async function fetchAround(sb: SupabaseClient, moments: MomentRow[], viewerId: string | null | undefined) {
  const ideaRows = moments.flatMap((m) => m.bet_ideas ?? []);
  const single = ideaRows.filter((i) => (i.bet_legs?.length ?? 0) <= 1).map((i) => i.id);
  const multi = ideaRows.filter((i) => (i.bet_legs?.length ?? 0) > 1).map((i) => i.id);
  const [episodes, currentLines, legSnapshots, myTakes] = await Promise.all([
    inChunks<EpisodeRow>(uniq(moments.map((m) => m.episode_id)), (c) => sb.from('episodes').select(EPISODE_COLS).in('id', c), 'episodes'),
    inChunks<LineRow>(single, (c) => sb.from('current_lines').select(LINE_COLS).in('idea_id', c), 'lines'),
    inChunks<LineRow>(multi, (c) => sb.from('line_snapshots').select(LINE_COLS).in('idea_id', c).order('captured_at', { ascending: false }), 'leg lines'),
    viewerId
      ? inChunks<MyTakeRow>(ideaRows.map((i) => i.id), (c) => sb.from('takes').select('idea_id, action').eq('author_id', viewerId).in('idea_id', c), 'your votes')
      : Promise.resolve([] as MyTakeRow[]),
  ]);
  return { episodes, currentLines, legSnapshots, myTakes };
}

/** The raw rows for one page of moments (and their ideas), newest first. */
export async function fetchRawBets(sb: SupabaseClient, q: BetsQuery = {}): Promise<{ raw: RawBets; nextCursor: string | null }> {
  const limit = Math.min(Math.max(1, Math.floor(q.limit ?? DEFAULT_LIMIT)), MAX_LIMIT);
  const handicappers = await fetchHandicappers(sb);
  const empty: RawBets = { handicappers, moments: [], episodes: [], currentLines: [], legSnapshots: [], myTakes: [] };

  // confirmedOnly: an inner join, so moments whose ideas are all unconfirmed drop out of
  // the page entirely (and paging counts only moments that have something to show).
  let query = sb
    .from('moments')
    .select(`${MOMENT_COLS}, bet_ideas${q.confirmedOnly ? '!inner' : ''}(${IDEA_COLS})`)
    .order('posted_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (q.handicapperIds) {
    const wanted = new Set(q.handicapperIds);
    const ids = handicappers.filter((h) => wanted.has(h.slug)).map((h) => h.id);
    if (!ids.length) return { raw: empty, nextCursor: null };
    query = query.in('handicapper_id', ids);
  }
  if (q.guestIds) {
    const wanted = new Set(q.guestIds);
    const ids = handicappers.filter((h) => wanted.has(h.slug)).map((h) => h.id);
    if (!ids.length) return { raw: empty, nextCursor: null };
    // The moments they guested on, found from their ideas first: filtering the embed itself
    // would bring each moment back with only the guest's ideas, not everything said in it.
    let ideas = sb.from('bet_ideas').select('moment_id').in('guest_handicapper_id', ids);
    if (q.confirmedOnly) ideas = ideas.eq('review_status', 'confirmed');
    const found = await ideas;
    if (found.error) fail('bet_ideas', found.error);
    const momentIds = [...new Set((found.data ?? []).map((r) => r.moment_id as string))];
    if (!momentIds.length) return { raw: empty, nextCursor: null };
    query = query.in('id', momentIds);
  }
  if (q.since) query = query.gte('posted_at', q.since);
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    if (!c) throw new LiveDataError('other', 'That page cursor isn’t valid.');
    query = query.or(`posted_at.lt."${c.postedAt}",and(posted_at.eq."${c.postedAt}",id.lt.${c.id})`);
  }
  if (q.confirmedOnly) query = query.eq('bet_ideas.review_status', 'confirmed');

  const { data, error } = await query;
  if (error) fail('moments', error);
  const moments = (data ?? []) as unknown as MomentRow[];
  const around = await fetchAround(sb, moments, q.viewerId);
  return {
    raw: { handicappers, moments, ...around },
    nextCursor: moments.length === limit ? encodeCursor(moments[moments.length - 1]) : null,
  };
}

export async function loadLiveBets(sb: SupabaseClient, q: BetsQuery = {}): Promise<LiveBetsPage> {
  const { raw, nextCursor } = await fetchRawBets(sb, q);
  return { ...assemble(raw), nextCursor };
}

export interface LiveIdeaDetail {
  idea: LiveIdea;
  moment: Moment;
  /** The moment's episode (null for an X post). */
  episode: Episode | null;
  /** Every idea from the same moment, this one included. */
  siblings: LiveIdea[];
}

/** The raw rows behind one idea: its moment (with every idea from it), episode and lines. Null if not visible / not a UUID. */
export async function fetchRawIdea(sb: SupabaseClient, id: string, viewerId?: string | null): Promise<RawBets | null> {
  if (!UUID.test(id)) return null;
  const handicappers = await fetchHandicappers(sb);
  const idea = await sb.from('bet_ideas').select('moment_id').eq('id', id).maybeSingle();
  if (idea.error) fail('the bet', idea.error);
  if (!idea.data) return null;
  const m = await sb.from('moments').select(`${MOMENT_COLS}, bet_ideas(${IDEA_COLS})`).eq('id', idea.data.moment_id as string);
  if (m.error) fail('the bet', m.error);
  const moments = (m.data ?? []) as unknown as MomentRow[];
  return { handicappers, moments, ...(await fetchAround(sb, moments, viewerId)) };
}

export function detailFrom(raw: RawBets, id: string): LiveIdeaDetail | null {
  const { episodes, moments, ideas } = assemble(raw);
  const idea = ideas.find((i) => i.id === id);
  const moment = idea && moments.find((m) => m.id === idea.momentId);
  if (!idea || !moment) return null;
  const episode = moment.source.kind === 'youtube' ? (episodes.find((e) => e.id === (moment.source as { episodeId: string }).episodeId) ?? null) : null;
  return { idea, moment, episode, siblings: ideas.filter((i) => i.momentId === moment.id) };
}

export async function loadLiveIdea(sb: SupabaseClient, id: string, viewerId?: string | null): Promise<LiveIdeaDetail | null> {
  const raw = await fetchRawIdea(sb, id, viewerId);
  return raw ? detailFrom(raw, id) : null;
}
