/**
 * Load one episode's extracted + matched bets into Supabase.
 *
 *   pnpm load out/<video id>.bets.json [--dry-run] [--force]
 *                                     (reads out/<video id>.matched.json next to it)
 *
 * Writes episodes, moments, bet_ideas, bet_legs, idea_reasons, line_snapshots and one
 * ingest_jobs row (or, with INGEST_JOB_ID set by ingest.ts, updates that row), with the
 * secret key through PostgREST. Prints statuses and counts only — never keys.
 *
 * Re-loading an episode is an idempotent UPSERT, not a delete-and-reinsert:
 *
 *   - Each bet in the file is matched to an idea already stored for the episode by its
 *     moment `t`, its bet type and its normalized selection(s) — against the extraction as
 *     it was loaded, so an idea the owner fixed in the review queue still matches. Looser
 *     passes then pair a bet whose type or line changed (same `t`, same games) and one
 *     whose timestamp moved a little (±90 s, same selections).
 *   - A matched idea keeps its id (and its moment's and legs' ids), so takes, replies,
 *     reactions, saves, notifications and review_log entries still point at it. Its
 *     review_status, the reviewer's edits and result / graded_at are kept, unless the
 *     extraction *materially* changed (bet type, who / attribution, a selection, a stated
 *     line or price, the teaser points, the legs or their games): then the new extraction
 *     replaces the old, the idea goes back to needs_review, its grade is reset to pending,
 *     and a review_log row (actor `engine:load`) records what changed and why.
 *   - Everything else that comes from the file is brought up to date in place: team names
 *     and abbreviations, kickoff, TheRundown event / market ids, confidence, reasons,
 *     moment text. Prices are not: once a leg is priced, its line_snapshots belong to
 *     `rematch` (fixes) and `refresh-lines` (history), and a reload never adds the file's
 *     older — possibly wrongly-priced — snapshot back. Only a leg that was never priced
 *     (no snapshots, no participant) takes the file's prices, e.g. after a re-match found it.
 *   - Ideas whose bet is no longer in the file are deleted, and so are moments left with
 *     no ideas. Deleting an idea with takes, or a moment with replies / reactions, is
 *     refused (nothing is written) unless --force.
 *   - --dry-run reads Supabase and prints the plan without writing anything.
 *
 * A reload of an unchanged file writes nothing at all ("0 changes").
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { displayAbbr, isPlaceholderTeam } from './match.ts';
import { rest, selectAll } from './supabase.ts';

const CAPTIONS = new URL('../../episodes/captions/', import.meta.url);

// Which seeded handicapper a YouTube channel belongs to, and who hosts it (a host's
// own picks are not "guest" picks).
export const CHANNELS: { match: RegExp; slug: string; hosts: string[] }[] = [
  { match: /kostos/i, slug: 'kostos', hosts: ['Nick Kostos'] },
  { match: /all in sports/i, slug: 'allin', hosts: ['Million Dollar Marco', 'Tony Sharp'] },
];

const SPORTS = ['NFL', 'NCAAF', 'MLB', 'NBA', 'WNBA', 'NHL'];
const ATTRIBUTIONS = ['own', 'guest', 'lean'];
const BET_TYPES = ['spread', 'moneyline', 'total', 'player_prop', 'anytime_td', 'teaser', 'parlay'];
const BOOKS = ['draftkings', 'fanduel', 'betmgm', 'caesars'];
const LINK_DEPTHS = ['slip', 'event', 'none'];
const CONFIRM_AT = 0.75;
/** How far a bet's timestamp may move between extractions and still be the same bet. */
const T_SLACK = 90;
/** review_log.actor_id for changes the engine makes on a reload. */
export const ENGINE_ACTOR = 'engine:load';

// ---------------------------------------------------------------------------
// Input shapes (bets.json from extract.ts, matched.json from match.ts)
// ---------------------------------------------------------------------------

export interface Leg { sport: string; away: string; home: string; game_date: string; selection: string; stated_line: number | null }
export interface Bet {
  who: string; attribution: string; bet_type: string; legs: Leg[];
  teaser_points: number | null; stated_price: number | null;
  quote: string; t: number; reasons: { text: string; t: number | null }[];
  confidence: number; notes?: string;
}
interface BookPrice { line: number | null; price: number; updated_at?: string; link?: { depth: string; url: string | null } }
export interface MatchedLeg extends Leg {
  match: 'matched' | 'ambiguous' | 'unmatched';
  away_abbr?: string; home_abbr?: string; starts_at?: string;
  rundown?: { event_id: string; market_id: number | null; market: string | null };
  priced?: { participant: string; participant_id?: number; books: Record<string, BookPrice | null> } | null;
}
export interface BetsFile {
  source: { title: string; videoUrl: string; videoId: string; aired: string };
  usage?: { cost_usd?: number };
  bets: Bet[];
}
export interface MatchedFile { bets: (Bet & { legs: MatchedLeg[] })[] }

// ---------------------------------------------------------------------------
// Stored rows (what PostgREST returns)
// ---------------------------------------------------------------------------

export interface MomentRow { id: string; handicapper_id: string; episode_id: string; t_seconds: number; posted_at: string; text: string }
export interface IdeaRow {
  id: string; handicapper_id: string; moment_id: string; attribution: string; guest_name: string | null;
  guest_handicapper_id: string | null; bet_type: string; teaser_points: number | null; stated_price: number | null;
  match_status: string; market_label: string | null; review_status: string; extraction_confidence: number | null;
  result: string; graded_at: string | null; created_at: string;
}
export interface LegRow {
  id: string; idea_id: string; position: number; sport: string; away: string | null; home: string | null;
  away_abbr: string | null; home_abbr: string | null; starts_at: string; selection: string; stated_line: number | null;
  rundown_event_id: string | null; rundown_market_id: number | null; rundown_participant_id: string | null; result: string;
}
export interface ReasonRow { idea_id: string; position: number; text: string; t_seconds: number | null }
export interface SnapRow {
  id?: number; idea_id: string; leg_id: string | null; book: string; line: number | null; price: number;
  link_depth: string; link_url: string | null; captured_at: string;
}
export interface LogRow { id?: number; idea_id: string; actor_id: string; action: string; note: string | null; before: Snapshot; after: Snapshot; created_at?: string }
/** The editable state of an idea — the same shape as review.snapshot() in the review-queue migration. */
export interface Snapshot {
  review_status: string; bet_type: string; attribution: string; guest_name: string | null;
  guest_handicapper_id: string | null; stated_price: number | null;
  legs: { id: string; selection: string; stated_line: number | null }[];
}

