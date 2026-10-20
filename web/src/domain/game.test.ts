/**
 * The live tracker on real database rows: full team names ("Dallas Cowboys"),
 * parlay legs, "Receiving Yards" props, "Buccaneers/Cowboys Over" totals and
 * spreads with no stated line. Selections below are copied from bet_legs.
 * Game: TB 24 @ DAL 16, Oct 8 2026 (fixtures/games/tb-dal-2026-10-08.json).
 * engine/src/grade.test.ts checks the same rules against the grader.
 */
import { describe, expect, it } from 'vitest';
import feedJson from '../fixtures/games/tb-dal-2026-10-08.json';
import { legKind, legSide, stateAt, trackIdea, trackLeg, type GameFeed } from './game';
import type { BetIdea, BetType, Game, Leg } from './types';

const feed = feedJson as unknown as GameFeed;
const final = stateAt(feed);
const DB_GAME: Game = { sport: 'NFL', away: 'Tampa Bay Buccaneers', home: 'Dallas Cowboys', awayAbbr: 'TB', homeAbbr: 'DAL', startsAt: feed.starts_at };
const FIXTURE_GAME: Game = { ...DB_GAME, away: 'Buccaneers', home: 'Cowboys' };
const leg = (selection: string, statedLine: number | null, game: Game = DB_GAME): Leg => ({ game, selection, statedLine });
const g = (sport: Game['sport'], away: string, awayAbbr: string, home: string, homeAbbr: string): Game => ({ sport, away, awayAbbr, home, homeAbbr, startsAt: feed.starts_at });

describe('legSide with full team names', () => {
  const cases: [Game, string, 'away' | 'home' | null][] = [
    [DB_GAME, 'Cowboys -8.5', 'home'],
    [DB_GAME, 'Buccaneers +10', 'away'],
    [FIXTURE_GAME, 'Cowboys -8.5', 'home'],
    [g('NCAAF', 'Florida Gators', 'UF', 'Missouri Tigers', 'MIZZ'), 'Missouri', 'home'],
    [g('NCAAF', 'Ohio State Buckeyes', 'OSU', 'Iowa Hawkeyes', 'IOWA'), 'Ohio State -14', 'away'],
    [g('NCAAF', 'Alabama Crimson Tide', 'BAMA', 'Mississippi State Bulldogs', 'MSST'), 'Mississippi State +6', 'home'],
    [g('NCAAF', 'Notre Dame Fighting Irish', 'ND', 'North Carolina Tar Heels', 'UNC'), 'North Carolina +22', 'home'],
    [g('NCAAF', 'Washington Huskies', 'WASH', 'USC Trojans', 'USC'), 'USC -8.5', 'home'],
    [g('NFL', 'Tennessee Titans', 'TEN', 'Baltimore Ravens', 'BAL'), 'Ravens (spread)', 'home'],
    [g('NFL', 'Kansas City Chiefs', 'KC', 'Las Vegas Raiders', 'LV'), 'Chiefs spread', 'away'],
    [g('NFL', 'Denver Broncos', 'DEN', 'San Francisco 49ers', 'SF'), 'Broncos +3', 'away'],
    [g('MLB', 'Boston Red Sox', 'BOS', 'New York Yankees', 'NYY'), 'Red Sox ML', 'away'],
    [g('MLB', 'Cleveland Guardians', 'CLE', 'Chicago White Sox', 'CWS'), 'White Sox ML', 'home'],
    [g('NHL', 'Vancouver Canucks', 'VAN', 'Edmonton Oilers', 'EDM'), 'Canucks ML', 'away'],
    // Both teams named, or a name both share: unknown, not a guess.
    [g('MLB', 'Philadelphia Phillies', 'PHI', 'Atlanta Braves', 'ATL'), 'Phillies to win series vs Braves', null],
    [g('NFL', 'Los Angeles Rams', 'LAR', 'Los Angeles Chargers', 'LAC'), 'Los Angeles -3', null],
    [g('NFL', 'Los Angeles Rams', 'LAR', 'Los Angeles Chargers', 'LAC'), 'LAR ML', 'away'],
    [DB_GAME, 'Over 47.5', null],
  ];
  it.each(cases)('%# %s', (game, selection, side) => {
    expect(legSide(leg(selection, null, game))).toBe(side);
  });
});

