/**
 * Grade bet ideas whose games are over: won / lost / push / void.
 *
 *   pnpm grade --dry-run     print what would be written
 *   pnpm grade               write bet_legs.result, bet_ideas.result and graded_at
 *
 * Scores and play-by-play come from TheRundown (events/{id}, events/{id}/plays).
 * The rules mirror the app's live tracker in web/src/domain/game.ts (`trackLeg`,
 * `playerYards`, `scoredTd`) so the app and the grade always agree; grade.test.ts
 * checks both against the same real game.
 *
 * Legs
 *   spread / teaser leg   margin + line > 0 won, < 0 lost, = 0 push. The line is the
 *                         one said on air (a teaser leg's stated line is the teased
 *                         line). With no stated line, the leg is graded at every
 *                         book's stored line and only if they all give the same answer.
 *   moneyline             won / lost; a tie is a push.
 *   total                 game points vs the line (same line rule as spreads).
 *   rec / rush / pass yds yards on counted plays for the player's role (no-play
 *                         penalties don't count) vs the line.
 *   anytime TD            the player is `scorer` on a touchdown play.
 *   other player props    read by props.ts (`parseProp`): NFL receptions, rush + rec
 *                         yards, longest reception / completion, pass / rush attempts,
 *                         completions, passing TDs, "To Score N+ Touchdowns" (scorer count),
 *                         first TD scorer, "A or B Anytime TD" (won if either scores) — all
 *                         from the play-by-play, counted plays only. MLB (hits, runs, RBIs,
 *                         H+R+RBI, total bases, pitcher strikeouts) and NBA / WNBA (points,
 *                         rebounds, assists, 3-pointers, combos) from TheRundown's player box
 *                         score (events/{id}/players/stats). "N+" wins at N or more (no
 *                         push); Over / Under push on the number. A missing box-score row is
 *                         never read as a zero.
 *   cancelled game        void.
 * Ideas
 *   single leg            the leg's result.
 *   teaser / parlay       any lost leg → lost. Otherwise a pushed or void leg drops
 *                         out: if every remaining leg won → won; if every leg pushed
 *                         or was void → push (void if all void). Any leg still
 *                         pending → pending.
 *   period bets           1st / 2nd half, quarters, MLB first 5 innings, NHL 1st period: the
 *                         spread, moneyline or total over those periods' scores (TheRundown's
 *                         score_*_by_period). A 2nd half includes overtime; a quarter doesn't.
 *                         Only at a stated line (the stored book lines are the full game's).
 *   team totals           one team's points (over the game or a period) vs the stated line.
 * Anything not covered (period props, sacks, a player who never appears
 * in the play-by-play or box score, a game that isn't final…) stays pending and the
 * reason is printed. Nothing is guessed.
 *
 * Idempotent: only rows whose result actually changes are written, and graded_at
 * is set when an idea first gets a result.
 */
import { datapointsUsed, get, legKind, norm, selectedTeam, type RundownEvent, type Team } from './match.ts';
import { BOX_STAT_IDS, boxStat, firstTdScorer, inPlays, nflStat, parseProp, samePlayer, settleProp, touchdowns, UNIT, type BoxRow, type PropSpec } from './props.ts';
import { latestPerBook } from './snapshots.ts';
import { rest, selectAll } from './supabase.ts';

export type Result = 'pending' | 'won' | 'lost' | 'push' | 'void';
export interface Graded { result: Result; why: string }

// ---- the play-by-play, in the app's shape (see engine/src/game.ts) --------------

export interface Play { seq: number; type: string; yards: number | null; players: { name: string; role: string }[] }

interface RawPlay { sequence: number; type: string; participants?: { name: string; role: string }[]; football?: { stat_yardage?: number } }
export const toPlay = (p: RawPlay): Play => ({
  seq: p.sequence,
  type: p.type,
  yards: p.football?.stat_yardage ?? null,
  players: (p.participants ?? []).map((x) => ({ name: x.name, role: x.role })),
});

// Same table and rules as web/src/domain/game.ts.
export const STAT: Record<string, { unit: string; role: string; types: string[] }> = {
  'rec yds': { unit: 'rec yds', role: 'receiver', types: ['pass_reception', 'passing_touchdown'] },
  'rush yds': { unit: 'rush yds', role: 'rusher', types: ['rush', 'rushing_touchdown'] },
  'pass yds': { unit: 'pass yds', role: 'passer', types: ['pass_reception', 'passing_touchdown'] },
};