/** Everything stored for one episode, plus counts of the social rows that point at it. */
export interface Existing {
  moments: MomentRow[];
  ideas: IdeaRow[];
  legs: LegRow[];
  reasons: ReasonRow[];
  snapshots: SnapRow[];
  log: LogRow[];
  takes: Record<string, number>;
  notifications: Record<string, number>;
  momentReplies: Record<string, number>;
  momentReactions: Record<string, number>;
  /** saves rows (kind bet / moment) by target id — no foreign key, so a deleted target just disappears from Saved. */
  saves: Record<string, number>;
}
export const emptyExisting = (): Existing => ({
  moments: [], ideas: [], legs: [], reasons: [], snapshots: [], log: [], takes: {}, notifications: {}, momentReplies: {}, momentReactions: {}, saves: {},
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A stable 2–4 letter abbreviation for a team the matcher could not find. */
export function abbreviate(name: string) {
  const words = name.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length >= 2) return words.slice(0, 4).map((w) => w[0]).join('').toUpperCase();
  const w = (words[0] ?? 'TBD').toUpperCase();
  return w.length <= 4 ? w.padEnd(2, 'X') : w.slice(0, 3);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
/** Selections compared loosely: case, punctuation and spacing don't matter; signs and decimals do. */
export const normSel = (s: string) => s.toLowerCase().replace(/[^a-z0-9+\-. ]/g, ' ').replace(/\s+/g, ' ').trim();
const normName = (s: string | null | undefined) => (isPlaceholderTeam(s) ? '' : normSel(s!));
// Postgres keeps confidence to 2 places and lines to 1, so a file's 0.855 is the stored 0.86.
const eqNum = (a: unknown, b: unknown) => (a == null || b == null ? a == null && b == null : Math.abs(Number(a) - Number(b)) < 0.006);
const eqTime = (a: unknown, b: unknown) => (a == null || b == null ? a == b : Date.parse(String(a)) === Date.parse(String(b)));
const ms = (iso: string) => Date.parse(iso);

export function validate(input: BetsFile, matched: MatchedFile) {
  const v = validateByBet(input, matched);
  return [...v.file, ...[...v.bets.values()].flat()];
}

/**
 * The same checks, split into problems with the file (nothing can load) and problems with
 * one bet (only that bet is skipped — see `dropBadBets`).
 */
export function validateByBet(input: BetsFile, matched: MatchedFile): { file: string[]; bets: Map<number, string[]> } {
  const errs: string[] = [];
  const bets = new Map<number, string[]>();
  if (!isStr(input.source?.videoId) || !isStr(input.source?.videoUrl)) errs.push('source.videoId / videoUrl missing');
  if (!Array.isArray(input.bets)) errs.push('bets is not an array');
  if (!Array.isArray(matched.bets)) errs.push('matched bets is not an array');
  if (errs.length) return { file: errs, bets };
  if (matched.bets.length !== input.bets.length) errs.push(`bets.json has ${input.bets.length} bets, matched.json has ${matched.bets.length}`);
  if (errs.length) return { file: errs, bets };
  input.bets.forEach((b, i) => {
    const at = `bet ${i} (${b.legs?.[0]?.selection ?? '?'})`;
    const m = matched.bets[i];
    const errs: string[] = [];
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
      // A leg whose game TheRundown found takes TheRundown's teams; otherwise one known team is enough.
      const ml0 = m?.legs?.[j];
      const found = !!ml0 && ml0.match !== 'unmatched' && !!ml0.rundown;
      if (!found && (!isStr(l.away) || !isStr(l.home) || (isPlaceholderTeam(l.away) && isPlaceholderTeam(l.home)))) errs.push(`${at} leg ${j}: teams missing`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.game_date ?? '')) errs.push(`${at} leg ${j}: game_date ${l.game_date}`);
      if (!isStr(l.selection)) errs.push(`${at} leg ${j}: selection missing`);
      const ml = m?.legs?.[j];
      if (ml && !['matched', 'ambiguous', 'unmatched'].includes(ml.match)) errs.push(`${at} leg ${j}: match ${ml.match}`);
    });
    if (errs.length) bets.set(i, errs);
  });
  return { file: errs, bets };
}

/**
 * Drop the bets that can't load (a leg with no team and no game, …) so the rest of a post
 * or message still loads. File-level problems still throw. Returns what was skipped and why.
 */
export function dropBadBets<I extends BetsFile, M extends MatchedFile>(input: I, matched: M) {
  const v = validateByBet(input, matched);
  if (v.file.length) throw new Error(`invalid input — ${v.file.join('; ')}`);
  const keep = (_: unknown, i: number) => !v.bets.has(i);
  return {
    input: { ...input, bets: input.bets.filter(keep) } as I,
    matched: { ...matched, bets: matched.bets.filter(keep) } as M,
    skipped: [...v.bets].map(([i, problems]) => ({ index: i, selection: input.bets[i]?.legs?.[0]?.selection ?? '?', problems })),
  };
}

/** A leg is matched only if TheRundown found the game *and* at least one book priced it. */
function legStatus(l: MatchedLeg) {
  if (l.match === 'unmatched' || !l.rundown) return 'unmatched';
  const priced = l.priced && Object.values(l.priced.books).some((b) => b && isNum(b.price));
  return l.match === 'matched' && priced ? 'matched' : 'ambiguous';
}

/**
 * A team as stored: TheRundown's name when the game was found, the extracted name
 * otherwise — and null (not "Unknown" / "UNK") when the extraction had only a placeholder.
 */
export function teamFields(l: MatchedLeg, side: 'away' | 'home') {
  const found = l.match !== 'unmatched' && !!l.rundown;
  const name = l[side];
  if (isPlaceholderTeam(name)) return { name: null, abbr: null };
  const abbr = found && l[`${side}_abbr`] ? displayAbbr(l.sport, l[`${side}_abbr`]!) : abbreviate(name);
  return { name, abbr };
}

