/**
 * Grading, checked on a real game (TB 24 @ DAL 16, 2026-10-08, saved from TheRundown
 * by `pnpm game`) and against the app's own tracker so both give the same answers.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import * as web from '../../web/src/domain/game.ts';
import type { BetType } from '../../web/src/domain/types.ts';
import { combine, gradeLeg, playerYards, scoredTd, type GameResult, type LegInput } from './grade.ts';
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
    assert.equal(gradeLeg(leg('Cowboys Over 20.5', 20.5, 3), 'total', final).result, 'pending'); // team total
    assert.equal(gradeLeg(leg('Cowboys 1H -3.5', -3.5, 2), 'spread', final).result, 'pending');
    assert.equal(gradeLeg(leg('Nobody Real Over 10.5 Rush Yds', 10.5, 53), 'player_prop', final).result, 'pending');
    assert.equal(gradeLeg(leg('Dak Prescott Over 1.5 Passing TDs', 1.5, 52), 'player_prop', final).result, 'pending');
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2, { rundown_participant_id: '1' }), 'spread', final).result, 'pending');
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2), 'spread', { ...final, status: 'STATUS_IN_PROGRESS' }).result, 'pending');
    assert.equal(gradeLeg(leg('Cowboys -8.5', -8.5, 2), 'spread', { ...final, status: 'STATUS_CANCELED' }).result, 'void');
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
    ];
    for (const [selection, statedLine, betType, market, books] of cases) {
      const track = web.trackLeg({ game, selection, statedLine }, betType, g, books);
      const mine = gradeLeg(leg(selection, statedLine, market, { book_lines: books }), betType, final);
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
