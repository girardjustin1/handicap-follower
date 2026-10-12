/**
 * The Feed's Live tab: every open bet with a game being played right now. A single bet is one
 * row; a parlay is one row showing its leg in play, with every leg in its sheet. Each leg carries
 * the bet tracker (domain/race.ts) when it's football, else trackLeg's plain state from the score.
 * Pure: the caller says what each game looks like right now (`gameOf`).
 */
import type { BetIdea, Game, Handicapper } from './types';
import { trackLeg, type GameState, type TrackStatus } from './game';
import { raceOf, type Race } from './race';
import { fmtKickoff } from './format';
import { pickerOf } from './derive';

export interface LiveGameInfo {
  key: string;
  away: string;
  home: string;
  score: [number, number];
  /** "Q3 7:05", "Halftime", "Inn 6", or the kickoff for a game not started. */
  clock: string;
  sport: string;
}

/** A game as it stands now: what the row prints, and the plays for the tracker. */
export interface LiveGameView {
  info: LiveGameInfo;
  state: GameState;
  /** When a final game ended (epoch ms), for keeping its bets up a little while. */
  endedAt?: number;
}

/** A bet stays on the Live tab this long after its last game ends, showing how it finished. */
export const RECENT_FINAL_MS = 30 * 60 * 1000;

export type BetOutcome = 'won' | 'lost' | 'push';

/** One thing being tracked: a single bet, or one leg of a parlay. */
export interface LiveLeg {
  selection: string;
  game: LiveGameInfo;
  /** Football: the tracker. */
  race: Race | null;
  /** Without a tracker: the plain state ("Yankees lead by 2", "Not started"). */
  label?: string;
  status?: TrackStatus;
}

export interface LiveBet {
  idea: BetIdea;
  author: Handicapper;
  /** One for a single bet; every leg for a parlay. */
  legs: LiveLeg[];
  /** Every game is over: how the bet finished (the grade once it's in, else the final score's verdict). */
  outcome: BetOutcome | null;
}

const notStarted = (g: Game): LiveGameInfo => ({ key: `${g.awayAbbr}@${g.homeAbbr}:${g.startsAt}`, away: g.awayAbbr, home: g.homeAbbr, score: [0, 0], clock: fmtKickoff(g.startsAt), sport: g.sport });

/** How a finished bet came out: the grade when it has one, else what its legs say. A parlay needs every leg. */
function outcomeOf(idea: BetIdea, legs: LiveLeg[]): BetOutcome | null {
  if (idea.result === 'won' || idea.result === 'lost' || idea.result === 'push') return idea.result;
  const ss = legs.map((l) => l.race?.track.status ?? l.status ?? 'pending');
  if (ss.includes('lost')) return 'lost';
  if (ss.every((x) => x === 'won' || x === 'push')) return ss.every((x) => x === 'push') ? 'push' : 'won';
  return null;
}

/**
 * Bets with at least one leg on a game in progress, plus bets whose games all ended in the last
 * RECENT_FINAL_MS (so you see how they finished). In play first, earliest kickoff first; then the
 * just-finished, most recent first.
 */
export function liveBetsOf(ideas: BetIdea[], gameOf: (g: Game) => LiveGameView | null, capperOf: (id: string) => Handicapper | undefined, now = Date.now()): LiveBet[] {
  const out: (LiveBet & { live: boolean; ended: number })[] = [];
  for (const idea of ideas) {
    if (!idea.legs.length) continue;
    const views = idea.legs.map((l) => gameOf(l.game));
    const live = views.some((v) => v?.state.phase === 'live');
    const ended = views.every((v) => v?.state.phase === 'final') ? Math.max(...views.map((v) => v?.endedAt ?? 0)) : 0;
    const recent = !live && ended > 0 && now - ended <= RECENT_FINAL_MS;
    if (!live && !recent) continue;
    if (live && idea.result !== 'pending') continue;
    // Who made the call: a guest's pick shows the guest (whose follow put it here), else the show's handicapper.
    const author = capperOf(pickerOf(idea)) ?? capperOf(idea.handicapperId);
    if (!author) continue;
    const single = idea.legs.length === 1;
    const bookLines = single ? idea.lines.map((l) => l.line).filter((n): n is number => n !== null) : [];
    const legs: LiveLeg[] = idea.legs.map((leg, k) => {
      const v = views[k];
      if (!v || v.state.phase === 'pre') return { selection: leg.selection, game: v?.info ?? notStarted(leg.game), race: null, label: 'Not started', status: 'pending' };
      const betType = single ? idea.betType : 'parlay';
      const race = raceOf(leg, betType, v.state, bookLines);
      if (race) return { selection: leg.selection, game: v.info, race };
      const track = trackLeg(leg, betType, v.state, bookLines);
      return { selection: leg.selection, game: v.info, race: null, label: track?.label ?? (v.state.phase === 'final' ? 'Final' : 'In play'), status: track?.status ?? 'pending' };
    });
    out.push({ idea, author, legs, outcome: live ? null : outcomeOf(idea, legs), live, ended });
  }
  const first = (b: LiveBet) => Math.min(...b.idea.legs.map((l) => Date.parse(l.game.startsAt)));
  return out
    .sort((a, b) => Number(b.live) - Number(a.live) || (a.live ? first(a) - first(b) : b.ended - a.ended))
    .map(({ live: _l, ended: _e, ...b }) => b);
}