// ---------------------------------------------------------------------------
// What the file says the episode should be
// ---------------------------------------------------------------------------

type NewIdea = Omit<IdeaRow, 'id' | 'moment_id' | 'result' | 'graded_at' | 'created_at'>;
type NewLeg = Omit<LegRow, 'id' | 'idea_id' | 'result'>;
type NewSnap = Omit<SnapRow, 'id' | 'idea_id' | 'leg_id'>;
export interface DesiredIdea { t: number; idea: NewIdea; legs: { leg: NewLeg; snaps: NewSnap[] }[]; reasons: Omit<ReasonRow, 'idea_id'>[] }
export interface Desired { moments: { t: number; text: string; posted_at: string }[]; ideas: DesiredIdea[] }
export interface Context { handicapperId: string; hosts: string[]; byName: Map<string, string>; startedAt: Date; now?: string }

export function buildDesired(input: BetsFile, matched: MatchedFile, ctx: Context): Desired {
  const now = ctx.now ?? new Date().toISOString();
  // Moments: one per distinct timestamp; bets said in the same breath share it.
  const quotes = new Map<number, string[]>();
  for (const b of input.bets) {
    const q = quotes.get(b.t) ?? [];
    if (!q.includes(b.quote.trim())) q.push(b.quote.trim());
    quotes.set(b.t, q);
  }
  const moments = [...quotes].map(([t, q]) => ({ t, text: q.join(' '), posted_at: new Date(ctx.startedAt.getTime() + t * 1000).toISOString() }));

  const ideas = input.bets.map((b, i): DesiredIdea => {
    const mlegs = matched.bets[i].legs;
    const statuses = mlegs.map(legStatus);
    const matchStatus = statuses.every((s) => s === 'matched') ? 'matched' : statuses.includes('ambiguous') ? 'ambiguous' : 'unmatched';
    const isHost = ctx.hosts.some((h) => h.toLowerCase() === b.who.trim().toLowerCase());
    return {
      t: b.t,
      idea: {
        handicapper_id: ctx.handicapperId,
        attribution: b.attribution,
        // Guests always carry their name; so does a guest's lean, so it is not shown as the host's.
        guest_name: b.attribution === 'guest' || !isHost ? b.who.trim() : null,
        guest_handicapper_id: ctx.byName.get(b.who.trim().toLowerCase()) ?? null,
        bet_type: b.bet_type,
        teaser_points: b.teaser_points,
        stated_price: b.stated_price,
        match_status: matchStatus,
        market_label: mlegs[0].rundown?.market ?? null,
        review_status: b.confidence >= CONFIRM_AT && b.attribution !== 'lean' ? 'confirmed' : 'needs_review',
        extraction_confidence: b.confidence,
      },
      legs: mlegs.map((l, position) => {
        const found = l.match !== 'unmatched' && !!l.rundown;
        const away = teamFields(l, 'away');
        const home = teamFields(l, 'home');
        const snaps: NewSnap[] = [];
        for (const [book, p] of Object.entries(l.priced?.books ?? {})) {
          if (!p || !isNum(p.price) || !BOOKS.includes(book)) continue;
          snaps.push({
            book,
            line: p.line,
            price: Math.round(p.price),
            link_depth: LINK_DEPTHS.includes(p.link?.depth ?? '') ? p.link!.depth : 'none',
            link_url: p.link?.url ?? null,
            captured_at: p.updated_at ?? now,
          });
        }
        return {
          leg: {
            position,
            sport: l.sport,
            away: away.name,
            home: home.name,
            away_abbr: away.abbr,
            home_abbr: home.abbr,
            starts_at: found && l.starts_at ? l.starts_at : `${l.game_date}T17:00:00Z`,
            selection: l.selection,
            stated_line: l.stated_line,
            rundown_event_id: found ? l.rundown!.event_id : null,
            rundown_market_id: found ? l.rundown!.market_id : null,
            rundown_participant_id: l.priced?.participant_id != null ? String(l.priced.participant_id) : null,
          },
          snaps,
        };
      }),
      reasons: b.reasons.map((r, position) => ({ position, text: r.text, t_seconds: Number.isInteger(r.t) && r.t! >= 0 ? r.t : null })),
    };
  });
  return { moments, ideas };
}

// ---------------------------------------------------------------------------
// The plan: what to write so the stored episode matches the file
// ---------------------------------------------------------------------------

export interface Plan {
  momentInserts: MomentRow[];
  momentUpdates: { id: string; patch: Partial<MomentRow> }[];
  momentDeletes: string[];
  ideaInserts: Omit<IdeaRow, 'result' | 'graded_at' | 'created_at'>[];
  ideaUpdates: { id: string; patch: Partial<IdeaRow> }[];
  ideaDeletes: string[];
  legInserts: Omit<LegRow, 'result'>[];
  legUpdates: { id: string; patch: Partial<LegRow> }[];
  legDeletes: string[];
  /** Legs whose stored prices are dropped (the bet on them changed). */
  snapDeletesForLegs: string[];
  snapInserts: Omit<SnapRow, 'id'>[];
  /** Existing ideas whose reasons are replaced (their new rows are in reasonInserts). */
  reasonReplaces: string[];
  reasonInserts: ReasonRow[];
  logInserts: Omit<LogRow, 'id' | 'created_at'>[];
  report: {
    kept: number; unchanged: number; updated: number; added: number;
    changed: { id: string; selection: string; why: string[]; takes: number }[];
    removed: { id: string; selection: string; takes: number; notifications: number; saves: number }[];
    removedMoments: { id: string; t: number; replies: number; reactions: number; saves: number }[];
  };
  /** Why the plan must not run without --force (it would delete rows people wrote on). */
  blocked: string[];
}

/** Rows the plan writes or deletes (a new idea's legs, reasons and prices count once each). */
export const planChanges = (p: Plan) =>
  p.momentInserts.length + p.momentUpdates.length + p.momentDeletes.length + p.ideaInserts.length + p.ideaUpdates.length +
  p.ideaDeletes.length + p.legInserts.length + p.legUpdates.length + p.legDeletes.length + p.snapDeletesForLegs.length +
  p.snapInserts.length + p.reasonInserts.length + p.reasonReplaces.length + p.logInserts.length;

