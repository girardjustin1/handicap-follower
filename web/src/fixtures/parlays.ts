/**
 * Parlay fixtures, for the parlay card's stories and the demo feed.
 *
 * REAL, read from Supabase (bet_ideas where bet_type = 'parlay', with bet_legs,
 * line_snapshots and moments) on Oct 10, 2026 — public sports data:
 *   handicapper, post / transcript text, legs, games and kickoffs, stated price,
 *   per-leg results, the latest price per book for each leg.
 * SAMPLE (for design):
 *   - tails, fades and comment counts
 *   - the live story's scores and clock (PARLAY_LIVE_NOW, `liveScores`)
 *   - links: every line has depth 'none', so nothing in the stories leaves Storybook
 */
import type { BetIdea, BookId, Episode, Game, Line, Moment } from '../domain/types';

const g = (sport: Game['sport'], away: string, awayAbbr: string, home: string, homeAbbr: string, startsAt: string): Game => ({ sport, away, awayAbbr, home, homeAbbr, startsAt });
const L = (book: BookId, line: number | null, price: number): Line => ({ book, line, price, link: { depth: 'none' } });

/** Saturday afternoon, Oct 10 (the stories' clock). */
export const PARLAY_NOW = Date.parse('2026-10-10T19:00:00Z');
/** SAMPLE: Sunday, 5:40 PM ET, both 4:25 games in the 3rd quarter. */
export const PARLAY_LIVE_NOW = Date.parse('2026-10-11T21:40:00Z');
/** SAMPLE live scores at PARLAY_LIVE_NOW, by "AWAY@HOME". */
export const liveScores: Record<string, { kind: 'live' | 'final'; label: string; score: string }> = {
  'DET@ARI': { kind: 'live', label: 'Q3 4:12', score: 'DET 17–13 ARI' },
  'SF@SEA': { kind: 'live', label: 'Q3 9:40', score: 'SF 10–14 SEA' },
};

// ---- Cody Brown · 3-leg RB prop parlay, +19600 (pending) ---------------------------

const DET_ARI = g('NFL', 'Detroit Lions', 'DET', 'Arizona Cardinals', 'ARI', '2026-10-11T20:25:00Z');
const SF_SEA = g('NFL', 'San Francisco 49ers', 'SF', 'Seattle Seahawks', 'SEA', '2026-10-11T20:25:00Z');
const BAL_ATL = g('NFL', 'Baltimore Ravens', 'BAL', 'Atlanta Falcons', 'ATL', '2026-10-12T00:20:00Z');

export const codyRbs: BetIdea = {
  id: 'af04fcbc-eb2c-4390-b12b-76e60e0975cc',
  handicapperId: 'codybrown',
  momentId: 'pm-cody-rbs',
  attribution: 'own',
  betType: 'parlay',
  legs: [
    { game: DET_ARI, selection: 'Jahmyr Gibbs to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half', statedLine: null, result: 'pending' },
    { game: SF_SEA, selection: 'Christian McCaffrey to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half', statedLine: null, result: 'pending' },
    { game: BAL_ATL, selection: 'Bijan Robinson to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half', statedLine: null, result: 'pending' },
  ],
  statedPrice: 19600,
  reasons: [{ text: 'These running backs have been producing all season' }],
  match: { status: 'ambiguous' },
  lines: [],
  legLines: [[], [], []],
  tails: 41,
  fades: 12,
  comments: 9,
  result: 'pending',
};

export const codyRbsMoment: Moment = {
  id: 'pm-cody-rbs',
  handicapperId: 'codybrown',
  source: { kind: 'x', url: 'https://x.com/CodyBrownBets/status/2108965640400683020' },
  postedAt: '2026-10-10T16:59:26Z',
  text: 'These RBs have been cooking this year!\n\n$1.9k in the bank if they do again on Sunday… 👀\n\nBet link: https://bit.ly/3RBLOT\n\n21+ only.',
  ideaIds: [codyRbs.id],
};

