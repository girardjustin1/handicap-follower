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

/**
 * SAMPLE open bets on top of listIdeas: pending picks whose games start after LIST_NOW (Tue
 * Oct 20, noon ET) for some cappers, and one already underway (started an hour ago), which
 * doesn't count as open.
 */
const HOUR = 3_600_000;
const pendingAt = (h: string, k: number, startsIn: number, sport: Sport): BetIdea => {
  const base = ideas[0];
  return { ...base, id: `open-${h}-${k}`, handicapperId: h, guestId: undefined, attribution: 'own', result: 'pending', legs: [{ ...base.legs[0], game: { ...base.legs[0].game, sport, startsAt: new Date(LIST_NOW + startsIn * HOUR).toISOString() } }] };
};
const OPEN: [string, number[], Sport][] = [
  ['hedginghenry', [3.5, 6], 'NCAAF'], // on a streak: two tonight
  ['zl0ckz21', [7.5], 'NBA'], // on a streak: tonight 7:30
  ['propitlikeit', [28, 31], 'NBA'], // on a streak: Wednesday
  ['codybrown', [121], 'NFL'], // no streak: Sunday's game
  ['cowherd', [3, 6, 125], 'NFL'], // no streak
  ['holdthephone', [-1], 'NFL'], // on a streak, but its game is underway: not open
];
export const openIdeas: BetIdea[] = [
  ...listIdeas,
  ...OPEN.flatMap(([h, starts, sport]) => starts.map((t, k) => pendingAt(h, k, t, sport))),
];

/**
 * SAMPLE cold streaks (the Coldest sort and 🧊 Cold streak chip): every fourth capper, offset by
 * two from the hot ones, ends on 3–5 straight losses instead. Same records otherwise.
 */
export const coldListIdeas: BetIdea[] = (() => {
  const cold = new Map(handicappers.filter((_, hi) => hi % 4 === 2).map((h) => [h.id, 3 + ([...h.id].length % 3)]));
  const mine = new Map<string, BetIdea[]>();
  for (const i of listIdeas) mine.set(i.handicapperId, [...(mine.get(i.handicapperId) ?? []), i]);
  return listIdeas.map((i) => {
    const run = cold.get(i.handicapperId);
    const list = mine.get(i.handicapperId)!;
    return run && list.length > run && list.indexOf(i) >= list.length - run ? { ...i, result: 'lost' as const } : i;
  });
})();

/** SAMPLE open bets of every kind, for the Bet type chip: [capper, hours from now, sport, bet type]. */
const TYPED: [string, number, Sport, BetIdea['betType']][] = [
  ['hedginghenry', 3.5, 'NCAAF', 'spread'],
  ['hedginghenry', 6, 'NCAAF', 'parlay'],
  ['zl0ckz21', 7.5, 'NBA', 'player_prop'],
  ['propitlikeit', 28, 'NBA', 'player_prop'],
  ['propitlikeit', 31, 'NBA', 'parlay'],
  ['codybrown', 121, 'NFL', 'parlay'],
  ['cowherd', 3, 'NFL', 'spread'],
  ['cowherd', 6, 'NFL', 'total'],
  ['cowherd', 125, 'NFL', 'teaser'],
  ['kostos', 26, 'NFL', 'anytime_td'],
];
export const typedOpenIdeas: BetIdea[] = [
  ...coldListIdeas,
  ...TYPED.map(([h, t, sport, betType], k) => ({ ...pendingAt(h, 100 + k, t, sport), betType })),
];