function snapshotOf(idea: IdeaRow, legs: LegRow[]): Snapshot {
  return {
    review_status: idea.review_status,
    bet_type: idea.bet_type,
    attribution: idea.attribution,
    guest_name: idea.guest_name,
    guest_handicapper_id: idea.guest_handicapper_id,
    stated_price: idea.stated_price,
    legs: [...legs].sort((a, b) => a.position - b.position).map((l) => ({ id: l.id, selection: l.selection, stated_line: l.stated_line })),
  };
}

/**
 * The extraction as it was loaded — what a new file is compared against. A reviewer's
 * edits (review_log rows by anyone but the engine) are *not* the extraction: the first
 * review action's `before` is. A reload that changed the idea logs its own `after`, which
 * from then on is.
 */
export function baselineOf(idea: IdeaRow, legs: LegRow[], log: LogRow[]): Snapshot {
  const rows = log.filter((r) => r.idea_id === idea.id).sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
  const engine = rows.filter((r) => r.actor_id === ENGINE_ACTOR);
  const base = engine.length ? engine[engine.length - 1].after : rows.length ? rows[0].before : snapshotOf(idea, legs);
  // Legs the log doesn't list (it can't know of legs added later) come from the row itself.
  const sorted = [...legs].sort((a, b) => a.position - b.position);
  return { ...base, legs: sorted.map((l) => base.legs.find((b) => b.id === l.id) ?? { id: l.id, selection: l.selection, stated_line: l.stated_line }) };
}

/** How the extraction of one bet changed in a way a reviewer would need to look at again. */
export function materialDiff(base: Snapshot, cur: IdeaRow, curLegs: LegRow[], d: DesiredIdea): string[] {
  const why: string[] = [];
  if (base.bet_type !== d.idea.bet_type) why.push(`bet type ${base.bet_type} → ${d.idea.bet_type}`);
  if (base.attribution !== d.idea.attribution) why.push(`attribution ${base.attribution} → ${d.idea.attribution}`);
  if ((base.guest_name ?? '').toLowerCase() !== (d.idea.guest_name ?? '').toLowerCase()) why.push(`guest ${base.guest_name ?? '—'} → ${d.idea.guest_name ?? '—'}`);
  if (!eqNum(base.stated_price, d.idea.stated_price)) why.push(`stated price ${base.stated_price ?? '—'} → ${d.idea.stated_price ?? '—'}`);
  if (!eqNum(cur.teaser_points, d.idea.teaser_points)) why.push(`teaser points ${cur.teaser_points ?? '—'} → ${d.idea.teaser_points ?? '—'}`);
  if (base.legs.length !== d.legs.length) why.push(`${base.legs.length} legs → ${d.legs.length}`);
  const legs = [...curLegs].sort((a, b) => a.position - b.position);
  d.legs.forEach(({ leg }, i) => {
    const b = base.legs[i];
    const c = legs[i];
    if (!b || !c) return;
    const at = d.legs.length > 1 ? `leg ${i + 1} ` : '';
    if (normSel(b.selection) !== normSel(leg.selection)) why.push(`${at}selection "${b.selection}" → "${leg.selection}"`);
    if (!eqNum(b.stated_line, leg.stated_line)) why.push(`${at}stated line ${b.stated_line ?? '—'} → ${leg.stated_line ?? '—'}`);
    if (c.sport !== leg.sport) why.push(`${at}sport ${c.sport} → ${leg.sport}`);
    // A different game: both found on TheRundown but different events, or neither found
    // and the extracted teams differ. Finding a game that wasn't found before is not a change.
    const bothFound = c.rundown_event_id && leg.rundown_event_id;
    const neither = !c.rundown_event_id && !leg.rundown_event_id;
    if ((bothFound && c.rundown_event_id !== leg.rundown_event_id) || (neither && (normName(c.away) !== normName(leg.away) || normName(c.home) !== normName(leg.home)))) {
      why.push(`${at}game ${c.away ?? '?'} @ ${c.home ?? '?'} → ${leg.away ?? '?'} @ ${leg.home ?? '?'}`);
    }
  });
  return why;
}

/** Fields of `want` that differ from `have` (numbers and timestamps compared by value). */
function diff<T extends object>(have: T, want: Partial<T>, keys: (keyof T)[]): Partial<T> {
  const out: Partial<T> = {};
  for (const k of keys) {
    if (!(k in want)) continue;
    const a = have[k] as unknown;
    const b = want[k] as unknown;
    const same =
      typeof a === 'number' || typeof b === 'number' ? eqNum(a, b)
      : ['starts_at', 'started_at', 'posted_at', 'captured_at', 'graded_at'].includes(String(k)) ? eqTime(a, b)
      : a === b;
    if (!same) out[k] = want[k];
  }
  return out;
}
const nonEmpty = (o: object) => Object.keys(o).length > 0;

const gameKey = (l: { sport: string; rundown_event_id: string | null; away: string | null; home: string | null }) =>
  `${l.sport}:${l.rundown_event_id ?? `${normName(l.away)}@${normName(l.home)}`}`;

/**
 * Pair each bet in the file with at most one stored idea, strictest test first.
 * Returns desired index → existing idea id.
 */