describe('legKind', () => {
  const cases: [BetType, string, ReturnType<typeof legKind>][] = [
    ['parlay', 'Commanders ML', 'moneyline'],
    ['parlay', 'Eagles +8', 'spread'],
    ['parlay', 'Under 51', 'total'],
    ['teaser', 'Cowboys -2.5', 'spread'],
    ['player_prop', 'Jake Ferguson Over 27.5 Receiving Yards', 'rec yds'],
    ['player_prop', 'Josh Allen Over 31.5 Rushing Yards', 'rush yds'],
    ['player_prop', 'Jake Ferguson Over 27.5 Rec Yds', 'rec yds'],
    ['player_prop', 'Dak Prescott Over 1.5 Passing TDs', 'unsupported'],
    ['player_prop', 'Ashton Jeanty Over 3.5 Receptions', 'unsupported'],
    ['anytime_td', 'Makai Lemon Anytime Touchdown', 'anytime_td'],
  ];
  it.each(cases)('%s %s → %s', (bt, sel, kind) => expect(legKind(bt, sel)).toBe(kind));
});

describe('trackLeg on DB rows, TB 24 @ DAL 16 final', () => {
  const cases: [string, number | null, BetType, number[], string | null][] = [
    ['Cowboys -8.5', -8.5, 'spread', [], 'lost'],
    ['Buccaneers +10', 10, 'parlay', [], 'won'],
    ['Cowboys ML', null, 'parlay', [], 'lost'],
    ['Buccaneers ML', null, 'moneyline', [], 'won'],
    ['Cowboys -2.5', -2.5, 'teaser', [], 'lost'],
    ['Cowboys +8', 8, 'spread', [], 'push'],
    ['Jake Ferguson Over 27.5 Receiving Yards', 27.5, 'player_prop', [], 'lost'],
    ['Jake Ferguson Under 27.5 Receiving Yards', 27.5, 'player_prop', [], 'won'],
    ['Sean Tucker Anytime TD', null, 'anytime_td', [], 'lost'],
    ['George Pickens Anytime Touchdown', null, 'anytime_td', [], 'won'],
    ['Buccaneers/Cowboys Over 40', null, 'total', [], 'push'],
    ['Under 41.5', 41.5, 'total', [], 'won'],
    // No line said: graded only when every book's line gives the same answer.
    ['Buccaneers/Cowboys Over', null, 'total', [47.5, 48], 'lost'],
    ['Buccaneers/Cowboys Over', null, 'total', [39.5, 40.5], 'pending'],
    ['Cowboys', null, 'spread', [-8.5, -9], 'lost'],
    ['Buccaneers (spread)', null, 'spread', [8.5, 9], 'won'],
    ['Cowboys', null, 'spread', [], null],
    // A team total: that team's points (DAL 16), at its own line, never the game total's book lines.
    ['Cowboys Over 20.5', 20.5, 'total', [], 'lost'],
    ['Buccaneers Team Total Over 23.5', null, 'total', [40.5], 'won'],
    ['Cowboys Team Total Over', null, 'total', [40.5], null],
    // Not tracked (the grader leaves these pending too).
    ['Cowboys 1H -3.5', -3.5, 'spread', [], null],
    ['Garrett Wilson Most Receiving Yards in Game', null, 'player_prop', [], null],
    // Props read by props.ts (the engine's parser): receptions, ladders, combos, longest, TDs.
    ['Dak Prescott Over 1.5 Passing TDs', 1.5, 'player_prop', [], 'lost'],
    ['CeeDee Lamb Over 5.5 Receptions', 5.5, 'player_prop', [], 'lost'],
    ['George Pickens 9+ Receptions', 9, 'parlay', [], 'won'],
    ['George Pickens 100+ Receiving Yards', 100, 'parlay', [], 'won'],
    ['Bucky Irving 150+ Rushing + Receiving Yards', 150, 'parlay', [], 'won'],
    ['George Pickens 30+ Yard Longest Reception', 30, 'player_prop', [], 'lost'],
    ['Bucky Irving To Score 2+ Touchdowns', 2, 'parlay', [], 'won'],
    ['Javonte Williams First Touchdown Scorer', null, 'player_prop', [], 'won'],
    ['CeeDee Lamb or George Pickens Anytime TD', null, 'parlay', [], 'won'],
    ['CeeDee Lamb Over Receptions', null, 'player_prop', [5.5, 6.5], 'lost'],
    ['Nobody Real Over 3.5 Receptions', 3.5, 'player_prop', [], 'pending'],
  ];
  it.each(cases)('%s (%s, %s, books %j) → %s', (selection, statedLine, betType, books, status) => {
    expect(trackLeg(leg(selection, statedLine), betType, final, books)?.status ?? null).toBe(status);
  });

  it('labels use the stored team name and the line(s) used', () => {
    expect(trackLeg(leg('Cowboys -8.5', -8.5), 'spread', final)?.label).toBe('Dallas Cowboys lost by 8 · did not cover');
    expect(trackLeg(leg('Cowboys', null), 'spread', final, [-8.5, -9])?.label).toBe('Dallas Cowboys lost by 8 · did not cover at -8.5 / -9');
    expect(trackLeg(leg('Jake Ferguson Over 27.5 Receiving Yards', 27.5), 'player_prop', final)).toMatchObject({ label: '19 rec yds', meter: { value: 19, target: 27.5 } });
  });

  it('still reads the fixtures’ mascot-only games the same way', () => {
    expect(trackLeg(leg('Cowboys -8.5', -8.5, FIXTURE_GAME), 'spread', final)?.label).toBe('Cowboys lost by 8 · did not cover');
    expect(trackLeg(leg('Jake Ferguson Over 27.5 Rec Yds', 27.5, FIXTURE_GAME), 'player_prop', final)?.status).toBe('lost');
  });

  it('before kickoff: pending, except legs it can never track', () => {
    const pre = stateAt(feed, -1);
    expect(pre.phase).toBe('pre');
    expect(trackLeg(leg('Commanders ML', null), 'parlay', pre)?.status).toBe('pending');
    expect(trackLeg(leg('Cowboys 1H -3.5', -3.5), 'spread', pre)).toBeNull();
  });
});