// ---- All In Sports · 6-leg spread / ML / total parlay, "a 23 to 1 parlay" -----------

const MIN_NO = g('NFL', 'Minnesota Vikings', 'MIN', 'New Orleans Saints', 'NO', '2026-10-11T17:00:00Z');
const NYG_WSH = g('NFL', 'New York Giants', 'NYG', 'Washington Commanders', 'WSH', '2026-10-11T17:00:00Z');
const CHI_GB = g('NFL', 'Chicago Bears', 'CHI', 'Green Bay Packers', 'GB', '2026-10-11T17:00:00Z');
const PHI_JAX = g('NFL', 'Philadelphia Eagles', 'PHI', 'Jacksonville Jaguars', 'JAX', '2026-10-11T13:30:00Z');
const TB_DAL = g('NFL', 'Tampa Bay Buccaneers', 'TB', 'Dallas Cowboys', 'DAL', '2026-10-09T00:15:00Z');
const LV_NE = g('NFL', 'Las Vegas Raiders', 'LV', 'New England Patriots', 'NE', '2026-10-11T17:00:00Z');

export const allInSix: BetIdea = {
  id: 'e65d47f1-7ca8-47a2-9a71-1f48a0a0d294',
  handicapperId: 'allin',
  momentId: 'pm-allin-six',
  attribution: 'own',
  betType: 'parlay',
  legs: [
    { game: MIN_NO, selection: 'Saints +3', statedLine: 3, result: 'pending' },
    { game: NYG_WSH, selection: 'Commanders ML', statedLine: null, result: 'pending' },
    { game: CHI_GB, selection: 'Packers +3', statedLine: 3, result: 'pending' },
    { game: PHI_JAX, selection: 'Eagles +8', statedLine: 8, result: 'pending' },
    // Graded: Bucs won 24–16 on Thursday night.
    { game: TB_DAL, selection: 'Buccaneers +10', statedLine: 10, result: 'won' },
    { game: LV_NE, selection: 'Under 51', statedLine: 51, result: 'pending' },
  ],
  statedPrice: 2300,
  reasons: [],
  match: { status: 'matched' },
  lines: [],
  // Latest snapshot per book per leg (line_snapshots), as of Oct 10.
  legLines: [
    [L('draftkings', 2.5, -110), L('fanduel', 1.5, -102), L('betmgm', 2.5, -110), L('caesars', 2.5, -110)],
    [L('draftkings', null, -170), L('fanduel', null, -186), L('betmgm', null, -185), L('caesars', null, -190)],
    [L('draftkings', 1.5, -105), L('fanduel', 1.5, -110), L('betmgm', 1.5, -110), L('caesars', 1.5, -109)],
    [L('draftkings', 7.5, -112), L('fanduel', 7.5, -110), L('betmgm', 7.5, -108), L('caesars', 7.5, -110)],
    [L('draftkings', 10, -115), L('fanduel', 9.5, -110), L('betmgm', 10, -125), L('caesars', 10, -117)],
    [L('draftkings', 45.5, -115), L('fanduel', 44.5, -104), L('betmgm', 45, -108), L('caesars', 45, -110)],
  ],
  tails: 88,
  fades: 140,
  comments: 23,
  result: 'pending',
};

export const allInEpisode: Episode = {
  id: 'pe-allin-wk5',
  handicapperId: 'allin',
  title: 'NFL Week 5: Sharp Plays & Public Traps! ⚠️ CAUTION CUZZYS | All In Sports',
  videoUrl: 'https://www.youtube.com/watch?v=zQMEJVDKhhk',
  startedAt: '2026-10-08T11:00:01Z',
  durationSec: null,
};

