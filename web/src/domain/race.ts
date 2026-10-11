/**
 * The bet tracker on a bet page: one number over game time against the bet's line —
 * a player's stat for a prop, the combined score for a total, the team's margin for a
 * spread or moneyline. Above (or, for an under, below) the line the tail wins.
 *
 * Built from the plays the cloud stores every 2 minutes (game_plays), the same plays
 * the grader reads. The verdict — won / lost / ahead / behind and its label — is
 * `trackLeg`'s, so the tracker and the grade always agree; this only adds the history.
 * Football only: other sports have no play-by-play here.
 */
import type { BetType, Leg } from './types';
import { legKind, legSide, trackLeg, type GameState, type Play, type Track } from './game';
import { isYesMarket, nflStat, parseProp, propTarget, samePlayer, touchdowns, UNIT } from './props';

export interface RacePoint {
  /** Minutes into the game. */
  t: number;
  v: number;
  /** A touchdown on this play (the player's, for a prop; any, for a score). */
  td: boolean;
}

export interface Race {
  /** "Hurts pass yds", "Total points", "Cowboys margin". */
  title: string;
  unit: string;
  /** The number to beat. */
  line: number;
  /** Where the tail wins: above the line (overs, "N+", spreads, moneylines) or below it (unders). */
  tailWins: 'above' | 'below';
  /** "150+", "Over 27.5", "Under 47.5", "−8.5", "to win". */
  lineLabel: string;
  /** From kickoff (t 0, v 0), one point each time the number changes. */
  points: RacePoint[];
  value: number;
  /** Signed numbers (a margin) or counts. */
  signed: boolean;
  phase: GameState['phase'];
  /** The game clock now, when live. */
  now: { q: number; clock: string } | null;
  /** Minutes into the game now (the full length when final). */
  elapsed: number;
  /** 60, or more with overtime. */
  length: number;
  track: Track;
  /** Counting stats only: when it crossed the line for good (an over can't un-hit). */
  cleared: { q: number; clock: string } | null;
  /** Counting stats only, live, after 5 minutes: straight-line pace to the end of regulation. */
  pace: number | null;
}

const REGULATION = 60;

/** Minutes into the game at a play's quarter and clock (NFL: 15-minute quarters, 10-minute OT). */
export function minutesAt(q: number, clock: string): number {
  const [m = 0, s = 0] = clock.split(':').map(Number);
  const left = m + s / 60;
  return q <= 4 ? (q - 1) * 15 + (15 - left) : REGULATION + (q - 5) * 10 + (10 - left);
}

const signedText = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

interface Metric {
  title: string;
  unit: string;
  line: number;
  tailWins: 'above' | 'below';
  lineLabel: string;
  signed: boolean;
  counting: boolean;
  /** The number after these plays. */
  at: (plays: Play[], last: Play) => number;
  /** Does this play change it? (Saves recounting on every play.) */
  touches: (p: Play) => boolean;
  td: (p: Play) => boolean;
}

