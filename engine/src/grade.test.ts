/**
 * Grading, checked on a real game (TB 24 @ DAL 16, 2026-10-08, saved from TheRundown
 * by `pnpm game`) and against the app's own tracker so both give the same answers.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import * as web from '../../web/src/domain/game.ts';
import type { BetType } from '../../web/src/domain/types.ts';
import { combine, gradeLeg, periodOf, periodScore, playerYards, scoredTd, type BoxPlayer, type GameResult, type LegInput } from './grade.ts';
import type { Team } from './match.ts';

const feed = JSON.parse(readFileSync(new URL('../../web/src/fixtures/games/tb-dal-2026-10-08.json', import.meta.url), 'utf8')) as web.GameFeed;

const teams: Team[] = [
  { team_id: 1, name: 'Tampa Bay', mascot: 'Buccaneers', abbreviation: 'TB', is_away: true, is_home: false },
  { team_id: 2, name: 'Dallas', mascot: 'Cowboys', abbreviation: 'DAL', is_away: false, is_home: true },
];
const final: GameResult = { status: feed.status, teams, score: { away: feed.final.away!, home: feed.final.home! }, plays: feed.plays };

const leg = (selection: string, stated_line: number | null, rundown_market_id: number | null, extra: Partial<LegInput> = {}): LegInput => ({
  selection, stated_line, rundown_market_id, rundown_participant_id: null, book_lines: [], ...extra,
});

describe('TB @ DAL, final 24–16', () => {
  it('is the game we think it is', () => {
    assert.equal(feed.event_id, '9883b364768181727afd4158333ee8b4');
    assert.equal(feed.status, 'STATUS_FINAL');
    assert.deepEqual(feed.final, { away: 24, home: 16 });
  });

  it('Cowboys -8.5 lost', () => {
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2, { rundown_participant_id: '2' }), 'spread', final).result, 'lost');
  });

  it('teaser leg Cowboys -2.5 lost', () => {
    assert.equal(gradeLeg(leg('Cowboys -2.5', -2.5, 2), 'teaser', final).result, 'lost');
  });

  it('Buccaneers +10 won, Buccaneers ML won, Cowboys ML lost', () => {
    assert.equal(gradeLeg(leg('Buccaneers +10', 10, 2), 'spread', final).result, 'won');
    assert.equal(gradeLeg(leg('Buccaneers ML', null, 1), 'moneyline', final).result, 'won');
    assert.equal(gradeLeg(leg('Cowboys ML', null, 1), 'parlay', final).result, 'lost');
  });

  it('Jake Ferguson Over 27.5 receiving yards lost (19 yds; the 3-yard penalty play does not count)', () => {
    assert.equal(playerYards(feed.plays, 'Jake Ferguson', 'rec yds'), 19);
    const g = gradeLeg(leg('Jake Ferguson Over 27.5 Receiving Yards', 27.5, 57), 'player_prop', final);
    assert.equal(g.result, 'lost');
    assert.match(g.why, /19 rec yds/);
  });

  it('Sean Tucker anytime TD lost', () => {
    assert.equal(gradeLeg(leg('Sean Tucker Anytime TD', null, 55), 'anytime_td', final).result, 'lost');
    assert.equal(gradeLeg(leg('George Pickens Anytime TD', null, 55), 'anytime_td', final).result, 'won');
  });

  it('totals: 40 points', () => {
    assert.equal(gradeLeg(leg('Under 41.5', 41.5, 3), 'total', final).result, 'won');
    assert.equal(gradeLeg(leg('Buccaneers/Cowboys Over 40', null, 3), 'total', final).result, 'push');
    // No number said: graded only when every stored book line agrees.
    assert.equal(gradeLeg(leg('Buccaneers/Cowboys Over', null, 3, { book_lines: [47.5, 48] }), 'total', final).result, 'lost');
    assert.equal(gradeLeg(leg('Buccaneers/Cowboys Over', null, 3, { book_lines: [39.5, 40.5] }), 'total', final).result, 'pending');
  });

  it('a spread push on the exact number', () => {
    assert.equal(gradeLeg(leg('Cowboys +8', 8, 2), 'spread', final).result, 'push');
  });

  it('leaves what it cannot grade pending, with a reason', () => {
    assert.equal(gradeLeg(leg('Cowboys 1H -3.5', -3.5, 2), 'spread', final).result, 'pending', 'no period scores');
    assert.equal(gradeLeg(leg('Nobody Real Over 10.5 Rush Yds', 10.5, 53), 'player_prop', final).result, 'pending');
    assert.equal(gradeLeg(leg('Nobody Real Over 3.5 Receptions', 3.5, 58), 'player_prop', final).result, 'pending');
    assert.equal(gradeLeg(leg('Micah Parsons Over 0.5 Sacks', 0.5, null), 'player_prop', final).result, 'pending');
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2, { rundown_participant_id: '1' }), 'spread', final).result, 'pending');
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2), 'spread', { ...final, status: 'STATUS_IN_PROGRESS' }).result, 'pending');
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2), 'spread', { ...final, status: 'STATUS_CANCELED' }).result, 'void');
  });
});

describe('TB @ DAL — player props from the play-by-play', () => {
  const g = (selection: string, stated: number | null, betType = 'player_prop', extra: Partial<LegInput> = {}) => gradeLeg(leg(selection, stated, null, { sport: 'NFL', ...extra }), betType, final);

  it('receptions: CeeDee Lamb had 2, Chris Godwin Jr. 3 (the bets in the database)', () => {
    assert.deepEqual(g('CeeDee Lamb Over 5.5 Receptions', 5.5), { result: 'lost', why: 'CeeDee Lamb 2 receptions vs over 5.5' });
    assert.equal(g('Chris Godwin Over 3.5 Receptions', 3.5).result, 'lost'); // "Chris Godwin" = "Chris Godwin Jr."
    assert.equal(g('CeeDee Lamb Over 2 Receptions', 2).result, 'push');
    assert.equal(g('George Pickens 9+ Receptions', 9, 'parlay').result, 'won');
    assert.equal(g('George Pickens 10+ Receptions', 10, 'parlay').result, 'lost');
  });

  it('"N+" ladders win at N or more', () => {
    assert.deepEqual(g('George Pickens 100+ Receiving Yards', 100), { result: 'won', why: 'George Pickens 130 rec yds (needed 100+)' });
    assert.equal(g('Bucky Irving 150+ Rushing + Receiving Yards', 150, 'parlay').result, 'won'); // 165 + 10
    assert.equal(g('George Pickens 25+ Yard Longest Reception', 25).result, 'won'); // 27
    assert.equal(g('George Pickens 30+ Yard Longest Reception', 30).result, 'lost');
  });

  it('touchdowns: N+ is the scorer count; first TD; either/or', () => {
    assert.equal(g('Bucky Irving To Score 2+ Touchdowns', 2, 'parlay').result, 'won');
    assert.equal(g('Javonte Williams To Score 2+ Touchdowns', 2, 'parlay').result, 'lost');
    assert.equal(g('Javonte Williams First Touchdown Scorer', null).result, 'won');
    assert.equal(g('George Pickens First Touchdown Scorer', null).result, 'lost');
    assert.equal(g('CeeDee Lamb or George Pickens Anytime TD', null, 'parlay').result, 'won');
    assert.equal(g('CeeDee Lamb or Jake Ferguson Anytime TD', null, 'parlay').result, 'lost');
    assert.equal(g('Nobody Real or CeeDee Lamb Anytime TD', null, 'parlay').result, 'pending');
  });

  it('quarterback props and attempts', () => {
    assert.equal(g('Dak Prescott Under 35.5 Longest Completion', 35.5).result, 'lost'); // 48
    assert.equal(g('Dak Prescott Over 39.5 Pass Attempts', 39.5).result, 'won'); // 42 (sacks are not attempts)
    assert.equal(g('Dak Prescott Over 1.5 Passing TDs', 1.5).result, 'lost'); // 1
    assert.equal(g('Bucky Irving Over 19.5 Rushing Attempts', 19.5).result, 'won'); // 21
  });

  it('no number said: graded only when every stored book line agrees', () => {
    assert.equal(g('CeeDee Lamb Over Receptions', null, 'player_prop', { book_lines: [5.5, 6.5] }).result, 'lost');
    assert.equal(g('CeeDee Lamb Over Receptions', null, 'player_prop', { book_lines: [1.5, 2.5] }).result, 'pending');
    assert.equal(g('CeeDee Lamb Over Receptions', null).result, 'pending');
  });
});

describe('MLB and WNBA props from the box score (real finals)', () => {
  const boxes = JSON.parse(readFileSync(new URL('./fixtures/props/boxes.json', import.meta.url), 'utf8')) as Record<string, BoxPlayer[]>;
  const game = (box: BoxPlayer[] | null): GameResult => ({ status: 'STATUS_FINAL', teams: [], score: { away: 1, home: 2 }, plays: null, box });
  const g = (sport: string, selection: string, stated: number | null, box: BoxPlayer[] | null, pid: string | null = null) =>
    gradeLeg(leg(selection, stated, null, { sport, rundown_participant_id: pid }), 'parlay', game(box));

  it('Manny Machado 1+ Hits + Runs + RBIs won (1 hit); Nick Pivetta Over 4.5 Strikeouts lost (4)', () => {
    assert.deepEqual(g('MLB', 'Manny Machado 1+ Hits + Runs + RBIs', 1, boxes.chc_sd_mlb_2aed8dba, '3271'), { result: 'won', why: 'Manny Machado 1 hits + runs + RBIs (needed 1+)' });
    assert.deepEqual(g('MLB', 'Nick Pivetta Over 4.5 Strikeouts', 4.5, boxes.chc_sd_mlb_2aed8dba), { result: 'lost', why: 'Nick Pivetta 4 strikeouts vs over 4.5' });
  });

  it('Angel Reese 12+ Rebounds lost (7); Paige Bueckers 15+ Points lost (10)', () => {
    assert.equal(g('WNBA', 'Angel Reese 12+ Rebounds', 12, boxes.atl_was_wnba_72cb584b).result, 'lost');
    assert.equal(g('WNBA', 'Paige Bueckers 15+ Points', 15, boxes.gsv_dal_wnba_c15a52f6).result, 'lost');
    assert.equal(g('WNBA', 'Paige Bueckers Over 0.5 3-Pointers', 0.5, boxes.gsv_dal_wnba_c15a52f6).result, 'won'); // "1-4"
  });

  it('no box score, a player not in it, or a missing stat row: pending, never a guess', () => {
    assert.deepEqual(g('MLB', 'Manny Machado 1+ Hits + Runs + RBIs', 1, null), { result: 'pending', why: 'no player stats source for this game' });
    assert.equal(g('MLB', 'Ben Rice 1+ Hits + Runs + RBIs', 1, boxes.chc_sd_mlb_2aed8dba).result, 'pending');
    assert.equal(g('WNBA', 'Angel Reese Over 0.5 Blocks', 0.5, boxes.atl_was_wnba_72cb584b).result, 'pending');
  });
});

describe('same answers as the app (web/src/domain/game.ts)', () => {
  const g = web.stateAt(feed);
  const game = { sport: 'NFL' as const, away: 'Buccaneers', home: 'Cowboys', awayAbbr: 'TB', homeAbbr: 'DAL', startsAt: feed.starts_at };

  it('playerYards and scoredTd agree for every player in the game', () => {
    const names = new Set(feed.plays.flatMap((p) => p.players.map((x) => x.name)));
    for (const name of names) {
      for (const stat of ['rec yds', 'rush yds', 'pass yds'] as const) {
        assert.equal(playerYards(feed.plays, name, stat), web.playerYards(feed.plays, name, stat), `${name} ${stat}`);
      }
      assert.equal(scoredTd(feed.plays, name), web.scoredTd(feed.plays, name), `${name} TD`);
    }
  });

  it('final trackLeg status matches the grade', () => {
    const cases: [string, number | null, BetType, number][] = [
      ['Cowboys -8.5', -8.5, 'spread', 2],
      ['Buccaneers +10', 10, 'spread', 2],
      ['Cowboys +8', 8, 'spread', 2],
      ['Cowboys -2.5', -2.5, 'teaser', 2],
      ['Buccaneers ML', null, 'moneyline', 1],
      ['Cowboys ML', null, 'moneyline', 1],
      ['Over 40.5', 40.5, 'total', 3],
      ['Under 40.5', 40.5, 'total', 3],
      ['Jake Ferguson Over 27.5 Rec Yds', 27.5, 'player_prop', 57],
      ['Jake Ferguson Under 27.5 Rec Yds', 27.5, 'player_prop', 57],
      ['Dak Prescott Over 230.5 Pass Yds', 230.5, 'player_prop', 51],
      ['Sean Tucker Over 12.5 Rush Yds', 12.5, 'player_prop', 53],
      ['Sean Tucker Anytime TD', null, 'anytime_td', 55],
      ['George Pickens Anytime TD', null, 'anytime_td', 55],
    ];
    for (const [selection, statedLine, betType, market] of cases) {
      const track = web.trackLeg({ game, selection, statedLine }, betType, g);
      const mine = gradeLeg(leg(selection, statedLine, market), betType, final);
      assert.equal(mine.result, track?.status, `${selection}: grade ${mine.result} (${mine.why}), app ${track?.status}`);
    }
  });
});

describe('same answers as the app on database rows (full team names, parlay legs, no stated line)', () => {
  const g = web.stateAt(feed);
  // bet_legs stores full names; the app's tracker must read them like the grader does.
  const game = { sport: 'NFL' as const, away: 'Tampa Bay Buccaneers', home: 'Dallas Cowboys', awayAbbr: 'TB', homeAbbr: 'DAL', startsAt: feed.starts_at };
  it('final trackLeg status matches the grade (null = pending)', () => {
    const cases: [string, number | null, BetType, number | null, number[]][] = [
      ['Cowboys -8.5', -8.5, 'spread', 2, []],
      ['Buccaneers +10', 10, 'parlay', 2, []],
      ['Cowboys ML', null, 'parlay', 1, []],
      ['Buccaneers ML', null, 'parlay', 1, []],
      ['Cowboys -2.5', -2.5, 'teaser', 2, []],
      ['Jake Ferguson Over 27.5 Receiving Yards', 27.5, 'player_prop', 57, []],
      ['Sean Tucker Over 12.5 Rushing Yards', 12.5, 'player_prop', 53, []],
      ['Dak Prescott Over 230.5 Passing Yards', 230.5, 'player_prop', 51, []],
      ['George Pickens Anytime Touchdown', null, 'anytime_td', 55, []],
      ['Buccaneers/Cowboys Over 40', null, 'total', 3, []],
      ['Under 41.5', 41.5, 'parlay', 3, []],
      ['Buccaneers/Cowboys Over', null, 'total', 3, [47.5, 48]],
      ['Buccaneers/Cowboys Over', null, 'total', 3, [39.5, 40.5]],
      ['Cowboys', null, 'spread', 2, [-8.5, -9]],
      ['Buccaneers (spread)', null, 'spread', 2, [8.5, 9]],
      ['Cowboys', null, 'spread', 2, [-7.5, -8.5]],
      ['Cowboys Over 20.5', 20.5, 'total', 3, []],
      ['Cowboys 1H -3.5', -3.5, 'spread', 2, []],
      ['Dak Prescott Over 1.5 Passing TDs', 1.5, 'player_prop', 52, []],
      // Props props.ts reads (receptions, ladders, combos, longest, TDs, attempts, either/or).
      ['CeeDee Lamb Over 5.5 Receptions', 5.5, 'player_prop', 58, []],
      ['Chris Godwin Over 3.5 Receptions', 3.5, 'player_prop', 58, []],
      ['CeeDee Lamb Over 2 Receptions', 2, 'player_prop', 58, []],
      ['George Pickens 9+ Receptions', 9, 'parlay', 58, []],
      ['George Pickens 10+ Receptions', 10, 'parlay', 58, []],
      ['George Pickens 100+ Receiving Yards', 100, 'player_prop', 57, []],
      ['Bucky Irving 150+ Rushing + Receiving Yards', 150, 'parlay', 299, []],
      ['George Pickens 25+ Yard Longest Reception', 25, 'player_prop', 962, []],
      ['George Pickens 30+ Yard Longest Reception', 30, 'player_prop', 962, []],
      ['Dak Prescott Under 35.5 Longest Completion', 35.5, 'player_prop', null, []],
      ['Dak Prescott Over 39.5 Pass Attempts', 39.5, 'player_prop', 300, []],
      ['Bucky Irving Over 19.5 Rushing Attempts', 19.5, 'player_prop', 959, []],
      ['Bucky Irving To Score 2+ Touchdowns', 2, 'parlay', 286, []],
      ['Javonte Williams To Score 2+ Touchdowns', 2, 'parlay', 286, []],
      ['Javonte Williams First Touchdown Scorer', null, 'player_prop', 49, []],
      ['George Pickens First Touchdown Scorer', null, 'player_prop', 49, []],
      ['CeeDee Lamb or George Pickens Anytime TD', null, 'parlay', null, []],
      ['CeeDee Lamb or Jake Ferguson Anytime TD', null, 'parlay', null, []],
      ['Nobody Real or CeeDee Lamb Anytime TD', null, 'parlay', null, []],
      ['Nobody Real Over 3.5 Receptions', 3.5, 'player_prop', 58, []],
      ['Nobody Real Anytime TD', null, 'anytime_td', 55, []],
      ['CeeDee Lamb Over Receptions', null, 'player_prop', 58, [5.5, 6.5]],
      ['CeeDee Lamb Over Receptions', null, 'player_prop', 58, [1.5, 2.5]],
      ['CeeDee Lamb Over Receptions', null, 'player_prop', 58, []],
    ];
    for (const [selection, statedLine, betType, market, books] of cases) {
      const track = web.trackLeg({ game, selection, statedLine }, betType, g, books);
      const mine = gradeLeg(leg(selection, statedLine, market, { book_lines: books, sport: 'NFL' }), betType, final);
      assert.equal(mine.result, track?.status ?? 'pending', `${selection}: grade ${mine.result} (${mine.why}), app ${track?.status ?? 'untracked'}`);
    }
  });
});

describe('teasers and parlays', () => {
  it('all legs must win; a lost leg loses it even with legs still pending', () => {
    assert.equal(combine(['won', 'won']), 'won');
    assert.equal(combine(['won', 'lost']), 'lost');
    assert.equal(combine(['lost', 'pending']), 'lost');
    assert.equal(combine(['won', 'pending']), 'pending');
  });

  it('a pushed or void leg drops out', () => {
    assert.equal(combine(['won', 'push']), 'won');
    assert.equal(combine(['won', 'void', 'won']), 'won');
    assert.equal(combine(['push', 'push']), 'push');
    assert.equal(combine(['push', 'void']), 'push');
    assert.equal(combine(['void', 'void']), 'void');
  });

  it('a single leg is its own result', () => {
    assert.equal(combine(['push']), 'push');
    assert.equal(combine(['pending']), 'pending');
  });
});

describe('period bets and team totals', () => {
  // TB 24 @ DAL 16 by quarter (SAMPLE split): TB 7-10-0-7, DAL 3-3-7-3.
  const g: GameResult = { ...final, byPeriod: { away: [7, 10, 0, 7], home: [3, 3, 7, 3] } };
  const nfl = (selection: string, stated: number | null, market: number | null) => leg(selection, stated, market, { sport: 'NFL', book_lines: [-8.5] });
  it('reads the periods by sport', () => {
    assert.deepEqual(periodOf('Dolphins 1H +7', 'NFL'), { label: '1st half', from: 0, to: 1 });
    assert.deepEqual(periodOf('Texans 2nd Half +0.5', 'NFL'), { label: '2nd half', from: 2, to: null });
    assert.deepEqual(periodOf('Duke 1H -4', 'NCAAB'), { label: '1st half', from: 0, to: 0 });
    assert.deepEqual(periodOf('Lakers 1Q ML', 'NBA'), { label: 'Q1', from: 0, to: 0 });
    assert.deepEqual(periodOf('Los Angeles Dodgers F5 -0.5', 'MLB'), { label: 'first 5 innings', from: 0, to: 4 });
    assert.deepEqual(periodOf('Oilers 1P Over 1.5', 'NHL'), { label: '1st period', from: 0, to: 0 });
    assert.equal(periodOf('Oilers 1H ML', 'NHL'), 'unsupported');
    assert.equal(periodOf('Cowboys -3', 'NFL'), null);
  });
  it('a 2nd half includes overtime; a period not yet in the score is null', () => {
    assert.deepEqual(periodScore({ away: [7, 0, 3, 7, 3], home: [0, 7, 7, 3, 0] }, { label: '2nd half', from: 2, to: null }), { away: 13, home: 10 });
    assert.equal(periodScore({ away: [7, 0], home: [0, 7] }, { label: 'Q4', from: 3, to: 3 }), null);
  });
  it('1st-half spread, moneyline and total from the quarters (TB 17–6 at the half)', () => {
    assert.equal(gradeLeg(nfl('Buccaneers 1H -3.5', -3.5, 2), 'spread', g).result, 'won');
    assert.equal(gradeLeg(nfl('Cowboys 1H +7', null, 2), 'spread', g).result, 'lost', 'line from the selection');
    assert.equal(gradeLeg(nfl('Cowboys 1H ML', null, 1), 'moneyline', g).result, 'lost');
    assert.equal(gradeLeg(nfl('1H Over 21.5', 21.5, 3), 'total', g).result, 'won', 'the game\'s 1st-half total: 23');
    assert.equal(gradeLeg(nfl('Buccaneers/Cowboys 1H Over 21.5', 21.5, 3), 'total', g).result, 'won');
    assert.equal(gradeLeg(nfl('Cowboys 2nd Half +3.5', 3.5, 2), 'spread', g).result, 'won', 'DAL 10–7 after the half');
  });
  it('a period bet never uses the full game\'s book lines', () => {
    assert.equal(gradeLeg(nfl('Cowboys 1H spread', null, 2), 'spread', g).result, 'pending');
  });
  it('team totals: that team\'s points', () => {
    assert.equal(gradeLeg(nfl('Cowboys Over 20.5', 20.5, 3), 'total', g).result, 'lost');
    assert.equal(gradeLeg(nfl('Buccaneers Team Total Over 23.5', null, 3), 'total', g).result, 'won');
    assert.equal(gradeLeg(nfl('Cowboys Team Total Under 16.5', null, 3), 'total', g).result, 'won');
    assert.equal(gradeLeg(nfl('Cowboys 1H Team Total Over 6.5', null, 3), 'total', g).result, 'lost', 'DAL 6 in the 1st half');
  });
  it('a period prop is left pending', () => {
    assert.equal(gradeLeg(leg('Dak Prescott 1H Over 120.5 Passing Yards', 120.5, 51, { sport: 'NFL' }), 'player_prop', g).result, 'pending');
  });
});