export const allInMoment: Moment = {
  id: 'pm-allin-six',
  handicapperId: 'allin',
  source: { kind: 'youtube', episodeId: allInEpisode.id, t: 3134 },
  postedAt: '2026-10-08T11:52:15Z',
  text: "ALL RIGHT, I'm giving you a 23 TO 1 PARLAY. AND I DON'T WANT TO HEAR A [ __ ] WORD. ARE YOU READY? HERE'S HOW IT'S GOING TO LOOK. SAINTS PLUS THREE, COMMANDERS MONEY LINE, Packers plus three. Eagles plus eight. TAMPA PLUS 10.",
  ideaIds: [allInSix.id],
};

// ---- Cody Brown · Eagles @ Bears MNF SGP, +431 (graded: 3 won, 1 lost) ------------

const PHI_CHI = g('NFL', 'Philadelphia Eagles', 'PHI', 'Chicago Bears', 'CHI', '2026-09-29T00:15:00Z');

export const codyMnf: BetIdea = {
  id: '6e88cdbc-4b9d-4780-b385-3725620bb9c1',
  handicapperId: 'codybrown',
  momentId: 'pm-cody-mnf',
  attribution: 'own',
  betType: 'parlay',
  legs: [
    { game: PHI_CHI, selection: 'DeVonta Smith 5+ Receptions', statedLine: 5, result: 'won' },
    { game: PHI_CHI, selection: 'Luther Burden III 3+ Receptions', statedLine: 3, result: 'won' },
    { game: PHI_CHI, selection: 'Jalen Hurts 20+ Rushing Yards', statedLine: 20, result: 'won' },
    { game: PHI_CHI, selection: "D'Andre Swift or DeVonta Smith Anytime TD", statedLine: null, result: 'lost' },
  ],
  statedPrice: 431,
  reasons: [
    { text: 'Smith inherited the WR1 role and had 10 catches on 13 targets last week' },
    { text: 'Burden has 3+ receptions in 15 of 19 starts and 8 catches on 12 targets this season' },
    { text: 'Bears interior pressure should force Hurts to run; he cleared 20+ rush yards in 8 of last 12 starts' },
    { text: 'Swift set for big volume with Keenum starting; Eagles allowed three rushing TDs in two games; Smith has TD upside' },
  ],
  match: { status: 'ambiguous' },
  lines: [],
  legLines: [[], [L('caesars', 2.5, -260)], [L('fanduel', 19.5, -192)], []],
  tails: 64,
  fades: 19,
  comments: 14,
  myVote: 'tail',
  result: 'lost',
};

export const codyMnfMoment: Moment = {
  id: 'pm-cody-mnf',
  handicapperId: 'codybrown',
  source: { kind: 'x', url: 'https://x.com/CodyBrownBets/status/2104602305341387057' },
  postedAt: '2026-09-28T16:01:05Z',
  text: '🏟️ +431 Eagles @ Bears MNF SGP\n\nLet’s cash our fourth parlay this week!\n\n🔗 Tail on FanDuel: https://bit.ly/MNFWk3\n\nMake sure to use the 30% boost. 🤝\n\n21+, gamble responsibly.',
  ideaIds: [codyMnf.id],
};

// ---- result states -----------------------------------------------------------------

const PIT_CLE = g('NFL', 'Pittsburgh Steelers', 'PIT', 'Cleveland Browns', 'CLE', '2026-10-02T00:15:00Z');

/** REAL: every leg hit. Cody Brown's Steelers @ Browns TNF SGP, +359, graded won. */
export const codyTnfWon: BetIdea = {
  id: '4065c62c-293f-4880-a5a4-02ce31513013',
  handicapperId: 'codybrown',
  momentId: 'pm-cody-tnf',
  attribution: 'own',
  betType: 'parlay',
  legs: [
    { game: PIT_CLE, selection: 'Deshaun Watson 20+ Rushing Yards', statedLine: 20, result: 'won' },
    { game: PIT_CLE, selection: 'Roman Wilson 2+ Receptions', statedLine: 2, result: 'won' },
    { game: PIT_CLE, selection: 'Jaylen Warren 100+ Rushing + Receiving Yards', statedLine: 100, result: 'won' },
  ],
  statedPrice: 359,
  reasons: [],
  match: { status: 'matched' },
  lines: [],
  legLines: [[L('caesars', 19.5, -325), L('fanduel', 19.5, -260)], [L('betmgm', 1.5, -165)], [L('draftkings', 99.5, -115)]],
  tails: 52,
  fades: 9,
  comments: 11,
  result: 'won',
};