export function pairIdeas(existing: Existing, desired: Desired): Map<number, string> {
  const tOf = new Map(existing.moments.map((m) => [m.id, m.t_seconds]));
  const olds = existing.ideas.map((idea) => {
    const legs = existing.legs.filter((l) => l.idea_id === idea.id).sort((a, b) => a.position - b.position);
    const base = baselineOf(idea, legs, existing.log);
    return {
      id: idea.id,
      t: tOf.get(idea.moment_id) ?? -1e9,
      who: (base.guest_name ?? '').toLowerCase(),
      type: base.bet_type,
      sels: base.legs.map((l) => normSel(l.selection)).join(' | '),
      games: legs.map(gameKey).join(' | '),
      n: base.legs.length,
    };
  });
  const news = desired.ideas.map((d) => ({
    t: d.t,
    who: (d.idea.guest_name ?? '').toLowerCase(),
    type: d.idea.bet_type,
    sels: d.legs.map((l) => normSel(l.leg.selection)).join(' | '),
    games: d.legs.map((l) => gameKey(l.leg)).join(' | '),
    n: d.legs.length,
  }));
  type O = (typeof olds)[number];
  type N = (typeof news)[number];
  const passes: ((o: O, n: N) => boolean)[] = [
    (o, n) => o.t === n.t && o.type === n.type && o.sels === n.sels && o.who === n.who,
    (o, n) => o.t === n.t && o.type === n.type && o.sels === n.sels,
    (o, n) => o.t === n.t && o.sels === n.sels,
    (o, n) => o.t === n.t && o.n === n.n && o.games === n.games && o.who === n.who,
    (o, n) => o.t === n.t && o.n === n.n && o.games === n.games,
    (o, n) => Math.abs(o.t - n.t) <= T_SLACK && o.type === n.type && o.sels === n.sels,
  ];
  const pairs = new Map<number, string>();
  const taken = new Set<string>();
  for (const test of passes) {
    news.forEach((n, i) => {
      if (pairs.has(i)) return;
      // Nearest timestamp first, so the ±90 s pass never takes a closer bet's idea.
      const hit = olds.filter((o) => !taken.has(o.id) && test(o, n)).sort((a, b) => Math.abs(a.t - n.t) - Math.abs(b.t - n.t))[0];
      if (hit) {
        pairs.set(i, hit.id);
        taken.add(hit.id);
      }
    });
  }
  return pairs;
}

export interface PlanOptions {
  episodeId: string;
  force?: boolean;
  newId?: () => string;
}

export function planLoad(existing: Existing, desired: Desired, opts: PlanOptions): Plan {
  const newId = opts.newId ?? randomUUID;
  const plan: Plan = {
    momentInserts: [], momentUpdates: [], momentDeletes: [], ideaInserts: [], ideaUpdates: [], ideaDeletes: [],
    legInserts: [], legUpdates: [], legDeletes: [], snapDeletesForLegs: [], snapInserts: [], reasonReplaces: [], reasonInserts: [],
    logInserts: [], report: { kept: 0, unchanged: 0, updated: 0, added: 0, changed: [], removed: [], removedMoments: [] }, blocked: [],
  };

  // Moments: one per distinct t, kept by t.
  const momentByT = new Map<number, string>();
  const handicapperId = desired.ideas[0]?.idea.handicapper_id ?? existing.moments[0]?.handicapper_id;
  for (const m of desired.moments) {
    const have = existing.moments.find((x) => x.t_seconds === m.t);
    if (have) {
      momentByT.set(m.t, have.id);
      const patch = diff(have, { text: m.text, posted_at: m.posted_at, handicapper_id: handicapperId }, ['text', 'posted_at', 'handicapper_id']);
      if (nonEmpty(patch)) plan.momentUpdates.push({ id: have.id, patch });
    } else {
      const id = newId();
      momentByT.set(m.t, id);
      plan.momentInserts.push({ id, handicapper_id: handicapperId!, episode_id: opts.episodeId, t_seconds: m.t, posted_at: m.posted_at, text: m.text });
    }
  }

  const pairs = pairIdeas(existing, desired);
  const kept = new Set(pairs.values());
  const ideaById = new Map(existing.ideas.map((i) => [i.id, i]));
  const legsOf = (id: string) => existing.legs.filter((l) => l.idea_id === id).sort((a, b) => a.position - b.position);
  const snapsOf = (legId: string) => existing.snapshots.filter((s) => s.leg_id === legId);
  const sizes = () => [plan.ideaUpdates, plan.legUpdates, plan.legInserts, plan.legDeletes, plan.snapInserts, plan.reasonReplaces].map((a) => a.length).join();

  desired.ideas.forEach((d, i) => {
    const momentId = momentByT.get(d.t)!;
    const oldId = pairs.get(i);

    // A new bet.
    if (!oldId) {
      const id = newId();
      plan.report.added++;
      plan.ideaInserts.push({ id, moment_id: momentId, ...d.idea });
      d.legs.forEach(({ leg, snaps }) => {
        const legId = newId();
        plan.legInserts.push({ id: legId, idea_id: id, ...leg });
        for (const s of snaps) plan.snapInserts.push({ idea_id: id, leg_id: legId, ...s });
      });
      for (const r of d.reasons) plan.reasonInserts.push({ idea_id: id, ...r });
      return;
    }

    plan.report.kept++;
    const sizesBefore = sizes();
    const cur = ideaById.get(oldId)!;
    const curLegs = legsOf(oldId);
    const base = baselineOf(cur, curLegs, existing.log);
    const why = materialDiff(base, cur, curLegs, d);
    const material = why.length > 0;
    // A leg that was never priced takes the file's prices; a priced one keeps its own.
    const neverPriced = (l: LegRow) => !l.rundown_participant_id && !snapsOf(l.id).length;
    const gained = curLegs.some((c, k) => d.legs[k] && ((!c.rundown_event_id && d.legs[k].leg.rundown_event_id) || (neverPriced(c) && d.legs[k].snaps.length)));

    // ---- the idea row
    const want: Partial<IdeaRow> = {
      moment_id: momentId,
      handicapper_id: d.idea.handicapper_id,
      extraction_confidence: d.idea.extraction_confidence,
      market_label: d.idea.market_label ?? cur.market_label,
    };
    if (gained || material) want.match_status = d.idea.match_status;
    if (material) {
      Object.assign(want, {
        bet_type: d.idea.bet_type, attribution: d.idea.attribution, guest_name: d.idea.guest_name,
        guest_handicapper_id: d.idea.guest_handicapper_id, stated_price: d.idea.stated_price, teaser_points: d.idea.teaser_points,
        review_status: 'needs_review', result: 'pending', graded_at: null,
      });
    }
    const patch = diff(cur, want, [
      'moment_id', 'handicapper_id', 'extraction_confidence', 'market_label', 'match_status', 'bet_type', 'attribution', 'guest_name',
      'guest_handicapper_id', 'stated_price', 'teaser_points', 'review_status', 'result', 'graded_at',
    ]);
    if (nonEmpty(patch)) plan.ideaUpdates.push({ id: oldId, patch });

    // ---- legs
    const afterLegs: LegRow[] = [];
    d.legs.forEach(({ leg, snaps }, pos) => {
      const have = curLegs[pos];
      if (!have) {
        const legId = newId();
        plan.legInserts.push({ id: legId, idea_id: oldId, ...leg });
        for (const s of snaps) plan.snapInserts.push({ idea_id: oldId, leg_id: legId, ...s });
        afterLegs.push({ id: legId, idea_id: oldId, result: 'pending', ...leg });
        return;
      }
      // Display / game fields always follow the file (rematch and grade never change them).
      const legWant: Partial<LegRow> = {
        sport: leg.sport, away: leg.away, home: leg.home, away_abbr: leg.away_abbr, home_abbr: leg.home_abbr,
        // A market id `rematch --props` found is kept when the file (matched before that market was known) has none.
        starts_at: leg.starts_at, rundown_event_id: leg.rundown_event_id, rundown_market_id: material ? leg.rundown_market_id : (leg.rundown_market_id ?? have.rundown_market_id),
      };
      const takePrices = material || (neverPriced(have) && snaps.length > 0);
      if (takePrices) legWant.rundown_participant_id = leg.rundown_participant_id;
      if (material) Object.assign(legWant, { selection: leg.selection, stated_line: leg.stated_line, result: 'pending' });
      const legPatch = diff(have, legWant, ['sport', 'away', 'home', 'away_abbr', 'home_abbr', 'starts_at', 'rundown_event_id', 'rundown_market_id', 'rundown_participant_id', 'selection', 'stated_line', 'result']);
      if (nonEmpty(legPatch)) plan.legUpdates.push({ id: have.id, patch: legPatch });
      afterLegs.push({ ...have, ...legPatch });

      const stored = snapsOf(have.id);
      if (material) {
        // The bet on this leg changed: its old prices priced a different bet.
        if (stored.length) plan.snapDeletesForLegs.push(have.id);
        for (const s of snaps) plan.snapInserts.push({ idea_id: oldId, leg_id: have.id, ...s });
      } else if (takePrices) {
        for (const s of snaps) plan.snapInserts.push({ idea_id: oldId, leg_id: have.id, ...s });
      }
    });
    for (const extra of curLegs.slice(d.legs.length)) plan.legDeletes.push(extra.id);

    // ---- reasons
    const curReasons = existing.reasons.filter((r) => r.idea_id === oldId).sort((a, b) => a.position - b.position);
    const sameReasons = curReasons.length === d.reasons.length && d.reasons.every((r, k) => curReasons[k].text === r.text && eqNum(curReasons[k].t_seconds, r.t_seconds));
    if (!sameReasons) {
      plan.reasonReplaces.push(oldId);
      for (const r of d.reasons) plan.reasonInserts.push({ idea_id: oldId, ...r });
    }

    // ---- why it went back to review
    if (material) {
      const takes = existing.takes[oldId] ?? 0;
      plan.report.changed.push({ id: oldId, selection: curLegs.map((l) => l.selection).join(' + '), why, takes });
      plan.logInserts.push({
        idea_id: oldId, actor_id: ENGINE_ACTOR, action: 'edit',
        note: `reload changed the extraction: ${why.join('; ')}`.slice(0, 1000),
        before: snapshotOf(cur, curLegs),
        after: snapshotOf({ ...cur, ...patch }, afterLegs),
      });
    }

    if (sizes() !== sizesBefore) plan.report.updated++;
    else plan.report.unchanged++;
  });

  // Ideas no longer in the file.
  for (const idea of existing.ideas) {
    if (kept.has(idea.id)) continue;
    const takes = existing.takes[idea.id] ?? 0;
    const notifications = existing.notifications[idea.id] ?? 0;
    const selection = legsOf(idea.id).map((l) => l.selection).join(' + ');
    plan.ideaDeletes.push(idea.id);
    plan.report.removed.push({ id: idea.id, selection, takes, notifications, saves: existing.saves[idea.id] ?? 0 });
    if (takes) plan.blocked.push(`idea ${idea.id} (${selection}) is no longer in the file but has ${takes} take(s)`);
  }
  // Moments left with no ideas.
  const used = new Set(momentByT.values());
  for (const m of existing.moments) {
    if (used.has(m.id)) continue;
    const replies = existing.momentReplies[m.id] ?? 0;
    const reactions = existing.momentReactions[m.id] ?? 0;
    plan.momentDeletes.push(m.id);
    plan.report.removedMoments.push({ id: m.id, t: m.t_seconds, replies, reactions, saves: existing.saves[m.id] ?? 0 });
    if (replies || reactions) plan.blocked.push(`moment ${m.id} (t=${m.t_seconds}s) is no longer in the file but has ${replies} repl(ies) and ${reactions} reaction(s)`);
  }
  if (opts.force) plan.blocked = [];
  return plan;
}