function metricOf(leg: Leg, betType: BetType, bookLines: number[]): Metric | null {
  const sel = leg.selection;
  // No line said on air: the books' line. When they differ (−3 at one, −2.5 at another) the chart
  // is drawn at the one most books have (ties: the harder one to beat) and the label names them all.
  // The verdict stays trackLeg's, which says "depends on the line" when the books split it.
  const distinct = [...new Set(bookLines)].sort((a, b) => a - b);
  const oneLine = (stated: number | null) => {
    if (stated !== null) return stated;
    if (!distinct.length) return null;
    const count = (n: number) => bookLines.filter((x) => x === n).length;
    return [...distinct].sort((a, b) => count(b) - count(a) || a - b)[0];
  };
  const several = leg.statedLine === null && distinct.length > 1;
  const linesText = (fmt: (n: number) => string) => distinct.map(fmt).join('/');
  const isTd = (p: Play) => /touchdown/.test(p.type);
  const scoreTouch = (p: Play) => p.scoring;

  const spec = parseProp(sel, leg.game.sport);
  if (spec && (betType === 'parlay' || !['spread', 'teaser', 'moneyline', 'total'].includes(betType))) {
    if (spec.sport !== 'NFL' || spec.players.length > 1 || spec.stat === 'first td') return null;
    const last = spec.player.split(' ').slice(-1)[0];
    const involved = (p: Play) => p.players.some((x) => !!x.name && samePlayer(x.name, spec.player));
    const count = (plays: Play[]) => (spec.stat === 'tds' ? touchdowns(plays, spec.player) : (nflStat(plays, spec.player, spec.stat) ?? 0));
    const base = { title: `${last} ${UNIT[spec.stat]}`, unit: UNIT[spec.stat], signed: false, counting: true, at: (plays: Play[]) => count(plays), touches: involved, td: (p: Play) => isTd(p) && involved(p) };
    if (isYesMarket(spec)) {
      const n = spec.value ?? 1;
      return { ...base, line: n - 0.5, tailWins: 'above', lineLabel: n === 1 ? 'Anytime TD' : `${n}+ TDs` };
    }
    const target = propTarget(spec, leg.statedLine);
    const line = target.line ?? oneLine(null);
    if (line === null || !target.side) return null;
    if (spec.op === 'atLeast') return { ...base, line: spec.value ?? line, tailWins: 'above', lineLabel: `${spec.value}+` };
    return { ...base, line, tailWins: target.side === 'under' ? 'below' : 'above', lineLabel: `${target.side === 'under' ? 'Under' : 'Over'} ${target.line === null && several ? linesText(String) : line}` };
  }

  const kind = legKind(betType, sel);
  if (kind === 'total') {
    const ou = /\bunder\b/i.test(sel) ? 'under' : /\bover\b/i.test(sel) ? 'over' : null;
    const fromText = /\b(?:over|under)\s+(\d+(?:\.\d+)?)/i.exec(sel);
    const line = oneLine(leg.statedLine ?? (fromText ? Number(fromText[1]) : null));
    if (!ou || line === null) return null;
    return {
      title: 'Total points', unit: 'pts', line, tailWins: ou === 'under' ? 'below' : 'above', lineLabel: `${ou === 'under' ? 'Under' : 'Over'} ${leg.statedLine === null && !fromText && several ? linesText(String) : line}`,
      signed: false, counting: true, at: (_, p) => p.score[0] + p.score[1], touches: scoreTouch, td: isTd,
    };
  }
  if (kind === 'spread' || kind === 'moneyline') {
    const side = legSide(leg);
    if (!side) return null;
    const team = (side === 'home' ? leg.game.home : leg.game.away).split(' ').slice(-1)[0];
    const margin = (p: Play) => (side === 'home' ? p.score[1] - p.score[0] : p.score[0] - p.score[1]);
    const base = { title: `${team} margin`, unit: 'pts', tailWins: 'above' as const, signed: true, counting: false, at: (_: Play[], p: Play) => margin(p), touches: scoreTouch, td: isTd };
    if (kind === 'moneyline') return { ...base, line: 0, lineLabel: `${team} to win` };
    const spread = oneLine(leg.statedLine);
    if (spread === null) return null;
    // Covering means margin + spread > 0: a −8.5 favourite needs to win by 9+, a +10 dog can lose by 9.
    return { ...base, line: -spread, lineLabel: `${team} ${several ? linesText(signedText) : signedText(spread)}` };
  }
  return null;
}

/** The tracker for one leg, or null when it can't be drawn (not football, an untracked bet, no single line). */
export function raceOf(leg: Leg, betType: BetType, g: GameState, bookLines: number[] = []): Race | null {
  if (leg.game.sport !== 'NFL' && leg.game.sport !== 'NCAAF') return null;
  const track = trackLeg(leg, betType, g, bookLines);
  const m = track && metricOf(leg, betType, bookLines);
  if (!track || !m) return null;

  const points: RacePoint[] = [{ t: 0, v: 0, td: false }];
  let v = 0;
  let cleared: Race['cleared'] = null;
  const wins = (n: number) => (m.tailWins === 'above' ? n > m.line : n < m.line);
  g.plays.forEach((p, k) => {
    if (!m.touches(p)) return;
    const next = m.at(g.plays.slice(0, k + 1), p);
    if (next === v && !m.td(p)) return;
    v = next;
    points.push({ t: minutesAt(p.q, p.clock), v, td: m.td(p) });
    // An over / "N+" on a counting stat can't come back down once it's past the line.
    if (!cleared && m.counting && m.tailWins === 'above' && wins(v)) cleared = { q: p.q, clock: p.clock };
  });

  const lastT = points.at(-1)!.t;
  const final = g.phase === 'final';
  const length = Math.max(REGULATION, lastT, g.quarter > 4 ? minutesAt(g.quarter, '0:00') : 0);
  const elapsed = final ? length : g.phase === 'live' ? Math.max(lastT, minutesAt(g.quarter || 1, g.clock || '15:00')) : 0;
  const value = m.counting ? v : (g.phase === 'pre' ? 0 : (legSide(leg) === 'home' ? g.score.home - g.score.away : g.score.away - g.score.home));
  const pace = m.counting && !cleared && g.phase === 'live' && elapsed >= 5 && elapsed < REGULATION ? Math.round((value / elapsed) * REGULATION) : null;
  const now = g.phase === 'live' && g.quarter ? { q: g.quarter, clock: g.clock } : null;
  return { title: m.title, unit: m.unit, line: m.line, tailWins: m.tailWins, lineLabel: m.lineLabel, points, value, signed: m.signed, phase: g.phase, now, elapsed, length, track, cleared, pace };
}

/** Who's winning right now, in the tracker's words. */
export function raceSide(r: Race): { who: 'tail' | 'fade' | null; text: string } {
  switch (r.track.status) {
    case 'won': return { who: 'tail', text: 'Tail wins' };
    case 'lost': return { who: 'fade', text: 'Fade wins' };
    case 'push': return { who: null, text: 'Push' };
    case 'ahead': return { who: 'tail', text: 'Tail ahead' };
    case 'behind': return { who: 'fade', text: 'Fade ahead' };
    default: return { who: null, text: 'Not started' };
  }
}
