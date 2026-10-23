/**
 * Is a capper on a streak? Their own graded picks (the same ones as their record: leans and
 * guest picks left out), in the order the games were decided (latest leg's kickoff).
 *
 *   run     the current streak: consecutive wins (or losses) from the latest graded pick back.
 *           A push neither extends nor breaks it.
 *   last    the latest LAST_N results, newest first (pushes included, so the form strip is honest).
 *   lastN   won-lost-push over those.
 *   hot     on a streak: HOT_RUN+ wins in a row (the 🔥). A good last 10 without a current run
 *           isn't a streak.
 *   cold    on a losing streak: COLD_RUN+ losses in a row (the 🧊), the mirror of hot.
 *
 * Why these numbers: at standard -110 a bettor needs 52.4% to break even, so "beats a coin flip"
 * isn't enough. By pure chance 3 straight wins happens 12.5% of the time: a good run, not proof
 * of skill. 8+ of 10 (about 5.5% by chance) is the rarer "elite" bar.
 */
import type { PickLike } from './types';
import { ownPicks } from './derive';

export const LAST_N = 10;
export const HOT_RUN = 3;
export const COLD_RUN = 3;
export const ELITE_LAST_N = 8;

export type Outcome = 'won' | 'lost' | 'push';

export interface Streak {
  run: { kind: 'won' | 'lost'; length: number } | null;
  last: Outcome[];
  lastN: { won: number; lost: number; push: number };
  hot: boolean;
  /** COLD_RUN+ losses in a row. */
  cold: boolean;
  /** 8+ of the last 10: about a 1-in-18 run for a coin flipper. */
  elite: boolean;
}

const decidedAt = (i: PickLike) => Math.max(...i.legs.map((l) => Date.parse(l.game.startsAt)));

export function streakOf(ideas: PickLike[], handicapperId: string): Streak {
  const graded = ownPicks(ideas, handicapperId)
    .filter((i): i is PickLike & { result: Outcome } => i.result === 'won' || i.result === 'lost' || i.result === 'push')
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
  const hot = run?.kind === 'won' && run.length >= HOT_RUN;
  const cold = run?.kind === 'lost' && run.length >= COLD_RUN;
  return { run, last, lastN, hot, cold, elite: lastN.won >= ELITE_LAST_N };
}

/** "W5" / "L2", or null with nothing graded. */
export const runLabel = (s: Pick<Streak, 'run'>) => (s.run ? `${s.run.kind === 'won' ? 'W' : 'L'}${s.run.length}` : null);