/** The stored episode after a plan ran (for the tests, and to check a plan converges). */
export function applyInMemory(e: Existing, p: Plan, now = new Date().toISOString()): Existing {
  const patchRows = <T extends { id: string }>(rows: T[], ups: { id: string; patch: Partial<T> }[]) =>
    rows.map((r) => ups.filter((x) => x.id === r.id).reduce((acc, x) => ({ ...acc, ...x.patch }), r));
  const goneIdeas = new Set(p.ideaDeletes);
  const goneLegs = new Set(p.legDeletes);
  const goneMoments = new Set(p.momentDeletes);
  const ideas = patchRows(e.ideas, p.ideaUpdates)
    .concat(p.ideaInserts.map((i) => ({ ...i, result: 'pending', graded_at: null, created_at: now })))
    .filter((i) => !goneIdeas.has(i.id));
  const legs = patchRows(e.legs, p.legUpdates)
    .concat(p.legInserts.map((l) => ({ ...l, result: 'pending' })))
    .filter((l) => !goneLegs.has(l.id) && !goneIdeas.has(l.idea_id));
  let nextSnap = Math.max(0, ...e.snapshots.map((s) => s.id ?? 0)) + 1;
  const snapshots = e.snapshots
    .filter((s) => !p.snapDeletesForLegs.includes(s.leg_id ?? '') && !goneLegs.has(s.leg_id ?? '') && !goneIdeas.has(s.idea_id))
    .concat(p.snapInserts.map((s) => ({ id: nextSnap++, ...s })));
  const reasons = e.reasons.filter((r) => !p.reasonReplaces.includes(r.idea_id) && !goneIdeas.has(r.idea_id)).concat(p.reasonInserts);
  const moments = patchRows(e.moments, p.momentUpdates).concat(p.momentInserts).filter((m) => !goneMoments.has(m.id));
  let nextLog = Math.max(0, ...e.log.map((l) => l.id ?? 0)) + 1;
  const log = e.log.concat(p.logInserts.map((l) => ({ id: nextLog++, created_at: now, ...l })));
  return { ...e, moments, ideas, legs, reasons, snapshots, log };
}

