import type { BetIdea, BetType, Sport } from '../domain/types';
import { ideas } from './index';

/**
 * A sample graded record for Storybook and tests (the fixtures' picks are still pending).
 * Invented counts, shaped like a real season: winning spreads, break-even props, losing
 * parlays. Each line is [league, bet type, won, lost, push], expanded into BetIdeas so the
 * stories run the same recordBreakdown() the app does.
 */
const SPEC: [Sport, BetType, number, number, number][] = [
  ['NFL', 'spread', 10, 6, 0],
  ['NFL', 'player_prop', 15, 15, 1],
  ['NFL', 'total', 4, 3, 0],
  ['NFL', 'parlay', 2, 7, 0],
  ['NCAAF', 'spread', 4, 2, 0],
  ['NCAAF', 'player_prop', 4, 2, 0],
  ['NCAAF', 'total', 1, 2, 0],
  ['MLB', 'moneyline', 5, 7, 0],
  ['MLB', 'total', 1, 1, 0],
];

export function sampleRecord(handicapperId: string, pending = 4): BetIdea[] {
  const base = ideas[0];
  const out: BetIdea[] = [];
  const add = (sport: Sport, betType: BetType, result: BetIdea['result']) =>
    out.push({
      ...base,
      id: `sample-${out.length}`,
      handicapperId,
      guestId: undefined,
      attribution: 'own',
      betType,
      result,
      legs: [{ ...base.legs[0], game: { ...base.legs[0].game, sport } }],
    });
  for (const [sport, type, w, l, p] of SPEC) {
    for (let n = 0; n < w; n++) add(sport, type, 'won');
    for (let n = 0; n < l; n++) add(sport, type, 'lost');
    for (let n = 0; n < p; n++) add(sport, type, 'push');
  }
  for (let n = 0; n < pending; n++) add('NFL', 'spread', 'pending');
  return out;
}