/** Yards a player has gained on plays that counted (no-play penalties don't). */
export function playerYards(plays: Play[], player: string, stat: keyof typeof STAT) {
  const s = STAT[stat];
  return plays
    .filter((p) => s.types.includes(p.type) && p.players.some((x) => x.name === player && x.role === s.role))
    .reduce((n, p) => n + (p.yards ?? 0), 0);
}

export const scoredTd = (plays: Play[], player: string) =>
  plays.some((p) => /touchdown/.test(p.type) && p.players.some((x) => x.name === player && x.role === 'scorer'));

const appears = (plays: Play[], player: string) => plays.some((p) => p.players.some((x) => x.name === player));

// ---- one leg ---------------------------------------------------------------------

export interface GameResult {
  status: string | null;
  teams: Team[];
  score: { away: number; home: number } | null;
  /** Points per period (quarters, halves, innings, periods; overtime appended), when known. */
  byPeriod?: { away: number[]; home: number[] } | null;
  /** NFL play-by-play, when a leg needs it. */
  plays: Play[] | null;
  /** MLB / basketball player box score, when a leg needs it (null: not fetched or not available). */
  box?: BoxPlayer[] | null;
}

/** One player's row of TheRundown's box score (events/{id}/players/stats). */
export interface BoxPlayer { id: string; name: string; complete: boolean; rows: BoxRow[] }

export interface LegInput {
  selection: string;
  stated_line: number | null;
  rundown_market_id: number | null;
  rundown_participant_id: string | null;
  /** Lines the books were stored at for this leg (used only when no line was said). */
  book_lines: number[];
  /** The leg's league ("NFL", "MLB", "WNBA"…), so a prop is read with the right stats. */
  sport?: string | null;
}

const settle = (diff: number): Result => (diff > 0 ? 'won' : diff < 0 ? 'lost' : 'push');
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

// Market ids → kind (TheRundown /markets). 52 passing TDs is not graded.
const KIND_BY_MARKET: Record<number, string> = { 1: 'moneyline', 2: 'spread', 3: 'total', 55: 'anytime_td', 57: 'rec yds', 53: 'rush yds', 51: 'pass yds', 52: 'passing tds' };

/** The kind of a leg: its matched market, else what the selection says. */
export function kindOf(leg: LegInput, betType: string) {
  if (leg.rundown_market_id !== null && KIND_BY_MARKET[leg.rundown_market_id]) return KIND_BY_MARKET[leg.rundown_market_id];
  const k = legKind({ bet_type: betType }, leg);
  if (k === 'teaser') return 'spread';
  if (k === 'player_prop') {
    const s = statOf(leg.selection);
    return s ?? 'unsupported prop';
  }
  return k;
}

const statOf = (sel: string) =>
  /\brec(eiving)?\s*(yds|yards)\b/i.test(sel) ? 'rec yds'
    : /\brush(ing)?\s*(yds|yards)\b/i.test(sel) ? 'rush yds'
      : /\bpass(ing)?\s*(yds|yards)\b/i.test(sel) ? 'pass yds' : null;

/** The part of a game a bet is on: periods `from`..`to` (0-based, inclusive; `to` null = to the end, overtime included). */
export interface Period { label: string; from: number; to: number | null }

const QUARTER = /\b(?:([1-4])q|q([1-4])|(1st|2nd|3rd|4th|first|second|third|fourth) quarter)\b/i;
const ORDINAL: Record<string, number> = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3, '4th': 4, fourth: 4 };

/**
 * A period bet's periods, by sport: null for a full-game bet, 'unsupported' for a period this
 * can't grade (a half in hockey, say). College basketball plays halves; the others here quarters.
 */