export const codyTnfMoment: Moment = {
  id: 'pm-cody-tnf',
  handicapperId: 'codybrown',
  source: { kind: 'x', url: 'https://x.com/CodyBrownBets/status/2105696992059871701' },
  postedAt: '2026-10-01T16:30:59Z',
  text: '🏟️ +359 Steelers @ Browns SGP\n\nMake sure you opt in to Bet Protect + and use the 50% boost available on FanDuel.\n\n🔗 Tap to tail: https://tail.link/TNFCB101\n\n21+, gamble responsibly.',
  ideaIds: [codyTnfWon.id],
};

const TEN_BAL = g('NFL', 'Tennessee Titans', 'TEN', 'Baltimore Ravens', 'BAL', '2026-10-04T17:00:00Z');
const NE_BUF = g('NFL', 'New England Patriots', 'NE', 'Buffalo Bills', 'BUF', '2026-10-04T17:00:00Z');
const LAC_SEA = g('NFL', 'Los Angeles Chargers', 'LAC', 'Seattle Seahawks', 'SEA', '2026-10-04T20:25:00Z');
const KC_LV = g('NFL', 'Kansas City Chiefs', 'KC', 'Las Vegas Raiders', 'LV', '2026-10-04T20:25:00Z');
const DET_CAR = g('NFL', 'Detroit Lions', 'DET', 'Carolina Panthers', 'CAR', '2026-10-05T00:20:00Z');
const ATL_NO = g('NFL', 'Atlanta Falcons', 'ATL', 'New Orleans Saints', 'NO', '2026-10-06T00:15:00Z');
const twoTd = (game: Game, player: string) => ({ game, selection: `${player} To Score 2+ Touchdowns`, statedLine: 2, result: 'lost' as const });

/**
 * SAMPLE results on a real ticket: no legs hit. Cody Brown's six-leg "2+ TDs" parlay
 * (+746565) really went 2 of 6; here every leg lost.
 */
export const codyTdsNone: BetIdea = {
  id: 'daa214b8-b148-4476-8107-493a67edce3f',
  handicapperId: 'codybrown',
  momentId: 'pm-cody-tds',
  attribution: 'own',
  betType: 'parlay',
  legs: [
    twoTd(TEN_BAL, 'Derrick Henry'),
    twoTd(NE_BUF, 'Josh Allen'),
    twoTd(LAC_SEA, 'Jaxon Smith-Njigba'),
    twoTd(KC_LV, 'Kenneth Walker III'),
    twoTd(DET_CAR, 'Jahmyr Gibbs'),
    twoTd(ATL_NO, 'Bijan Robinson'),
  ],
  statedPrice: 746565,
  reasons: [],
  match: { status: 'matched' },
  lines: [],
  legLines: [[], [], [], [], [], []],
  tails: 230,
  fades: 61,
  comments: 47,
  result: 'lost',
};

export const codyTdsMoment: Moment = {
  id: 'pm-cody-tds',
  handicapperId: 'codybrown',
  source: { kind: 'x', url: 'https://x.com/CodyBrownBets/status/2105296753163485201' },
  postedAt: '2026-09-30T14:00:35Z',
  text: 'It couldn’t happen again… Could it?\n\n🔗 Place on FanDuel: https://bit.ly/2TDREPEAT\n\n$37k in the bank if it does. 👀\n\n21+ only.',
  ideaIds: [codyTdsNone.id],
};

export const parlayIdeas: BetIdea[] = [codyRbs, allInSix, codyMnf, codyTnfWon, codyTdsNone];
export const parlayMoments: Moment[] = [codyRbsMoment, allInMoment, codyMnfMoment, codyTnfMoment, codyTdsMoment];
