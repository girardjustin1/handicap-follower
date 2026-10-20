/**
 * One game, as saved by `engine/src/game.ts` from TheRundown: score, quarter
 * scores, play-by-play and the pre-game spread history. Everything the Game
 * screen shows about the game itself is derived from this — nothing is made up.
 */
import type { BetIdea, BetType, Leg } from './types';
import { firstTdScorer, inPlays, nflStat, parseProp, samePlayer, touchdowns, UNIT, type PropSpec } from './props.ts';

export interface Play {
  seq: number;
  q: number;
  clock: string;
  team: string | null;
  type: string;
  text: string;
  scoring: boolean;
  /** [away, home] after this play. */
  score: [number, number];
  at: string;
  yards: number | null;
  situation: string | null;
  players: { name: string; role: string }[];
}

export interface SpreadPoint {
  t: string;
  line: number;
  price: number;
}

export interface GameFeed {
  source: string;
  event_id: string;
  fetched_at: string;
  sport: string;
  away: { name: string; abbr: string };
  home: { name: string; abbr: string };
  starts_at: string;
  venue: string | null;
  broadcast: string | null;
  status: string | null;
  final: { away: number | null; home: number | null };
  by_period: { away: number[]; home: number[] };
  /** Main-line spread for `side` at one book, kept only where it changed. */
  spread_history: { book: string; side: string; points: SpreadPoint[] };
  plays: Play[];
  /**
   * The engine's newest read of the game (`games` row, live/games.ts), for a game polled
   * live. It is the authority for status, score, period, clock and quarter scores — the
   * plays can trail it, and outside football there are none. Saved fixtures have none.
   */
  live?: LiveGame;
}

export interface LiveGame {
  status: string | null;
  score: { away: number; home: number } | null;
  period: number | null;
  clock: string | null;
  /** Down & distance right now (football), when the engine's last event read had one. */
  situation: string | null;
  byPeriod: { away: number[]; home: number[] };
  updatedAt: string;
}

export type Phase = 'pre' | 'live' | 'final';

/** The game as of play `atPlay` (inclusive), or as fetched when omitted. */
export interface GameState {
  phase: Phase;
  plays: Play[];
  last: Play | null;
  score: { away: number; home: number };
  quarter: number;
  clock: string;
  /** Points per quarter so far, [away[], home[]]. */
  byPeriod: { away: number[]; home: number[] };
}

const OVER = new Set(['end_of_game']);
/** TheRundown's final statuses (STATUS_FINAL, STATUS_FINAL_OT…). */
export const isFinalStatus = (s: string | null | undefined) => !!s && /^STATUS_FINAL/.test(s);
/** Statuses that mean the game is on (or paused mid-game). */
const LIVE_STATUS = /^STATUS_(IN_PROGRESS|HALFTIME|END_PERIOD|END_OF_PERIOD|DELAYED|RAIN_DELAY|SUSPENDED)/;

export function stateAt(feed: GameFeed, atPlay?: number): GameState {
  const g = playsState(feed, atPlay);
  // Live: the engine's newest read wins over the plays (a replay — atPlay — never uses it).
  const live = atPlay === undefined ? feed.live : undefined;
  if (!live) return g;
  const phase: Phase = isFinalStatus(live.status) ? 'final' : (live.status && LIVE_STATUS.test(live.status)) || g.plays.length ? 'live' : 'pre';
  const score = live.score ?? g.score;
  const byPeriod = live.byPeriod.away.length || live.byPeriod.home.length ? live.byPeriod : g.byPeriod;
  const last = g.last && live.situation && phase === 'live' ? { ...g.last, situation: live.situation } : g.last;
  return { ...g, phase, score, byPeriod, last, quarter: live.period ?? g.quarter, clock: live.clock ?? g.last?.clock ?? '' };
}

function playsState(feed: GameFeed, atPlay?: number): GameState {
  const all = feed.plays;
  const plays = atPlay === undefined ? all : all.slice(0, atPlay + 1);
  const last = plays.at(-1) ?? null;
  const ended = atPlay === undefined ? isFinalStatus(feed.status) : !!last && OVER.has(last.type);
  const phase: Phase = ended ? 'final' : plays.length ? 'live' : 'pre';
  const score = last ? { away: last.score[0], home: last.score[1] } : { away: 0, home: 0 };

  // Quarter scores from the score after each quarter's last play.
  const quarters = Math.max(4, last?.q ?? 0);
  const away: number[] = [];
  const home: number[] = [];
  let prev: [number, number] = [0, 0];
  for (let q = 1; q <= quarters; q++) {
    const inQ = plays.filter((p) => p.q === q);
    if (!inQ.length) break;
    const end = inQ.at(-1)!.score;
    away.push(end[0] - prev[0]);
    home.push(end[1] - prev[1]);
    prev = end;
  }
  return { phase, plays, last, score, quarter: last?.q ?? 0, clock: last?.clock ?? '15:00', byPeriod: { away, home } };
}