export function periodOf(sel: string, sport?: string | null): Period | 'unsupported' | null {
  if (!PERIOD.test(sel)) return null;
  const quarters = sport === 'NFL' || sport === 'NCAAF' || sport === 'NBA' || sport === 'WNBA';
  const halves = sport === 'NCAAB';
  if (/\b(1h|1st half|first half)\b/i.test(sel)) return quarters ? { label: '1st half', from: 0, to: 1 } : halves ? { label: '1st half', from: 0, to: 0 } : 'unsupported';
  if (/\b(2h|2nd half|second half)\b/i.test(sel)) return quarters ? { label: '2nd half', from: 2, to: null } : halves ? { label: '2nd half', from: 1, to: null } : 'unsupported';
  const q = QUARTER.exec(sel);
  if (q && quarters) {
    const n = Number(q[1] ?? q[2]) || ORDINAL[q[3].toLowerCase()];
    return { label: `Q${n}`, from: n - 1, to: n - 1 };
  }
  if (/\b(f5|first (5|five))\b/i.test(sel) && sport === 'MLB') return { label: 'first 5 innings', from: 0, to: 4 };
  if (/\b(1p|first period)\b/i.test(sel) && sport === 'NHL') return { label: '1st period', from: 0, to: 0 };
  return 'unsupported';
}

/** Both teams' points over a period, or null when the periods aren't all in the score yet. */
export function periodScore(by: GameResult['byPeriod'], p: Period): { away: number; home: number } | null {
  if (!by || by.away.length !== by.home.length) return null;
  const end = p.to === null ? by.away.length - 1 : p.to;
  if (end >= by.away.length || p.from > end) return null;
  const sum = (xs: number[]) => xs.slice(p.from, end + 1).reduce((n, x) => n + x, 0);
  return { away: sum(by.away), home: sum(by.home) };
}

const PERIOD = /\b(1h|2h|1st half|first half|2nd half|second half|1q|2q|3q|4q|q[1-4]|1st quarter|first quarter|f5|first (5|five)|1p|first period)\b/i;

/**
 * Grade a line-based leg (spread or total) at the stated line, or — with none said
 * — at every stored book line, only when they all agree.
 */
function atLine(leg: LegInput, diffAt: (line: number) => number, label: (line: number) => string): Graded {
  if (leg.stated_line !== null) {
    const line = Number(leg.stated_line);
    return { result: settle(diffAt(line)), why: label(line) };
  }
  const lines = [...new Set(leg.book_lines)];
  if (!lines.length) return { result: 'pending', why: 'no stated line and no stored book line' };
  const results = new Set(lines.map((l) => settle(diffAt(l))));
  if (results.size === 1) return { result: [...results][0], why: `${lines.map(label).join(' / ')} (no stated line; every book's line agrees)` };
  return { result: 'pending', why: `no stated line and the books' lines (${lines.map(signed).join(', ')}) give different results` };
}

/** Settle a prop's final stat: "N+" at N, Over / Under at the stated line (else every stored book line, if they agree). */
function settleSpec(spec: PropSpec, leg: LegInput, value: number, who: string): Graded {
  const unit = UNIT[spec.stat];
  if (spec.stat === 'tds' && spec.value === 1) {
    return value >= 1 ? { result: 'won', why: `${who} scored a TD` } : { result: 'lost', why: `${who} did not score` };
  }
  if (spec.op === 'atLeast') {
    const n = spec.value ?? 1;
    return { result: settleProp('atLeast', value, n), why: `${who} ${value} ${unit} (needed ${n}+)` };
  }
  const stated = leg.stated_line ?? spec.value;
  if (stated !== null) return { result: settleProp(spec.op, value, Number(stated)), why: `${who} ${value} ${unit} vs ${spec.op} ${stated}` };
  const lines = [...new Set(leg.book_lines)];
  if (!lines.length) return { result: 'pending', why: 'no stated line and no stored book line' };
  const results = new Set(lines.map((l) => settleProp(spec.op, value, l)));
  if (results.size === 1) return { result: [...results][0], why: `${who} ${value} ${unit} vs ${spec.op} ${lines.join(' / ')} (no stated line; every book's line agrees)` };
  return { result: 'pending', why: `no stated line and the books' lines (${lines.join(', ')}) give different results` };
}

