/**
 * SAMPLE streaks for the hot-streak designs (invented; the fixtures' real calls are mostly
 * ungraded). Results are listed oldest first, a day apart, ending Oct 18.
 *   Nick Kostos  W5 · 8-2 last 10 (elite)        Femi    7-3 last 10, lost the latest (hot by L10)
 *   All In       L4 · 3-7 (cold)                 Cody    W4 · 6-4 (hot by the run)
 *   Ken          nothing graded                  Cowherd W1 · 5-4-1 (neither)
 */
import type { BetIdea } from '../domain/types';
import { ideas } from './index';

const W = 'won', L = 'lost', P = 'push';
const SPEC: Record<string, BetIdea['result'][]> = {
  kostos: [L, W, L, W, W, L, W, W, W, W, W],
  abebefe: [W, W, W, L, W, W, L, W, W, L],
  allin: [W, L, W, L, L, W, L, L, L, L],
  codybrown: [L, W, L, W, L, L, W, W, W, W],
  cowherd: [W, L, P, W, L, W, L, W, L, W],
};

export const streakIdeas: BetIdea[] = Object.entries(SPEC).flatMap(([id, results]) =>
  results.map((result, k) => {
    const base = ideas[0];
    const startsAt = new Date(Date.UTC(2026, 9, 18 - (results.length - 1 - k), 17)).toISOString();
    return { ...base, id: `streak-${id}-${k}`, handicapperId: id, guestId: undefined, attribution: 'own' as const, result, legs: [{ ...base.legs[0], game: { ...base.legs[0].game, startsAt } }] };
  }),
);