export const quarterLabel = (q: number) => (q <= 4 ? `Q${q}` : q === 5 ? 'OT' : `${q - 4}OT`);

/** A period's short label for the sport: Q1–Q4/OT (football, basketball), P1–P3/OT (hockey), innings 1–9+ (baseball). */
export function periodLabel(sport: string, n: number) {
  if (sport === 'MLB') return String(n);
  if (sport === 'NHL') return n <= 3 ? `P${n}` : n === 4 ? 'OT' : n === 5 ? 'SO' : `${n - 3}OT`;
  return quarterLabel(n);
}

/** The period's long label in the scoreboard: "Q3", "P2", "Inning 7". */
export const periodName = (sport: string, n: number) => (sport === 'MLB' ? `Inning ${n}` : periodLabel(sport, n));

// ---- tracking a bet against the plays ------------------------------------------

export type TrackStatus = 'pending' | 'ahead' | 'behind' | 'won' | 'lost' | 'push';

export interface Track {
  status: TrackStatus;
  /** Short state, e.g. "19 of 27.5 rec yds" or "Cowboys trail by 8". */
  label: string;
  /** For yardage props: progress toward the line. */
  meter?: { value: number; target: number; unit: string };
}

const STAT: Record<string, { unit: string; role: string; types: string[] }> = {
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

/** Does this leg belong to this feed's game? */
export const isOnGame = (leg: Leg, feed: GameFeed) =>
  leg.game.awayAbbr === feed.away.abbr && leg.game.homeAbbr === feed.home.abbr && Date.parse(leg.game.startsAt) === Date.parse(feed.starts_at);

const settle = (diff: number, final: boolean): TrackStatus =>
  final ? (diff > 0 ? 'won' : diff < 0 ? 'lost' : 'push') : diff > 0 ? 'ahead' : 'behind';

// ---- reading a selection -------------------------------------------------------------
//
// Same rules as engine/src/grade.ts (`kindOf`, `gradeLeg`) and engine/src/match.ts
// (`legKind`, `selectedTeam`), so the live tracker and the grade agree. Team names
// may be bare mascots ("Cowboys", the fixtures) or full names ("Dallas Cowboys",
// the database).

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const hasPhrase = (text: string, phrase: string) => !!phrase && ` ${text} `.includes(` ${phrase} `);

/** Ways a team can be named, longest first: the full name, its endings ("Red Sox", "Cowboys"), its beginnings ("Tampa Bay", "Ohio State"), then the abbreviation. */
function teamPhrases(name: string, abbr: string): { phrase: string; weight: number }[] {
  const words = norm(name).split(' ').filter(Boolean);
  const out: { phrase: string; weight: number }[] = [];
  for (let k = words.length; k >= 1; k--) {
    out.push({ phrase: words.slice(words.length - k).join(' '), weight: k });
    if (k < words.length) out.push({ phrase: words.slice(0, k).join(' '), weight: k });
  }
  out.push({ phrase: norm(abbr), weight: 0 });
  return out;
}

/**
 * Which team a leg is on, from its selection text ("Cowboys -8.5" → home, "Ohio State -14" → away).
 * The most specific match wins; if both teams match equally ("Los Angeles -3" in a Rams–Chargers
 * game, "Phillies to win series vs Braves"), it's unknown rather than a guess.
 */
export function legSide(leg: Leg): 'away' | 'home' | null {
  const text = norm(leg.selection);
  const sides = [
    { side: 'away' as const, phrases: teamPhrases(leg.game.away, leg.game.awayAbbr) },
    { side: 'home' as const, phrases: teamPhrases(leg.game.home, leg.game.homeAbbr) },
  ];
  const best = sides.map((s) => Math.max(-1, ...s.phrases.filter((p) => hasPhrase(text, p.phrase)).map((p) => p.weight)));
  if (best[0] < 0 && best[1] < 0) return null;
  if (best[0] === best[1]) return null;
  return best[0] > best[1] ? 'away' : 'home';
}

/** Teams a selection names (for telling a game total from a team total). Longer names are consumed first, so "White Sox" doesn't also count as "Red Sox". */
function teamsNamed(leg: Leg): number {
  let text = norm(leg.selection);
  const all = [
    ...teamPhrases(leg.game.away, leg.game.awayAbbr).map((p) => ({ ...p, side: 'away' })),
    ...teamPhrases(leg.game.home, leg.game.homeAbbr).map((p) => ({ ...p, side: 'home' })),
  ]
    .filter((p) => p.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  const named = new Set<string>();
  for (const p of all) {
    if (hasPhrase(text, p.phrase)) {
      named.add(p.side);
      text = ` ${text} `.replace(` ${p.phrase} `, ' ').trim();
    }
  }
  return named.size;
}

/** Half / quarter / first-five bets: not tracked (and not graded). */
const PERIOD = /\b(1h|2h|1st half|first half|2nd half|second half|1q|2q|3q|4q|q[1-4]|1st quarter|first quarter|f5|first (5|five)|1p|first period)\b/i;

const statOf = (sel: string): 'rec yds' | 'rush yds' | 'pass yds' | null =>
  /\brec(eiving)?\s*(yds|yards)\b/i.test(sel) ? 'rec yds'
    : /\brush(ing)?\s*(yds|yards)\b/i.test(sel) ? 'rush yds'
      : /\bpass(ing)?\s*(yds|yards)\b/i.test(sel) ? 'pass yds' : null;

export type LegKind = 'spread' | 'moneyline' | 'total' | 'rec yds' | 'rush yds' | 'pass yds' | 'anytime_td' | 'unsupported';

/** What kind of bet one leg is. A parlay leg says so in its own text ("Commanders ML", "Under 51"). */
export function legKind(betType: BetType, selection: string): LegKind {
  let kind: string = betType;
  if (betType === 'parlay') {
    kind = /receiving yards|rec yds|rushing yards|rush yds|passing yards|pass yds|passing touchdowns|passing tds/i.test(selection) ? 'player_prop'
      : /\banytime\b/i.test(selection) ? 'anytime_td'
        : /\b(over|under)\b/i.test(selection) ? 'total'
          : /\b(ml|moneyline)\b/i.test(selection) ? 'moneyline'
            : /[+-]\s?\d|\bpk\b|pick'?em/i.test(selection) ? 'spread' : 'unsupported';
  }
  if (kind === 'teaser' || kind === 'spread') return 'spread';
  if (kind === 'player_prop') return statOf(selection) ?? 'unsupported';
  if (kind === 'moneyline' || kind === 'total' || kind === 'anytime_td') return kind;
  return 'unsupported';
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

/** The line(s) to judge at: the one said on air, else every book's line (only trusted when they all agree). */
const linesFor = (stated: number | null, bookLines: number[]) => (stated !== null ? [stated] : [...new Set(bookLines)]);

/**
 * A player prop read by props.ts (the engine's parser, copied byte for byte): receptions,
 * "N+" ladders, rush + rec yards, longest reception / completion, attempts, N+ TDs, first
 * TD, "A or B Anytime TD". Same rules as engine/src/grade.ts `gradeProp`. Only NFL props
 * are tracked here (from the plays); MLB / basketball props are graded from box scores.
 */
function trackProp(spec: PropSpec, g: GameState, statedLine: number | null, bookLines: number[]): Track | null {
  if (spec.sport !== 'NFL') return null;
  const final = g.phase === 'final';
  const plays = g.plays;
  const noTd: Track = { status: final ? 'lost' : 'behind', label: final ? 'No touchdown' : 'No TD yet' };
  const absent: Track = { status: 'pending', label: 'Not in the play-by-play' };
  if (spec.players.length > 1) {
    const scorer = spec.players.find((p) => touchdowns(plays, p) >= (spec.value ?? 1));
    if (scorer) return { status: 'won', label: `${scorer} scored a TD` };
    return final && spec.players.some((p) => !inPlays(plays, p)) ? absent : noTd;
  }
  // A player who never shows up by the final whistle may have been inactive: not graded.
  if (final && !inPlays(plays, spec.player)) return absent;
  if (spec.stat === 'first td') {
    const first = firstTdScorer(plays);
    if (!first) return noTd;
    return samePlayer(first, spec.player) ? { status: 'won', label: 'Scored the first TD' } : { status: 'lost', label: `First TD: ${first}` };
  }
  const value = nflStat(plays, spec.player, spec.stat);
  if (value === null) return null;
  if (spec.stat === 'tds' && spec.value === 1) return value >= 1 ? { status: 'won', label: 'Scored a TD' } : noTd;
  const unit = UNIT[spec.stat];
  if (spec.op === 'atLeast') {
    const n = spec.value ?? 1;
    const hit = value >= n;
    return { status: hit ? 'won' : final ? 'lost' : 'behind', label: hit || final ? `${value} ${unit}` : `${n - value} to go`, meter: { value, target: n, unit } };
  }
  const lines = linesFor(statedLine ?? spec.value, bookLines);
  if (!lines.length) return null;
  const over = spec.op === 'over';
  const at = (line: number): TrackStatus => {
    const diff = over ? value - line : line - value;
    return final ? settle(diff, true) : over ? (diff > 0 ? 'won' : 'behind') : diff < 0 ? 'lost' : 'ahead';
  };
  const statuses = new Set(lines.map(at));
  if (statuses.size > 1) return { status: 'pending', label: `${value} ${unit} · depends on the line (${lines.join(' / ')})` };
  const line = lines[0];
  const label = over && !final && value <= line ? `${Math.ceil(line - value)} to go` : `${value} ${unit}`;
  return { status: [...statuses][0], label, ...(lines.length === 1 ? { meter: { value, target: line, unit } } : {}) };
}

/**
 * Where one leg stands right now, from the plays so far. `bookLines` are the
 * books' stored lines for this leg, used only when no line was said on air.
 * Null when the leg can't be tracked (unknown team, period bet, unsupported prop…).
 */
export function trackLeg(leg: Leg, betType: BetType, g: GameState, bookLines: number[] = []): Track | null {
  const final = g.phase === 'final';
  const sel = leg.selection;
  if (PERIOD.test(sel)) return null;
  // Player props first (the engine's legKind: a parlay leg it can read as a prop is one).
  const spec = parseProp(sel, leg.game.sport);
  if (spec && (betType === 'parlay' || !['spread', 'teaser', 'moneyline', 'total'].includes(betType))) {
    return g.phase === 'pre' ? (spec.sport === 'NFL' ? { status: 'pending', label: 'Not started' } : null) : trackProp(spec, g, leg.statedLine, bookLines);
  }
  const kind = legKind(betType, sel);
  if (kind === 'unsupported') return null;
  if (g.phase === 'pre') return { status: 'pending', label: 'Not started' };

  if (kind === 'spread' || kind === 'moneyline') {
    const side = legSide(leg);
    if (!side) return null;
    const team = side === 'home' ? leg.game.home : leg.game.away;
    const margin = side === 'home' ? g.score.home - g.score.away : g.score.away - g.score.home;
    if (kind === 'moneyline') {
      const status = settle(margin, final);
      return { status, label: margin === 0 ? `${team} tied` : `${team} ${margin > 0 ? (final ? 'won' : 'lead') : final ? 'lost' : 'trail'} by ${Math.abs(margin)}` };
    }
    const lines = linesFor(leg.statedLine, bookLines);
    if (!lines.length) return null;
    const lead = margin === 0 ? `${team} tied` : margin > 0 ? `${team} lead by ${margin}` : `${team} trail by ${-margin}`;
    const shown = final ? lead.replace('lead', 'won').replace('trail', 'lost') : lead;
    const statuses = new Set(lines.map((l) => settle(margin + l, final)));
    if (statuses.size > 1) return { status: 'pending', label: `${shown} · depends on the line (${lines.map(signed).join(' / ')})` };
    const status = [...statuses][0];
    const diff = margin + lines[0];
    const verdict = final ? (status === 'won' ? 'covered' : status === 'push' ? 'push' : 'did not cover') : diff > 0 ? 'covering' : diff === 0 ? 'on the number' : 'not covering';
    return { status, label: `${shown} · ${verdict}${leg.statedLine === null ? ` at ${lines.map(signed).join(' / ')}` : ''}` };
  }

  if (kind === 'total') {
    const ou = /\bunder\b/i.test(sel) ? 'under' : /\bover\b/i.test(sel) ? 'over' : null;
    if (!ou) return null; // no side said
    const fromText = /\b(?:over|under)\s+(\d+(?:\.\d+)?)/i.exec(sel);
    // A team total: that team's points, at its own line only (the stored book lines are the game total's).
    const side = teamsNamed(leg) === 1 ? legSide(leg) : null;
    if (teamsNamed(leg) === 1 && !side) return null;
    const lines = linesFor(leg.statedLine ?? (fromText ? Number(fromText[1]) : null), side ? [] : bookLines);
    if (!lines.length) return null;
    const pts = side === 'home' ? g.score.home : side === 'away' ? g.score.away : g.score.away + g.score.home;
    const what = side ? `${side === 'home' ? leg.game.home : leg.game.away} ${pts} points` : `${pts} total points`;
    const over = ou === 'over';
    // An over can hit early; an under can only lose early.
    const at = (line: number): TrackStatus => {
      const diff = over ? pts - line : line - pts;
      return final ? settle(diff, true) : over ? (diff > 0 ? 'won' : 'behind') : diff < 0 ? 'lost' : 'ahead';
    };
    const statuses = new Set(lines.map(at));
    if (statuses.size > 1) return { status: 'pending', label: `${what} · depends on the line (${lines.join(' / ')})` };
    return { status: [...statuses][0], label: what, ...(lines.length === 1 ? { meter: { value: pts, target: lines[0], unit: 'pts' } } : {}) };
  }

  if (kind === 'anytime_td') {
    const td = /^(.+?)\s+anytime\s+(td|touchdown)/i.exec(sel);
    if (!td) return null;
    const hit = scoredTd(g.plays, td[1].trim());
    return { status: hit ? 'won' : final ? 'lost' : 'behind', label: hit ? 'Scored a TD' : final ? 'No touchdown' : 'No TD yet' };
  }

  // Yardage props: "Jake Ferguson Over 27.5 Receiving Yards" / "… Rec Yds".
  const prop = /^(.+?)\s+(over|under)\s+(\d+(?:\.\d+)?)/i.exec(sel);
  if (!prop) return null;
  const [, rawPlayer, ou, lineStr] = prop;
  const player = rawPlayer.trim();
  const line = leg.statedLine ?? Number(lineStr);
  const yds = playerYards(g.plays, player, kind);
  const over = ou.toLowerCase() === 'over';
  const diff = over ? yds - line : line - yds;
  const status: TrackStatus = final ? settle(diff, true) : over ? (diff > 0 ? 'won' : 'behind') : diff < 0 ? 'lost' : 'ahead';
  const label = over && !final && diff <= 0 ? `${Math.ceil(line - yds)} to go` : `${yds} ${STAT[kind].unit}`;
  return { status, label, meter: { value: yds, target: line, unit: STAT[kind].unit } };
}

/** The books' lines for each leg of an idea: `legLines` (live multi-leg ideas) or `lines` (single leg). */
function bookLinesFor(idea: BetIdea, legIndex: number): number[] {
  const perLeg = (idea as BetIdea & { legLines?: { line: number | null }[][] }).legLines;
  const lines = perLeg ? (perLeg[legIndex] ?? []) : idea.legs.length === 1 ? idea.lines : [];
  return lines.map((l) => l.line).filter((x): x is number => x !== null);
}

/** The legs of an idea that are on this game, each with its live track. */
export function trackIdea(idea: BetIdea, feed: GameFeed, g: GameState) {
  return idea.legs
    .map((leg, i) => ({ leg, i }))
    .filter(({ leg }) => isOnGame(leg, feed))
    .map(({ leg, i }) => ({ leg, track: trackLeg(leg, idea.betType, g, bookLinesFor(idea, i)) }));
}

// ---- line history -----------------------------------------------------------------

/** The spread for one side over time; flips the book's side when needed. */
export function spreadFor(feed: GameFeed, side: 'away' | 'home') {
  const flip = (side === 'home' ? feed.home.abbr : feed.away.abbr) !== feed.spread_history.side;
  return {
    flipped: flip,
    points: feed.spread_history.points.map((p) => ({ t: Date.parse(p.t), line: flip ? -p.line : p.line, price: flip ? null : p.price })),
  };
}

/** The line in effect at time t (the last change at or before it). */
export function lineAt<T extends { t: number }>(points: T[], t: number): T | null {
  let hit: T | null = null;
  for (const p of points) if (p.t <= t) hit = p;
  return hit;
}