/** A player prop (props.ts), from the play-by-play (NFL) or the box score (MLB, NBA, WNBA). */
export function gradeProp(spec: PropSpec, leg: LegInput, g: GameResult): Graded {
  const notIn = (who: string, where: string) => ({ result: 'pending' as Result, why: `${who} is not in the ${where} (inactive or a different name?)` });
  if (spec.sport === 'NFL') {
    const plays = g.plays;
    if (!plays) return { result: 'pending', why: 'no play-by-play for this game' };
    if (spec.players.length > 1) {
      // "A or B Anytime TD": won if either scores; lost only if both played and neither did.
      const scorer = spec.players.find((p) => touchdowns(plays, p) >= (spec.value ?? 1));
      if (scorer) return { result: 'won', why: `${scorer} scored a TD` };
      const missing = spec.players.filter((p) => !inPlays(plays, p));
      if (missing.length) return notIn(missing.join(' / '), 'play-by-play');
      return { result: 'lost', why: `neither ${spec.players.join(' nor ')} scored` };
    }
    if (!inPlays(plays, spec.player)) return notIn(spec.player, 'play-by-play');
    if (spec.stat === 'first td') {
      const first = firstTdScorer(plays);
      if (first && samePlayer(first, spec.player)) return { result: 'won', why: `${spec.player} scored the first TD` };
      return { result: 'lost', why: `first TD: ${first ?? 'none scored'}` };
    }
    const value = nflStat(plays, spec.player, spec.stat);
    if (value === null) return { result: 'pending', why: `${UNIT[spec.stat]} not in the play-by-play` };
    return settleSpec(spec, leg, value, spec.player);
  }
  if (!g.box) return { result: 'pending', why: 'no player stats source for this game' };
  const p = g.box.find((b) => (leg.rundown_participant_id !== null && b.id === leg.rundown_participant_id) || samePlayer(b.name, spec.player));
  if (!p) return notIn(spec.player, 'box score');
  if (!p.complete) return { result: 'pending', why: 'box score not complete' };
  const value = boxStat(p.rows, spec.stat);
  if (value === null) return { result: 'pending', why: `${UNIT[spec.stat]} not in the box score` };
  return settleSpec(spec, leg, value, spec.player);
}

