/**
 * A "live right now" slate for the Feed's Live tab in Storybook and tests: two REAL games —
 * TB @ DAL replayed late in the 3rd, PHI @ JAX final ten minutes ago — with their real bets,
 * plus SAMPLE bets marked as such (a same-game parlay on real PHI @ JAX legs, a 3-game parlay with
 * a leg still to kick off, Eagles +8, Buccaneers +10, and a Yankees ML with no play-by-play).
 * Built through the same liveBetsOf the app uses.
 */
import type { BetIdea, Game, Leg } from '../domain/types';
import { stateAt, type GameFeed, type GameState } from '../domain/game';
import { gameKey } from '../domain/derive';
import { liveBetsOf, type LiveBet, type LiveGameView } from '../domain/liveBets';
import { gameFeeds, handicappers, ideaById } from './index';
import { hurts150, phiJaxFeed } from './propTrack';

/** The game as it stood just before the first play of quarter `q` (+ `extra` plays). */
const upTo = (feed: GameFeed, q: number, extra = 0): GameFeed => {
  const n = feed.plays.findIndex((p) => p.q === q) + extra;
  return { ...feed, plays: feed.plays.slice(0, n), status: 'STATUS_IN_PROGRESS', live: undefined };
};
const clockOf = (g: GameState) => (g.quarter === 2 && (g.clock === '0:00' || g.plays.at(-1)?.type === 'end_of_period') ? 'Halftime' : `Q${g.quarter} ${g.clock}`);
const view = (game: Game, g: GameState, clock = clockOf(g)): LiveGameView => ({ info: { key: gameKey(game), away: game.awayAbbr, home: game.homeAbbr, score: [g.score.away, g.score.home], clock, sport: game.sport }, state: g });

const PHI_JAX = hurts150.legs[0].game;
const TB_DAL = ideaById('i-ferguson').legs[0].game;
const NYY_TB: Game = { sport: 'MLB', away: 'New York Yankees', awayAbbr: 'NYY', home: 'Tampa Bay Rays', homeAbbr: 'TB', startsAt: '2026-10-11T17:00:00Z' };
const KC_BUF: Game = { sport: 'NFL', away: 'Kansas City Chiefs', awayAbbr: 'KC', home: 'Buffalo Bills', homeAbbr: 'BUF', startsAt: '2026-10-12T00:20:00Z' };

/** PHI @ JAX went final at 1:16 PM ET; the slate is "now" ten minutes later. */
const PHI_JAX_ENDED = Date.parse('2026-10-11T17:16:00Z');
export const LIVE_SAMPLE_NOW = PHI_JAX_ENDED + 10 * 60 * 1000;

const VIEWS = new Map<string, LiveGameView>([
  [gameKey(PHI_JAX), { ...view(PHI_JAX, stateAt({ ...phiJaxFeed, status: 'STATUS_FINAL', live: undefined }), 'Final'), endedAt: PHI_JAX_ENDED }],
  [gameKey(TB_DAL), view(TB_DAL, stateAt(upTo(gameFeeds['tb-dal-2026-10-08'], 4, -1)))],
  [gameKey(NYY_TB), view(NYY_TB, { phase: 'live', plays: [], last: null, score: { away: 4, home: 2 }, quarter: 6, clock: '', byPeriod: { away: [], home: [] } }, 'Top 6th')],
]);
export const liveGameOf = (g: Game) => VIEWS.get(gameKey(g)) ?? null;

const sample = (id: string, handicapperId: string, betType: BetIdea['betType'], legs: Leg[], statedPrice: number | null = null): BetIdea => ({
  ...ideaById('i-ferguson'), id, handicapperId, betType, legs, statedPrice, result: 'pending', match: { status: 'matched' }, lines: [],
});

export const liveSampleIdeas: BetIdea[] = [
  hurts150,
  sample('sample-sgp', 'codybrown', 'parlay', [
    { game: PHI_JAX, selection: 'Bhayshul Tuten Over 49.5 Rushing Yards', statedLine: 49.5 },
    { game: PHI_JAX, selection: 'Jalen Hurts Over 24.5 Rushing Yards', statedLine: 24.5 },
    { game: PHI_JAX, selection: 'Parker Washington Over 3.5 Receptions', statedLine: 3.5 },
  ], 224),
  ideaById('i-ferguson'),
  sample('sample-cross', 'allin', 'parlay', [
    { game: TB_DAL, selection: 'Buccaneers +10', statedLine: 10 },
    { game: PHI_JAX, selection: 'Eagles +8', statedLine: 8 },
    { game: KC_BUF, selection: 'Chiefs ML', statedLine: null },
  ], 596),
  ideaById('i-dallas-lean'),
  sample('sample-bucs', 'kanell', 'spread', [{ game: TB_DAL, selection: 'Buccaneers +10', statedLine: 10 }]),
  ideaById('i-tucker'),
  sample('sample-nyy', 'kostos', 'moneyline', [{ game: NYY_TB, selection: 'Yankees ML', statedLine: null }]),
  // No line said on air and the books split (+10 / +9.5): drawn at the most common, both shown.
  { ...sample('sample-noline', 'cowherd', 'spread', [{ game: TB_DAL, selection: 'Buccaneers', statedLine: null }]),
    lines: [{ book: 'draftkings', line: 10, price: -110, link: { depth: 'none' } }, { book: 'fanduel', line: 9.5, price: -108, link: { depth: 'none' } }, { book: 'betmgm', line: 10, price: -110, link: { depth: 'none' } }] },
  // Six legs: more than the sheet shows at once, so its middle scrolls.
  sample('sample-six', 'allin', 'parlay', [
    { game: TB_DAL, selection: 'Buccaneers +10', statedLine: 10 },
    { game: TB_DAL, selection: 'Jake Ferguson Over 27.5 Rec Yds', statedLine: 27.5 },
    { game: PHI_JAX, selection: 'Eagles +8', statedLine: 8 },
    { game: PHI_JAX, selection: 'Jalen Hurts 150+ Passing Yards', statedLine: 150 },
    { game: PHI_JAX, selection: 'Bhayshul Tuten 50+ Rushing Yards', statedLine: 50 },
    { game: KC_BUF, selection: 'Chiefs ML', statedLine: null },
  ], 2340),
];

export const liveSampleBets: LiveBet[] = liveBetsOf(liveSampleIdeas, liveGameOf, (id) => handicappers.find((h) => h.id === id), LIVE_SAMPLE_NOW);
