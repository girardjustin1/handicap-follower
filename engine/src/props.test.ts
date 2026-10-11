/**
 * Player props: reading the selections handicappers actually wrote (from the database),
 * and pricing them on real TheRundown closing prices (fixtures/props/closing.json).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, test } from 'node:test';
import { lineForBook, pickLine, priceBooks, legKind, marketOf, type Market } from './match.ts';
import { boxStat, inPlays, nflStat, parseProp, playerKey, propTarget, samePlayer, settleProp } from './props.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/props/closing.json', import.meta.url), 'utf8')) as Record<string, Market[]>;
const market = (game: string, id: number) => fixture[game].find((m) => m.market_id === id)!;
const shape = (sel: string, sport?: string) => {
  const s = parseProp(sel, sport);
  return s && { players: s.players, stat: s.stat, op: s.op, value: s.value, market: s.market };
};

describe('parseProp — real selections', () => {
  const cases: [string, string, ReturnType<typeof shape>][] = [
    ['NFL', 'CeeDee Lamb Over 5.5 Receptions', { players: ['CeeDee Lamb'], stat: 'receptions', op: 'over', value: 5.5, market: 58 }],
    ['NFL', 'DeVonta Smith 5+ Receptions', { players: ['DeVonta Smith'], stat: 'receptions', op: 'atLeast', value: 5, market: 58 }],
    ['NFL', 'Luther Burden Over 4.5 Receptions (5+)', { players: ['Luther Burden'], stat: 'receptions', op: 'over', value: 4.5, market: 58 }],
    ['NFL', 'Alvin Kamara Over Receptions', { players: ['Alvin Kamara'], stat: 'receptions', op: 'over', value: null, market: 58 }],
    ['NFL', 'Chris Olave 70+ Receiving Yards', { players: ['Chris Olave'], stat: 'rec yds', op: 'atLeast', value: 70, market: 57 }],
    ['NFL', 'Jalen Hurts 20+ Rushing Yards', { players: ['Jalen Hurts'], stat: 'rush yds', op: 'atLeast', value: 20, market: 53 }],
    ['NFL', 'Quinshon Judkins 60+ Rushing Yards', { players: ['Quinshon Judkins'], stat: 'rush yds', op: 'atLeast', value: 60, market: 53 }],
    ['NFL', 'Derrick Henry To Score 2+ Touchdowns', { players: ['Derrick Henry'], stat: 'tds', op: 'atLeast', value: 2, market: 286 }],
    ['NFL', "D'Andre Swift or DeVonta Smith Anytime TD", { players: ["D'Andre Swift", 'DeVonta Smith'], stat: 'tds', op: 'atLeast', value: 1, market: null }],
    ['NFL', 'Sean Tucker Anytime TD', { players: ['Sean Tucker'], stat: 'tds', op: 'atLeast', value: 1, market: 55 }],
    ['NFL', 'Kyle Pitts First Touchdown Scorer', { players: ['Kyle Pitts'], stat: 'first td', op: 'atLeast', value: 1, market: 49 }],
    ['NFL', 'Jaylen Warren 100+ Rushing + Receiving Yards', { players: ['Jaylen Warren'], stat: 'rush+rec yds', op: 'atLeast', value: 100, market: 299 }],
    ['NFL', "D'Andre Swift Over 81.5 Rushing + Receiving Yards", { players: ["D'Andre Swift"], stat: 'rush+rec yds', op: 'over', value: 81.5, market: 299 }],
    ['NFL', 'Rome Odunze 20+ Yard Longest Reception', { players: ['Rome Odunze'], stat: 'longest reception', op: 'atLeast', value: 20, market: 962 }],
    ['NFL', 'Aaron Rodgers Under 35.5 Longest Completion', { players: ['Aaron Rodgers'], stat: 'longest completion', op: 'under', value: 35.5, market: null }],
    ['NFL', 'Tyler Shough Over 35.5 Pass Attempts', { players: ['Tyler Shough'], stat: 'pass attempts', op: 'over', value: 35.5, market: 300 }],
    ['NFL', 'Braelon Allen Over Rushing Attempts', { players: ['Braelon Allen'], stat: 'rush attempts', op: 'over', value: null, market: 959 }],
    ['NFL', 'Jake Ferguson Over 27.5 Receiving Yards', { players: ['Jake Ferguson'], stat: 'rec yds', op: 'over', value: 27.5, market: 57 }],
    ['MLB', 'Manny Machado 1+ Hits + Runs + RBIs', { players: ['Manny Machado'], stat: 'hits+runs+rbis', op: 'atLeast', value: 1, market: 966 }],
    ['MLB', 'Nick Pivetta Over 4.5 Strikeouts', { players: ['Nick Pivetta'], stat: 'strikeouts', op: 'over', value: 4.5, market: 19 }],
    ['WNBA', 'Angel Reese 12+ Rebounds', { players: ['Angel Reese'], stat: 'rebounds', op: 'atLeast', value: 12, market: 35 }],
    ['WNBA', 'Paige Bueckers 15+ Points', { players: ['Paige Bueckers'], stat: 'points', op: 'atLeast', value: 15, market: 29 }],
    ['NBA', 'Jalen Brunson Over 6.5 Assists', { players: ['Jalen Brunson'], stat: 'assists', op: 'over', value: 6.5, market: 39 }],
    ['NBA', 'Stephen Curry 4+ 3-Pointers', { players: ['Stephen Curry'], stat: 'threes', op: 'atLeast', value: 4, market: 38 }],
  ];
  for (const [sport, sel, want] of cases) it(sel, () => assert.deepEqual(shape(sel, sport), want));

  it('is not fooled by spreads, totals, team totals or unknown props', () => {
    for (const sel of ['Cowboys -8.5', 'Under 41.5', 'Buccaneers/Cowboys Over 40', 'Cowboys Over 20.5', 'Chiefs ML', 'Will Anderson Jr. Over Sacks', 'Garrett Wilson Most Receiving Yards in Game']) {
      assert.equal(parseProp(sel, 'NFL'), null, sel);
    }
    // A stat from another sport is not a prop in this one.
    assert.equal(parseProp('Chiefs Over 24.5 Points', 'NFL'), null);
    assert.equal(parseProp('Angel Reese 12+ Rebounds', 'NFL'), null);
  });

  it('makes parlay legs props, so they get a market', () => {
    assert.equal(legKind({ bet_type: 'parlay' }, { selection: 'DeVonta Smith 5+ Receptions' }), 'player_prop');
    assert.equal(legKind({ bet_type: 'parlay' }, { selection: 'Derrick Henry To Score 2+ Touchdowns' }), 'player_prop');
    assert.equal(legKind({ bet_type: 'parlay' }, { selection: 'Under 41.5' }), 'total');
    assert.equal(marketOf('player_prop', { selection: 'Derrick Henry To Score 2+ Touchdowns' }), 286);
    assert.equal(marketOf('anytime_td', { selection: 'Kyle Pitts Anytime TD' }), 55);
    assert.equal(marketOf('player_prop', { selection: "D'Andre Swift or DeVonta Smith Anytime TD" }), null);
  });
});

describe('names', () => {
  it('ignores accents, dots, apostrophes and suffixes', () => {
    assert.ok(samePlayer('Jeremy Pena', 'Jeremy Peña'));
    assert.ok(samePlayer('DJ Moore', 'D.J. Moore'));
    assert.ok(samePlayer('Luther Burden', 'Luther Burden III'));
    assert.ok(samePlayer('Harold Fannin', 'Harold Fannin Jr.'));
    assert.ok(!samePlayer('Josh Allen', 'Josh Jacobs'));
    assert.equal(playerKey("Ja'Marr Chase"), 'jamarr chase');
  });
});

describe('pricing on real closing lines', () => {
  const ev = { teams: [] };
  const price = (game: string, id: number, selection: string, stated: number | null, sport = 'NFL') => {
    const who = pickLine(market(game, id), 'player_prop', { selection, sport }, ev)!;
    assert.ok(who, `${selection}: participant`);
    const books = priceBooks(who, { selection, stated_line: stated, sport }, 'player_prop', {});
    return Object.fromEntries(Object.entries(books).map(([k, v]) => [k, v && `${v.line ?? ''} ${v.price}`.trim()]));
  };

  it('"N+" is priced only at its Over (N − 0.5) rung; books without it stay unpriced', () => {
    // DeVonta Smith 5+ receptions = Over 4.5: only FanDuel and Caesars offer that rung.
    assert.deepEqual(price('phi_chi', 58, 'DeVonta Smith 5+ Receptions', 5), { draftkings: null, fanduel: '4.5 -240', betmgm: null, caesars: '4.5 -250' });
    // Jalen Hurts 20+ rushing = Over 19.5 (the books' mains of 22.5–26.5 are not this bet).
    assert.deepEqual(price('phi_chi', 53, 'Jalen Hurts 20+ Rushing Yards', 20), { draftkings: null, fanduel: '19.5 -192', betmgm: null, caesars: '19.5 -195' });
    // Rome Odunze 20+ longest reception = Over 19.5 (Caesars); 40+ has no rung anywhere.
    assert.deepEqual(price('phi_chi', 962, 'Rome Odunze 20+ Yard Longest Reception', 20), { draftkings: null, fanduel: null, betmgm: null, caesars: '19.5 150' });
    assert.deepEqual(price('phi_chi', 962, 'Rome Odunze 40+ Yard Longest Reception', 40), { draftkings: null, fanduel: null, betmgm: null, caesars: null });
    // Luther Burden III 3+ receptions (participant "Luther Burden III").
    assert.deepEqual(price('phi_chi', 58, 'Luther Burden III 3+ Receptions', 3), { draftkings: null, fanduel: '2.5 -210', betmgm: null, caesars: '2.5 -260' });
  });

  it('Over / Under is priced on its own side at the stated number', () => {
    assert.deepEqual(price('phi_chi', 58, 'Kalif Raymond Over 2.5 Receptions', 2.5), { draftkings: '2.5 -118', fanduel: '2.5 -104', betmgm: '2.5 -125', caesars: '2.5 -113' });
    assert.deepEqual(price('chc_sd_mlb', 19, 'Nick Pivetta Over 4.5 Strikeouts', 4.5, 'MLB'), { draftkings: '4.5 -191', fanduel: '4.5 -118', betmgm: '4.5 -125', caesars: '4.5 -124' });
  });

  it('combos, MLB and WNBA ladders', () => {
    assert.deepEqual(price('pit_cle', 299, 'Jaylen Warren 100+ Rushing + Receiving Yards', 100).draftkings, '99.5 -115');
    assert.deepEqual(price('chc_sd_mlb', 966, 'Manny Machado 1+ Hits + Runs + RBIs', 1, 'MLB'), { draftkings: '0.5 -235', fanduel: '0.5 -280', betmgm: '0.5 -275', caesars: null });
    assert.deepEqual(price('atl_was_wnba', 35, 'Angel Reese 12+ Rebounds', 12, 'WNBA'), { draftkings: '11.5 -193', fanduel: '11.5 -194', betmgm: '11.5 -210', caesars: '11.5 -190' });
  });

  it('a yes-market ("To Score 2+ Touchdowns") is priced at its only line, with no number', () => {
    assert.deepEqual(price('ne_buf', 286, 'Josh Allen To Score 2+ Touchdowns', 2), { draftkings: '400', fanduel: '440', betmgm: '360', caesars: '400' });
  });

  it('lineForBook(exact) never substitutes another line', () => {
    const smith = market('phi_chi', 58).participants.find((p) => p.name === 'DeVonta Smith')!;
    assert.equal(lineForBook(smith, 19, 4.5, false, 'over', true), undefined);
    assert.equal(lineForBook(smith, 19, 4.5, false, 'over')!.source, 'main'); // the non-exact (Over/Under) fallback
    assert.deepEqual(propTarget(parseProp('Chris Olave 70+ Receiving Yards')!, 70), { side: 'over', line: 69.5, exact: true });
  });
});

describe('settling', () => {
  it('atLeast has no push; over / under push on the number', () => {
    assert.equal(settleProp('atLeast', 70, 70), 'won');
    assert.equal(settleProp('atLeast', 69, 70), 'lost');
    assert.equal(settleProp('over', 5, 5), 'push');
    assert.equal(settleProp('under', 4, 4.5), 'won');
  });

  it('box-score stats: a missing row is not a zero', () => {
    const rows = [{ name: 'hits', category: 'batting', value: '1' }, { name: 'runs', category: 'batting', value: '0' }, { name: 'RBIs', category: 'batting', value: '0' }, { name: 'strikeouts', category: 'pitching', value: '4' }];
    assert.equal(boxStat(rows, 'hits+runs+rbis'), 1);
    assert.equal(boxStat(rows, 'strikeouts'), 4);
    assert.equal(boxStat(rows, 'total bases'), null);
    assert.equal(boxStat([{ name: 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', category: 'general', value: '1-4' }], 'threes'), 1);
  });

  it('NFL stats count only counted plays', () => {
    const plays = [
      { type: 'pass_reception', yards: 12, players: [{ name: 'A QB', role: 'passer' }, { name: 'B WR', role: 'receiver' }] },
      { type: 'penalty', yards: 30, players: [{ name: 'A QB', role: 'passer' }, { name: 'B WR', role: 'receiver' }] },
      { type: 'passing_touchdown', yards: 25, players: [{ name: 'A QB', role: 'passer' }, { name: 'B WR', role: 'receiver' }, { name: 'B WR', role: 'scorer' }] },
      { type: 'pass_incompletion', yards: 0, players: [{ name: 'A QB', role: 'passer' }, { name: 'B WR', role: 'receiver' }] },
      { type: 'rush', yards: 7, players: [{ name: 'B WR', role: 'rusher' }] },
    ];
    assert.equal(nflStat(plays, 'B WR', 'receptions'), 2);
    assert.equal(nflStat(plays, 'B WR', 'longest reception'), 25);
    assert.equal(nflStat(plays, 'B WR', 'rush+rec yds'), 44);
    assert.equal(nflStat(plays, 'A QB', 'pass attempts'), 3);
    assert.equal(nflStat(plays, 'A QB', 'longest completion'), 25);
    assert.equal(nflStat(plays, 'B WR', 'tds'), 1);
  });
});

describe('the app uses the same parser', () => {
  it('web/src/domain/props.ts is a byte-for-byte copy of engine/src/props.ts', () => {
    const engine = readFileSync(new URL('./props.ts', import.meta.url), 'utf8');
    const web = readFileSync(new URL('../../web/src/domain/props.ts', import.meta.url), 'utf8');
    assert.ok(engine === web, 'copy it: cp engine/src/props.ts web/src/domain/props.ts');
  });
});

test('a participant with no name (TheRundown sends some) never crashes the matching', () => {
  const plays = [
    { type: 'rush', yards: 7, players: [{ name: 'Jalen Hurts', role: 'rusher' }, { name: null, role: 'tackler' }] },
    { type: 'kickoff', yards: null, players: [{ name: undefined as unknown as string, role: 'kicker' }] },
  ];
  assert.equal(samePlayer(undefined, 'Jalen Hurts'), false);
  assert.equal(samePlayer(null, null), false);
  assert.equal(inPlays(plays, 'Jalen Hurts'), true);
  assert.equal(inPlays(plays, 'Will Shipley'), false);
  assert.equal(nflStat(plays, 'Jalen Hurts', 'rush yds'), 7);
});
