/**
 * One game, as saved by `engine/src/game.ts` from TheRundown: score, quarter
 * scores, play-by-play and the pre-game spread history. Everything the Game
 * screen shows about the game itself is derived from this — nothing is made up.
 */
import type { BetIdea, BetType, Leg } from './types';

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

export function stateAt(feed: GameFeed, atPlay?: number): GameState {
  const all = feed.plays;
  const plays = atPlay === undefined ? all : all.slice(0, atPlay + 1);
  const last = plays.at(-1) ?? null;
  const ended = atPlay === undefined ? feed.status === 'STATUS_FINAL' : !!last && OVER.has(last.type);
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

/** Which team a leg is on, from its selection text ("Cowboys -8.5" → home). */
export function legSide(leg: Leg): 'away' | 'home' | null {
  if (leg.selection.includes(leg.game.home)) return 'home';
  if (leg.selection.includes(leg.game.away)) return 'away';
  return null;
}

/** Does this leg belong to this feed's game? */
export const isOnGame = (leg: Leg, feed: GameFeed) =>
  leg.game.awayAbbr === feed.away.abbr && leg.game.homeAbbr === feed.home.abbr && Date.parse(leg.game.startsAt) === Date.parse(feed.starts_at);

const settle = (diff: number, final: boolean): TrackStatus =>
  final ? (diff > 0 ? 'won' : diff < 0 ? 'lost' : 'push') : diff > 0 ? 'ahead' : 'behind';

/** Where one leg stands right now, from the plays so far. */
export function trackLeg(leg: Leg, betType: BetType, g: GameState): Track | null {
  const final = g.phase === 'final';
  if (g.phase === 'pre') return { status: 'pending', label: 'Not started' };
  const sel = leg.selection;
  const side = legSide(leg);
  const team = side === 'home' ? leg.game.home : leg.game.away;
  const margin = side === 'home' ? g.score.home - g.score.away : g.score.away - g.score.home;

  if ((betType === 'spread' || betType === 'teaser' || betType === 'parlay') && side && leg.statedLine !== null) {
    const diff = margin + leg.statedLine;
    const lead = margin === 0 ? `${team} tied` : margin > 0 ? `${team} lead by ${margin}` : `${team} trail by ${-margin}`;
    const status = settle(diff, final);
    const verdict = final ? (status === 'won' ? 'covered' : status === 'push' ? 'push' : 'did not cover') : diff > 0 ? 'covering' : diff === 0 ? 'on the number' : 'not covering';
    return { status, label: `${final ? lead.replace('lead', 'won').replace('trail', 'lost') : lead} · ${verdict}` };
  }

  if (betType === 'moneyline' && side) {
    const status = settle(margin, final);
    return { status, label: margin === 0 ? `${team} tied` : `${team} ${margin > 0 ? (final ? 'won' : 'lead') : final ? 'lost' : 'trail'} by ${Math.abs(margin)}` };
  }

  const total = /^(Over|Under) ([\d.]+)$/.exec(sel);
  if (total) {
    const line = Number(total[2]);
    const pts = g.score.away + g.score.home;
    const over = total[1] === 'Over';
    // An over can hit early; an under can only lose early.
    const diff = over ? pts - line : line - pts;
    const status: TrackStatus = final ? settle(diff, true) : over ? (diff > 0 ? 'won' : 'behind') : diff < 0 ? 'lost' : 'ahead';
    return { status, label: `${pts} total points`, meter: { value: pts, target: line, unit: 'pts' } };
  }

  const prop = /^(.+?) (Over|Under) ([\d.]+) (Rec Yds|Rush Yds|Pass Yds)$/i.exec(sel);
  if (prop) {
    const [, player, ou, lineStr, statName] = prop;
    const stat = statName.toLowerCase() as keyof typeof STAT;
    const line = Number(lineStr);
    const yds = playerYards(g.plays, player, stat);
    const over = ou.toLowerCase() === 'over';
    const diff = over ? yds - line : line - yds;
    const status: TrackStatus = final ? settle(diff, true) : over ? (diff > 0 ? 'won' : 'behind') : diff < 0 ? 'lost' : 'ahead';
    const label = over && !final && diff <= 0 ? `${Math.ceil(line - yds)} to go` : `${yds} ${STAT[stat].unit}`;
    return { status, label, meter: { value: yds, target: line, unit: STAT[stat].unit } };
  }

  const td = /^(.+?) Anytime TD$/i.exec(sel);
  if (td) {
    const hit = scoredTd(g.plays, td[1]);
    return { status: hit ? 'won' : final ? 'lost' : 'behind', label: hit ? 'Scored a TD' : final ? 'No touchdown' : 'No TD yet' };
  }
  return null;
}

/** The legs of an idea that are on this game, each with its live track. */
export function trackIdea(idea: BetIdea, feed: GameFeed, g: GameState) {
  return idea.legs.filter((l) => isOnGame(l, feed)).map((leg) => ({ leg, track: trackLeg(leg, idea.betType, g) }));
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