describe('trackIdea passes each leg its own book lines', () => {
  it('uses legLines on a live multi-leg idea, lines on a single leg', () => {
    const base = { id: 'x', handicapperId: 'kostos', momentId: 'm', attribution: 'own' as const, statedPrice: null, reasons: [], match: { status: 'matched' as const }, tails: 0, fades: 0, comments: 0, result: 'pending' as const };
    const L = (line: number) => ({ book: 'draftkings' as const, line, price: -110, link: { depth: 'none' as const } });
    const otherGame = g('NFL', 'Houston Texans', 'HOU', 'Tennessee Titans', 'TEN');
    // (A parlay leg with no number or ML in its text has no known kind — the grader agrees — so use a teaser.)
    const parlay = { ...base, betType: 'teaser' as const, teaserPoints: 6, legs: [leg('Buccaneers', null), leg('Texans -1.5', -1.5, otherGame)], lines: [], legLines: [[L(8.5), L(9)], [L(-7.5)]] } as BetIdea;
    expect(trackIdea(parlay, feed, final).map((x) => [x.leg.selection, x.track?.status])).toEqual([['Buccaneers', 'won']]);
    // A spread with no line said and no prices stays untracked.
    const single = { ...base, betType: 'spread' as const, legs: [leg('Buccaneers', null)], lines: [] } as BetIdea;
    expect(trackIdea(single, feed, final)[0].track).toBeNull();
    expect(trackIdea({ ...single, lines: [L(8.5)] }, feed, final)[0].track?.status).toBe('won');
  });
});
