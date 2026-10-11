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
}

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
}

const notStarted = (g: Game): LiveGameInfo => ({ key: `${g.awayAbbr}@${g.homeAbbr}:${g.startsAt}`, away: g.awayAbbr, home: g.homeAbbr, score: [0, 0], clock: fmtKickoff(g.startsAt), sport: g.sport });

/** Open bets with at least one leg on a game in progress, earliest kickoff first (furthest along). */
export function liveBetsOf(ideas: BetIdea[], gameOf: (g: Game) => LiveGameView | null, capperOf: (id: string) => Handicapper | undefined): LiveBet[] {
  const out: LiveBet[] = [];
  for (const idea of ideas) {
    if (idea.result !== 'pending' || !idea.legs.length) continue;
    const views = idea.legs.map((l) => gameOf(l.game));
    if (!views.some((v) => v?.state.phase === 'live')) continue;
    const author = capperOf(idea.handicapperId);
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
    out.push({ idea, author, legs });
  }
  const first = (b: LiveBet) => Math.min(...b.idea.legs.map((l) => Date.parse(l.game.startsAt)));
  return out.sort((a, b) => first(a) - first(b));
}