export function describePlan(p: Plan) {
  const r = p.report;
  const lines = [
    `ideas: ${r.kept} kept (${r.unchanged} unchanged, ${r.updated} updated, ${r.changed.length} of them changed → needs_review) · ${r.added} new · ${r.removed.length} removed`,
    `moments: ${p.momentInserts.length} new · ${p.momentUpdates.length} updated · ${p.momentDeletes.length} removed · ` +
      `legs: ${p.legInserts.length} new · ${p.legUpdates.length} updated · ${p.legDeletes.length} removed`,
    `line snapshots: ${p.snapInserts.length} added${p.snapDeletesForLegs.length ? ` (old prices dropped on ${p.snapDeletesForLegs.length} changed legs)` : ''} · ` +
      `reasons rewritten on ${p.reasonReplaces.length} ideas`,
  ];
  for (const c of r.changed) lines.push(`  changed ${c.id} ${c.selection}: ${c.why.join('; ')}${c.takes ? ` (its ${c.takes} takes are kept)` : ''}`);
  for (const d of r.removed) lines.push(`  removed ${d.id} ${d.selection} — ${d.takes || d.notifications || d.saves ? `had ${d.takes} takes, ${d.notifications} notifications, ${d.saves} saves` : 'no social rows'}`);
  for (const m of r.removedMoments) lines.push(`  removed moment t=${m.t}s — ${m.replies || m.reactions || m.saves ? `had ${m.replies} replies, ${m.reactions} reactions, ${m.saves} saves` : 'no social rows'}`);
  for (const u of p.legUpdates) lines.push(`  leg ${u.id}: ${Object.entries(u.patch).map(([k, v]) => `${k} → ${v ?? 'null'}`).join(', ')}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------

const chunks = <T>(xs: T[], n = 80) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
async function selectIn<T>(table: string, col: string, ids: string[], select: string, extra = ''): Promise<T[]> {
  const out: T[] = [];
  for (const c of chunks(ids)) out.push(...(await selectAll<T>(`${table}?${col}=in.(${c.join(',')})&select=${select}${extra}`)));
  return out;
}
const countBy = (rows: Record<string, string>[], key: string) =>
  rows.reduce<Record<string, number>>((acc, r) => ((acc[r[key]] = (acc[r[key]] ?? 0) + 1), acc), {});

/**
 * Everything stored for one episode — or, with `{ post }`, for one X post's moment (x.ts), or
 * with `{ post, kind: 'discord' }` one captured Discord message's moment (discord-import.ts).
 */
export async function readExisting(episodeId: string | { post: string; kind?: 'x' | 'discord' }): Promise<Existing> {
  const where = typeof episodeId === 'string' ? `episode_id=eq.${episodeId}` : `source_kind=eq.${episodeId.kind ?? 'x'}&external_id=eq.${encodeURIComponent(episodeId.post)}`;
  const moments = await selectAll<MomentRow>(`moments?${where}&select=id,handicapper_id,episode_id,t_seconds,posted_at,text&order=t_seconds`);
  const mids = moments.map((m) => m.id);
  const ideas = mids.length
    ? await selectIn<IdeaRow>('bet_ideas', 'moment_id', mids, 'id,handicapper_id,moment_id,attribution,guest_name,guest_handicapper_id,bet_type,teaser_points,stated_price,match_status,market_label,review_status,extraction_confidence,result,graded_at,created_at', '&order=created_at,id')
    : [];
  const iids = ideas.map((i) => i.id);
  const byIdea = <T>(table: string, select: string, extra = '') => (iids.length ? selectIn<T>(table, 'idea_id', iids, select, extra) : Promise.resolve([] as T[]));
  const [legs, reasons, snapshots, log, takes, notifications, replies, reactions, savedBets, savedMoments] = await Promise.all([
    byIdea<LegRow>('bet_legs', 'id,idea_id,position,sport,away,home,away_abbr,home_abbr,starts_at,selection,stated_line,rundown_event_id,rundown_market_id,rundown_participant_id,result'),
    byIdea<ReasonRow>('idea_reasons', 'idea_id,position,text,t_seconds'),
    byIdea<SnapRow>('line_snapshots', 'id,idea_id,leg_id,book,line,price,link_depth,link_url,captured_at'),
    byIdea<LogRow>('review_log', 'id,idea_id,actor_id,action,note,before,after,created_at', '&order=id'),
    byIdea<Record<string, string>>('takes', 'idea_id'),
    byIdea<Record<string, string>>('notifications', 'idea_id'),
    mids.length ? selectIn<Record<string, string>>('replies', 'moment_id', mids, 'moment_id') : Promise.resolve([]),
    mids.length ? selectIn<Record<string, string>>('reactions', 'target_id', mids, 'target_id', '&target_kind=eq.moment') : Promise.resolve([]),
    iids.length ? selectIn<Record<string, string>>('saves', 'target_id', iids, 'target_id', '&kind=eq.bet') : Promise.resolve([]),
    mids.length ? selectIn<Record<string, string>>('saves', 'target_id', mids, 'target_id', '&kind=eq.moment') : Promise.resolve([]),
  ]);
  return {
    moments, ideas, legs, reasons, snapshots, log,
    takes: countBy(takes, 'idea_id'), notifications: countBy(notifications, 'idea_id'),
    momentReplies: countBy(replies, 'moment_id'), momentReactions: countBy(reactions, 'target_id'),
    saves: countBy([...savedBets, ...savedMoments], 'target_id'),
  };
}

const insertRows = async (table: string, rows: object[]) => {
  for (const c of chunks(rows, 500)) await rest('POST', table, c);
};

/**
 * Run a plan: parents before children, deletes last. Records the ids it creates (for cleanup).
 * `momentRow` shapes a new moment for its table (x.ts makes X-post moments).
 */
export async function applyPlan(
  p: Plan, created: { moments: string[]; ideas: string[] },
  momentRow: (m: MomentRow) => object = (m) => ({ ...m, source_kind: 'youtube' }),
) {
  created.moments.push(...p.momentInserts.map((m) => m.id));
  await insertRows('moments', p.momentInserts.map(momentRow));
  for (const u of p.momentUpdates) await rest('PATCH', `moments?id=eq.${u.id}`, u.patch);
  created.ideas.push(...p.ideaInserts.map((i) => i.id));
  await insertRows('bet_ideas', p.ideaInserts);
  for (const u of p.ideaUpdates) await rest('PATCH', `bet_ideas?id=eq.${u.id}`, u.patch);
  for (const c of chunks(p.legDeletes)) await rest('DELETE', `bet_legs?id=in.(${c.join(',')})`);
  for (const c of chunks(p.snapDeletesForLegs)) await rest('DELETE', `line_snapshots?leg_id=in.(${c.join(',')})`);
  for (const u of p.legUpdates) await rest('PATCH', `bet_legs?id=eq.${u.id}`, u.patch);
  await insertRows('bet_legs', p.legInserts);
  for (const c of chunks(p.reasonReplaces)) await rest('DELETE', `idea_reasons?idea_id=in.(${c.join(',')})`);
  await insertRows('idea_reasons', p.reasonInserts);
  await insertRows('line_snapshots', p.snapInserts);
  await insertRows('review_log', p.logInserts);
  for (const c of chunks(p.ideaDeletes)) await rest('DELETE', `bet_ideas?id=in.(${c.join(',')})`);
  for (const c of chunks(p.momentDeletes)) await rest('DELETE', `moments?id=in.(${c.join(',')})`);
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function tsv(name: string) {
  return readFileSync(new URL(name, CAPTIONS), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.split('\t'));
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry-run');
  const force = args.includes('--force');
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) throw new Error('usage: pnpm load out/<video id>.bets.json [--dry-run] [--force]');
  const matchedFile = file.replace(/\.bets\.json$/, '.matched.json');
  if (!existsSync(file) || !existsSync(matchedFile)) throw new Error(`need both ${file} and ${matchedFile} (run pnpm match first)`);

  const input = JSON.parse(readFileSync(file, 'utf8')) as BetsFile;
  const matched = JSON.parse(readFileSync(matchedFile, 'utf8')) as MatchedFile;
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
    if (!id) return rest('POST', 'ingest_jobs', [job]);
    const { stage, picks_found, needs_review, error } = job;
    return rest('PATCH', `ingest_jobs?id=eq.${encodeURIComponent(id)}`, { stage, picks_found, needs_review, error, external_id: videoId });
  }

  const epRow = { handicapper_id: show.id, external_id: videoId, title, video_url: input.source.videoUrl, started_at: startedAt.toISOString(), duration_sec: duration };
  const [stored] = await rest<(typeof epRow & { id: string })[]>(
    'GET', `episodes?external_id=eq.${encodeURIComponent(videoId)}&select=id,handicapper_id,external_id,title,video_url,started_at,duration_sec`, undefined, '',
  );
  const epPatch = stored ? diff(stored, epRow, ['handicapper_id', 'title', 'video_url', 'started_at', 'duration_sec']) : epRow;
  const episodeId = stored?.id ?? randomUUID();

  const existing = stored ? await readExisting(episodeId) : emptyExisting();
  const desired = buildDesired(input, matched, { handicapperId: show.id, hosts: channel.hosts, byName, startedAt });
  const plan = planLoad(existing, desired, { episodeId, force });
  const changes = planChanges(plan) + (nonEmpty(epPatch) ? 1 : 0);

  console.log(`${videoId} → ${channel.slug} · ${stored ? `stored: ${existing.ideas.length} ideas in ${existing.moments.length} moments` : 'new episode'} · file: ${desired.ideas.length} bets`);
  if (stored && nonEmpty(epPatch)) console.log(`episode: ${Object.keys(epPatch).join(', ')} updated`);
  console.log(describePlan(plan));
  if (plan.blocked.length) {
    console.error(`refused, nothing written — this would delete rows people wrote on (add --force to delete them anyway):\n  ${plan.blocked.join('\n  ')}`);
    process.exit(2);
  }
  if (dry) {
    console.log(`dry run: ${changes} change(s) planned, nothing written`);
    return;
  }

  const created = { moments: [] as string[], ideas: [] as string[] };
  try {
    if (!stored) await rest('POST', 'episodes', [{ id: episodeId, ...epRow }]);
    else if (nonEmpty(epPatch)) await rest('PATCH', `episodes?id=eq.${episodeId}`, epPatch);
    await applyPlan(plan, created);
    const after = applyInMemory(existing, plan);
    const pending = after.ideas.filter((i) => i.review_status === 'needs_review').length;
    // A reload that changed nothing leaves no trace (not even a job row), unless ingest asked.
    if (changes || process.env.INGEST_JOB_ID) {
      await recordJob({
        source_kind: 'youtube', handicapper_id: show.id, source_url: input.source.videoUrl, stage: 'done',
        picks_found: after.ideas.length, needs_review: pending, cost_usd: input.usage?.cost_usd ?? null, error: null,
      });
    }
    console.log(`${videoId}: ${changes} change(s) written · ${after.ideas.length} ideas (${pending} need review) · ${after.moments.length} moments`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`${videoId}: load failed — ${msg}`);
    // Undo only what this run inserted; ideas that were already stored are never deleted here.
    if (created.ideas.length) await rest('DELETE', `bet_ideas?id=in.(${created.ideas.join(',')})`).catch(() => {});
    if (created.moments.length) await rest('DELETE', `moments?id=in.(${created.moments.join(',')})`).catch(() => {});
    if (!stored) await rest('DELETE', `episodes?id=eq.${episodeId}`).catch(() => {});
    await recordJob({
      source_kind: 'youtube', handicapper_id: show.id, source_url: input.source.videoUrl, stage: 'failed',
      picks_found: 0, needs_review: 0, cost_usd: input.usage?.cost_usd ?? null, error: msg.slice(0, 2000),
    }).catch(() => {});
    process.exit(1);
  }
}

if (import.meta.main) await main();