export function gradeLeg(leg: LegInput, betType: string, g: GameResult): Graded {
  if (g.status === 'STATUS_CANCELED') return { result: 'void', why: 'game cancelled' };
  if (!g.status || !/^STATUS_FINAL/.test(g.status)) return { result: 'pending', why: `game not final (${g.status ?? 'no status'})` };
  if (!g.score) return { result: 'pending', why: 'final but no score' };
  const sel = leg.selection;
  const kind = kindOf(leg, betType);
  const period = periodOf(sel, leg.sport);
  if (period === 'unsupported') return { result: 'pending', why: 'period bet — not graded for this sport' };
  if (period && kind !== 'spread' && kind !== 'moneyline' && kind !== 'total') return { result: 'pending', why: `${period.label} prop — not graded` };
  const scored = period ? periodScore(g.byPeriod, period) : g.score;
  if (!scored) return { result: 'pending', why: `no ${period!.label} score` };
  const { away, home } = scored;
  // A period bet or a team total is only graded at its own line: the books' stored lines are
  // the full game's. With no stated line, the number in the selection ("Dolphins 1H +7").
  const scoped = (l: LegInput, text: RegExp): LegInput => {
    const m = text.exec(sel);
    return { ...l, book_lines: [], stated_line: l.stated_line ?? (m ? Number(m[1]) : null) };
  };
  const at = period ? `${period.label}: ` : '';
  const spec = period ? null : parseProp(sel, leg.sport);
  if (spec && kind !== 'spread' && kind !== 'moneyline' && kind !== 'total') return gradeProp(spec, leg, g);

  if (kind === 'spread' || kind === 'moneyline') {
    const byText = selectedTeam(sel, g.teams);
    const byId = leg.rundown_participant_id ? g.teams.find((t) => String(t.team_id) === leg.rundown_participant_id) ?? null : null;
    if (byText && byId && byText !== byId) return { result: 'pending', why: `selection names ${byText.mascot} but the matched participant is ${byId.mascot}` };
    const team = byText ?? byId;
    if (!team) return { result: 'pending', why: 'cannot tell which team the selection is on' };
    const margin = team.is_home ? home - away : away - home;
    const a = g.teams.find((t) => t.is_away);
    const h = g.teams.find((t) => t.is_home);
    const final = `${a?.abbreviation ?? 'away'} ${away}–${home} ${h?.abbreviation ?? 'home'}`;
    const tag = `${at}${margin === 0 ? `tied (${final})` : `${team.mascot} ${margin > 0 ? 'won' : 'lost'} by ${Math.abs(margin)} (${final})`}`;
    if (kind === 'moneyline') return { result: settle(margin), why: tag };
    return atLine(period ? scoped(leg, /([+-]\d+(?:\.\d+)?)\s*(?:\(|$)/) : leg, (line) => margin + line, (line) => `${tag} at ${signed(line)}`);
  }

  if (kind === 'total') {
    const ou = /\bunder\b/i.test(sel) ? 'under' : /\bover\b/i.test(sel) ? 'over' : null;
    if (!ou) return { result: 'pending', why: 'total without Over/Under' };
    const named = g.teams.filter((t) => ` ${norm(sel)} `.includes(` ${norm(t.mascot)} `) || ` ${norm(sel)} `.includes(` ${norm(t.name)} `));
    const OU_LINE = /\b(?:over|under)\s+(\d+(?:\.\d+)?)/i;
    if (named.length === 1) {
      // A team total: that team's points.
      const team = named[0];
      const pts = team.is_home ? home : away;
      return atLine(scoped(leg, OU_LINE), (line) => (ou === 'over' ? pts - line : line - pts), (line) => `${at}${team.mascot} scored ${pts} vs ${ou} ${line}`);
    }
    const pts = away + home;
    const fromText = OU_LINE.exec(sel);
    const withLine = period ? scoped(leg, OU_LINE) : leg.stated_line === null && fromText ? { ...leg, stated_line: Number(fromText[1]) } : leg;
    return atLine(withLine, (line) => (ou === 'over' ? pts - line : line - pts), (line) => `${at}${pts} points vs ${ou} ${line}`);
  }

  if (kind === 'rec yds' || kind === 'rush yds' || kind === 'pass yds' || kind === 'anytime_td') {
    if (!g.plays) return { result: 'pending', why: 'no play-by-play for this game' };
    if (kind === 'anytime_td') {
      const m = /^(.+?)\s+anytime\s+(td|touchdown)/i.exec(sel);
      if (!m) return { result: 'pending', why: 'cannot read the player from the selection' };
      const player = m[1].trim();
      if (scoredTd(g.plays, player)) return { result: 'won', why: `${player} scored a TD` };
      if (!appears(g.plays, player)) return { result: 'pending', why: `${player} is not in the play-by-play (inactive or a different name?)` };
      return { result: 'lost', why: `${player} did not score` };
    }
    const m = /^(.+?)\s+(over|under)\s+(\d+(?:\.\d+)?)/i.exec(sel);
    if (!m) return { result: 'pending', why: 'cannot read player / over-under / line from the selection' };
    const [, rawPlayer, ou, lineStr] = m;
    const player = rawPlayer.trim();
    const line = leg.stated_line !== null ? Number(leg.stated_line) : Number(lineStr);
    if (!appears(g.plays, player)) return { result: 'pending', why: `${player} is not in the play-by-play (inactive or a different name?)` };
    const yds = playerYards(g.plays, player, kind);
    const over = ou.toLowerCase() === 'over';
    return { result: settle(over ? yds - line : line - yds), why: `${player} ${yds} ${STAT[kind].unit} vs ${ou.toLowerCase()} ${line}` };
  }

  return { result: 'pending', why: `market not graded (${kind})` };
}

// ---- one idea --------------------------------------------------------------------

/** Combine leg results (teaser / parlay rules in the header). */
export function combine(results: Result[]): Result {
  if (results.length === 1) return results[0];
  if (results.includes('lost')) return 'lost';
  if (results.includes('pending')) return 'pending';
  const live = results.filter((r) => r !== 'push' && r !== 'void');
  if (!live.length) return results.every((r) => r === 'void') ? 'void' : 'push';
  return 'won';
}

// ---- run -------------------------------------------------------------------------

interface DbLeg {
  id: string;
  idea_id: string;
  position: number;
  sport: string;
  selection: string;
  stated_line: number | null;
  starts_at: string;
  rundown_event_id: string | null;
  rundown_market_id: number | null;
  rundown_participant_id: string | null;
  result: Result;
  line_snapshots: { book: string; line: number | null; captured_at: string }[];
}
interface DbIdea { id: string; bet_type: string; result: Result; graded_at: string | null; bet_legs: DbLeg[] }

/** A pending reason without the leg-specific detail, for the summary. */
const reasonKey = (why: string) =>
  / is not in the play-by-play/.test(why) ? 'player not in the play-by-play'
    : / is not in the box score/.test(why) ? 'player not in the box score'
    : /^no stated line and the books/.test(why) ? 'no stated line and the books disagree'
      : why.replace(/\s*\(.*\)$/, '');

const isFinal = (body: { events?: RundownEvent[] }) => /^STATUS_FINAL|^STATUS_CANCELED/.test(body.events?.[0]?.score?.event_status ?? '');

/**
 * The player box score (MLB / basketball props): only the stats props.ts reads, only these
 * players when every leg knows its TheRundown participant id (≤ 6 per call). Kept on disk
 * once the game is final and every row is complete. Null (with why) when it isn't available.
 */
async function fetchBox(eventId: string, sportId: number, playerIds: string[] | null): Promise<{ box: BoxPlayer[] | null; why?: string }> {
  const stats = BOX_STAT_IDS[sportId];
  if (!stats) return { box: null, why: `no box-score stats for sport ${sportId}` };
  const chunks = playerIds ? Array.from({ length: Math.ceil(playerIds.length / 6) }, (_, i) => playerIds.slice(i * 6, i * 6 + 6)) : [null];
  const box: BoxPlayer[] = [];
  try {
    for (const ids of chunks) {
      type Raw = { player: { id: number; display_name: string }; meta?: { complete?: boolean }; stats: { stat: { name: string; category: string }; value: string }[] }[];
      const done = (b: Raw) => Array.isArray(b) && b.length > 0 && b.every((p) => p.meta?.complete);
      const rows = await get<Raw>(`events/${eventId}/players/stats?stats_ids=${stats.join(',')}${ids ? `&player_ids=${ids.join(',')}` : ''}`, { persist: done });
      for (const p of Array.isArray(rows) ? rows : []) {
        box.push({ id: String(p.player.id), name: p.player.display_name, complete: !!p.meta?.complete, rows: p.stats.map((x) => ({ name: x.stat.name, category: x.stat.category, value: x.value })) });
      }
    }
  } catch (e) {
    return { box: null, why: e instanceof Error ? e.message : String(e) };
  }
  return { box };
}

async function fetchGame(eventId: string, needPlays: boolean, needBox: string[] | null | false = false): Promise<GameResult> {
  const ev = (await get(`events/${eventId}?affiliate_ids=0`, { persist: isFinal })).events?.[0];
  const status = ev?.score?.event_status ?? null;
  const s = ev?.score;
  const score = s && typeof s.score_away === 'number' && typeof s.score_home === 'number' ? { away: s.score_away, home: s.score_home } : null;
  const byPeriod = Array.isArray(s?.score_away_by_period) && Array.isArray(s?.score_home_by_period) ? { away: s.score_away_by_period, home: s.score_home_by_period } : null;
  let plays: Play[] | null = null;
  if (needPlays && status && /^STATUS_FINAL/.test(status)) {
    // Walk back through the play-by-play 500 at a time (as engine/src/game.ts does).
    const raw: RawPlay[] = [];
    let before: number | null = null;
    for (;;) {
      const page = await get<{ plays?: RawPlay[] }>(`events/${eventId}/plays?limit=500${before ? `&before_sequence=${before}` : ''}`, { persist: true });
      const batch = page.plays ?? [];
      raw.unshift(...batch);
      if (batch.length < 500) break;
      before = Math.min(...batch.map((p) => p.sequence));
    }
    plays = raw.sort((a, b) => a.sequence - b.sequence).map(toPlay);
  }
  let box: BoxPlayer[] | null = null;
  if (needBox !== false && ev && status && /^STATUS_FINAL/.test(status)) {
    const got = await fetchBox(eventId, ev.sport_id, needBox);
    if (got.why) console.log(`  box score ${eventId}: ${got.why}`);
    box = got.box;
  }
  return { status, teams: ev?.teams ?? [], score, byPeriod, plays, box };
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  // A game is at least ~2.5 hours; don't ask TheRundown about ones that can't be over.
  const cutoff = Date.now() - 2.5 * 3600 * 1000;
  const ideas = await selectAll<DbIdea>(
    'bet_ideas?select=id,bet_type,result,graded_at,bet_legs(id,idea_id,position,sport,selection,stated_line,starts_at,rundown_event_id,' +
      'rundown_market_id,rundown_participant_id,result,line_snapshots(book,line,captured_at))&order=created_at',
  );
  const open = ideas.filter((i) => i.result === 'pending' || i.bet_legs.some((l) => l.result === 'pending'));

  // Which events to fetch, and whether each needs play-by-play (NFL props) or a box score
  // (MLB / basketball props: the players' participant ids, or null for every player).
  const events = new Map<string, { plays: boolean; box: string[] | null | false }>();
  for (const i of open) {
    for (const l of i.bet_legs) {
      if (l.result !== 'pending' || !l.rundown_event_id || Date.parse(l.starts_at) > cutoff) continue;
      const kind = kindOf({ ...l, book_lines: [] }, i.bet_type);
      const spec = kind === 'spread' || kind === 'moneyline' || kind === 'total' ? null : parseProp(l.selection, l.sport);
      const e = events.get(l.rundown_event_id) ?? { plays: false, box: false };
      if (l.sport === 'NFL' && (spec || ['rec yds', 'rush yds', 'pass yds', 'anytime_td'].includes(kind))) e.plays = true;
      if (spec && spec.sport !== 'NFL') {
        const ids = e.box === false ? [] : e.box;
        e.box = ids === null || !l.rundown_participant_id ? null : [...new Set([...ids, l.rundown_participant_id])];
      }
      events.set(l.rundown_event_id, e);
    }
  }
  const games = new Map<string, GameResult>();
  for (const [id, need] of events) games.set(id, await fetchGame(id, need.plays, need.box));

  const legWrites: { id: string; result: Result }[] = [];
  const ideaWrites: { id: string; result: Result; graded_at: string | null }[] = [];
  const counts: Record<string, number> = {};
  const pendingWhy: Record<string, number> = {};
  const now = new Date().toISOString();

  for (const i of open) {
    const legs = [...i.bet_legs].sort((a, b) => a.position - b.position);
    const graded = legs.map((l) => {
      if (l.result !== 'pending') return { result: l.result, why: 'already graded' };
      if (!l.rundown_event_id) return { result: 'pending' as Result, why: 'no TheRundown event (unmatched)' };
      if (Date.parse(l.starts_at) > cutoff) return { result: 'pending' as Result, why: 'game not over yet' };
      // The current line at each book (refresh-lines keeps older rows as history).
      const lines = latestPerBook(l.line_snapshots).map((s) => s.line).filter((n): n is number => n !== null).map(Number);
      return gradeLeg({ ...l, stated_line: l.stated_line === null ? null : Number(l.stated_line), book_lines: lines, sport: l.sport }, i.bet_type, games.get(l.rundown_event_id)!);
    });
    legs.forEach((l, k) => {
      if (graded[k].result !== l.result) legWrites.push({ id: l.id, result: graded[k].result });
    });
    const result = i.result === 'pending' ? combine(graded.map((g) => g.result)) : i.result;
    if (result !== i.result) ideaWrites.push({ id: i.id, result, graded_at: i.graded_at ?? now });
    counts[result] = (counts[result] ?? 0) + 1;
    const line = legs.map((l, k) => `${l.selection} → ${graded[k].result} (${graded[k].why})`).join(' | ');
    if (result === 'pending') for (const g of graded) if (g.result === 'pending') pendingWhy[reasonKey(g.why)] = (pendingWhy[reasonKey(g.why)] ?? 0) + 1;
    if (result !== 'pending' || legs.some((l) => l.rundown_event_id && Date.parse(l.starts_at) <= cutoff)) {
      console.log(`${result.padEnd(7)} ${i.bet_type.padEnd(11)} ${i.id.slice(0, 8)}  ${line}`);
    }
  }

  console.log(`\n${open.length} open ideas · ${games.size} games fetched · results: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`pending legs by reason: ${Object.entries(pendingWhy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v}× ${k}`).join('; ') || 'none'}`);
  console.log(`${dry ? 'would write' : 'writing'}: ${legWrites.length} leg results, ${ideaWrites.length} idea results`);

  if (!dry) {
    for (const w of legWrites) await rest('PATCH', `bet_legs?id=eq.${w.id}&result=neq.${w.result}`, { result: w.result });
    for (const w of ideaWrites) await rest('PATCH', `bet_ideas?id=eq.${w.id}&result=neq.${w.result}`, { result: w.result, graded_at: w.result === 'pending' ? null : w.graded_at });
    console.log('written');
  }
  console.log(`TheRundown data points: ${datapointsUsed()}`);
}

if (import.meta.main) await main();
