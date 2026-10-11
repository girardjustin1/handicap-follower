/**
 * Cody Brown's "Jalen Hurts 150+ Passing Yards" (NFL Mismatch Algorithm, Week 5) and the real
 * PHI @ JAX game it was on (London, Sun Oct 11, 2026). Votes are sample data.
 */
import type { BetIdea, Game, Moment } from '../domain/types';
import type { GameFeed } from '../domain/game';
import { feedFromRows, type GamePlayRow, type GameRow } from '../live/games';
import phiJax from './games/phi-jax-2026-10-11.rows.json';

export const PHI_JAX: Game = { sport: 'NFL', away: 'Philadelphia Eagles', awayAbbr: 'PHI', home: 'Jacksonville Jaguars', homeAbbr: 'JAX', startsAt: '2026-10-11T13:30:00Z' };

/**
 * The game as the app reads it: the engine's `games` row and its 200 `game_plays`, saved from Supabase
 * after the final whistle (PHI 17–19 JAX, event f864e0397b2de889a051cfb8fe2ceaa3), through feedFromRows.
 */
export const phiJaxFeed: GameFeed = feedFromRows(phiJax.row as GameRow, phiJax.plays as GamePlayRow[], PHI_JAX);

export const hurts150: BetIdea = {
  id: '77581600-1809-4d87-94bd-ab135fd4375a',
  handicapperId: 'codybrown',
  momentId: 'pm-cody-mismatch-w5',
  attribution: 'own',
  betType: 'player_prop',
  legs: [{ game: PHI_JAX, selection: 'Jalen Hurts 150+ Passing Yards', statedLine: 150, result: 'pending' }],
  statedPrice: null,
  reasons: [{ text: 'Model rates it 84.6%' }],
  match: { status: 'matched' },
  lines: [],
  tails: 23,
  fades: 9,
  comments: 4,
  result: 'pending',
};

export const hurts150Moment: Moment = {
  id: 'pm-cody-mismatch-w5',
  handicapperId: 'codybrown',
  source: { kind: 'x', url: 'https://x.com/CodyBrownBets' },
  postedAt: '2026-10-10T15:27:49Z',
  text: '📊 NFL Mismatch Algorithm (Week 5) My model takes six unique factors into consideration then spits out a rating. ✅ We went 15/17 (3 voided) in Week 4! Good luck and don’t forget to send in any winners!',
  ideaIds: [hurts150.id],
};
