/**
 * SAMPLE records for the Cappers sort & filter designs (invented, deterministic): every fixture
 * capper gets 0–40 graded picks across a couple of sports, ending Oct 19, with a few on win
 * streaks and a few with too few bets to rank. Not real results.
 */
import type { BetIdea, Sport } from '../domain/types';
import { handicappers, ideas } from './index';

export const LIST_NOW = Date.parse('2026-10-20T16:00:00Z');

/** A small seeded generator so the stories never change between runs. */
const rng = (seed: string) => {
  let x = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
};
const MIXES: Sport[][] = [['NBA'], ['NFL'], ['NBA', 'WNBA'], ['NFL', 'NCAAF'], ['NBA', 'NFL'], ['MLB', 'NBA'], ['NFL', 'NHL']];

export const listIdeas: BetIdea[] = handicappers.flatMap((h, hi) => {
  const r = rng(h.id);
  const n = hi % 6 === 5 ? Math.floor(r() * 6) : 8 + Math.floor(r() * 33);
  const rate = 0.38 + r() * 0.3;
  const sports = MIXES[Math.floor(r() * MIXES.length)];
  const hotRun = hi % 4 === 0 ? 3 + Math.floor(r() * 4) : 0;
  const base = ideas[0];
  return Array.from({ length: n }, (_, k) => {
    const daysAgo = Math.floor(((n - 1 - k) * 24) / Math.max(n, 1));
    const startsAt = new Date(LIST_NOW - (daysAgo + 1) * 86_400_000).toISOString();
    const result: BetIdea['result'] = k >= n - hotRun ? 'won' : r() < 0.04 ? 'push' : r() < rate ? 'won' : 'lost';
    const sport = sports[k % sports.length];
    return { ...base, id: `list-${h.id}-${k}`, handicapperId: h.id, guestId: undefined, attribution: 'own' as const, result, legs: [{ ...base.legs[0], game: { ...base.legs[0].game, sport, startsAt } }] };
  });
});
