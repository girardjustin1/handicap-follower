/**
 * Is a capper on a streak? Their own graded picks (the same ones as their record: leans and
 * guest picks left out), in the order the games were decided (latest leg's kickoff).
 *
 *   run     the current streak: consecutive wins (or losses) from the latest graded pick back.
 *           A push neither extends nor breaks it.
 *   last    the latest LAST_N results, newest first (pushes included, so the form strip is honest).
 *   lastN   won-lost-push over those.
 *   hot     run of HOT_RUN+ wins, or HOT_LAST_N+ wins in the last LAST_N.
 *
 * Why these numbers: at standard -110 a bettor needs 52.4% to break even, so "beats a coin flip"
 * isn't enough. By pure chance, 3 straight wins happens 12.5% of the time and 7+ of 10 about 17%.
 * They mark a good run, not proof of skill; 8+ of 10 (about 5.5% by chance) is the rarer "elite" bar.
 */
import type { BetIdea } from './types';
import { ownPicks } from './derive';

export const LAST_N = 10;
export const HOT_RUN = 3;
export const HOT_LAST_N = 7;
export const ELITE_LAST_N = 8;

export type Outcome = 'won' | 'lost' | 'push';

export interface Streak {
  run: { kind: 'won' | 'lost'; length: number } | null;
  last: Outcome[];
  lastN: { won: number; lost: number; push: number };
  hot: boolean;
  /** 8+ of the last 10: about a 1-in-18 run for a coin flipper. */
  elite: boolean;
}

const decidedAt = (i: BetIdea) => Math.max(...i.legs.map((l) => Date.parse(l.game.startsAt)));

export function streakOf(ideas: BetIdea[], handicapperId: string): Streak {
  const graded = ownPicks(ideas, handicapperId)
    .filter((i): i is BetIdea & { result: Outcome } => i.result === 'won' || i.result === 'lost' || i.result === 'push')
    .sort((a, b) => decidedAt(b) - decidedAt(a) || (a.id < b.id ? 1 : -1));
  const results = graded.map((i) => i.result);

  let run: Streak['run'] = null;
  for (const r of results) {
    if (r === 'push') continue;
    if (!run) run = { kind: r, length: 1 };
    else if (r === run.kind) run.length++;
    else break;
  }
  const last = results.slice(0, LAST_N);
  const lastN = { won: last.filter((r) => r === 'won').length, lost: last.filter((r) => r === 'lost').length, push: last.filter((r) => r === 'push').length };
  const hot = (run?.kind === 'won' && run.length >= HOT_RUN) || lastN.won >= HOT_LAST_N;
  return { run, last, lastN, hot, elite: lastN.won >= ELITE_LAST_N };
}

/** "W5" / "L2", or null with nothing graded. */
export const runLabel = (s: Pick<Streak, 'run'>) => (s.run ? `${s.run.kind === 'won' ? 'W' : 'L'}${s.run.length}` : null);
