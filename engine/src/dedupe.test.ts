import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { comboRepeats, repeats, sameBet, type Combo, type Pick } from './dedupe.ts';

const p = (id: string, selection: string, postedAt: string, extra: Partial<Pick> = {}): Pick => ({
  id, capper: 'slop', momentId: `m-${id}`, postedAt, betType: 'player_prop', event: 'ev1', selection, statedLine: null, ...extra,
});

describe('dedupe — the same pick posted twice counts once', () => {
  it('real Slop repeats: X then YouTube, same bet', () => {
    const r = repeats([
      p('x1', 'Khalil Shakir 5+ Receptions (Over 4.5)', '2026-10-12T15:16:00Z', { statedLine: 4.5 }),
      p('y1', 'Khalil Shakir 5+ Receptions (Over 4.5)', '2026-10-12T15:20:00Z', { statedLine: 4.5 }),
      p('x2', 'LeBron James 8+ Assists (Over 7.5)', '2026-10-20T13:24:00Z', { event: 'ev2', statedLine: 7.5 }),
      p('y2', 'LeBron James 8+ Assists', '2026-10-20T13:39:00Z', { event: 'ev2' }),
    ]);
    assert.deepEqual(r.map((x) => [x.keep.id, x.repeat.id]), [['x1', 'y1'], ['x2', 'y2']]);
  });
  it('no line said on one of them is the same bet; different lines are not', () => {
    const a = p('a', 'Michael Wilson Over 67.5 Receiving Yards (68+)', '2026-10-09T18:16:00Z', { statedLine: 67.5 });
    assert.equal(sameBet(a, p('b', 'Michael Wilson Over Receiving Yards (line not given)', '2026-10-11T12:45:00Z')), true);
    assert.equal(sameBet(a, p('c', 'Michael Wilson Over 74.5 Receiving Yards', '2026-10-09T19:00:00Z', { statedLine: 74.5 })), false);
    assert.equal(sameBet(p('d', 'Rachaad White 5+ Receptions', 't'), p('e', 'Rachaad White 6+ Receptions', 't')), false);
  });
  it('never a repeat: another game, another capper, the same post, a parlay, or days later', () => {
    const a = p('a', 'Austin Ekeler 2+ Receptions', '2026-10-19T14:00:00Z');
    assert.equal(repeats([a, p('b', 'Austin Ekeler 2+ Receptions', '2026-10-19T15:00:00Z', { event: 'ev9' })]).length, 0);
    assert.equal(repeats([a, p('b', 'Austin Ekeler 2+ Receptions', '2026-10-19T15:00:00Z', { capper: 'cody' })]).length, 0);
    assert.equal(repeats([a, p('b', 'Austin Ekeler 2+ Receptions', '2026-10-19T15:00:00Z', { momentId: 'm-a' })]).length, 0);
    assert.equal(repeats([a, p('b', 'Austin Ekeler 2+ Receptions', '2026-10-19T15:00:00Z', { betType: 'parlay' })]).length, 0);
    assert.equal(repeats([a, p('b', 'Austin Ekeler 2+ Receptions', '2026-10-23T15:00:00Z')]).length, 0);
  });
});

describe('dedupe — the same parlay posted twice', () => {
  const c = (id: string, legs: [string, string][], postedAt: string, extra: Partial<Combo> = {}): Combo => ({
    id, capper: 'cody', momentId: `m-${id}`, postedAt, betType: 'parlay', legs: legs.map(([event, selection]) => ({ event, selection, statedLine: null })), ...extra,
  });
  // Cody, Oct 20: the +941 Sixers @ Knicks SGP at 11:52 AM, posted again "at halftime" at 8:36 PM in another order.
  const sgp = c('am', [['nyk', 'Jalen Brunson 25+ Points'], ['nyk', 'Tyrese Maxey 25+ Points'], ['nyk', 'OG Anunoby 20+ Points + Rebounds'], ['nyk', 'LeBron James 6+ Assists']], '2026-10-20T15:52:00Z');
  const half = c('pm', [['nyk', 'LeBron James 6+ Assists'], ['nyk', 'Jalen Brunson 25+ Points'], ['nyk', 'Tyrese Maxey 25+ Points'], ['nyk', 'OG Anunoby 20+ Points + Rebounds']], '2026-10-21T00:36:00Z');
  it('the same legs in another order is a repeat; the first stays', () => {
    assert.deepEqual(comboRepeats([half, sgp]).map((x) => [x.keep.id, x.repeat.id]), [['am', 'pm']]);
  });
  it('one leg different, a different kind, another capper, or a single is not', () => {
    const other = c('x', [['nyk', 'Jalen Brunson 30+ Points'], ['nyk', 'Tyrese Maxey 25+ Points'], ['nyk', 'OG Anunoby 20+ Points + Rebounds'], ['nyk', 'LeBron James 6+ Assists']], '2026-10-21T00:40:00Z');
    assert.equal(comboRepeats([sgp, other]).length, 0);
    assert.equal(comboRepeats([sgp, { ...half, betType: 'teaser' }]).length, 0);
    assert.equal(comboRepeats([sgp, { ...half, capper: 'slop' }]).length, 0);
    assert.equal(comboRepeats([sgp, c('one', [['nyk', 'Jalen Brunson 25+ Points']], '2026-10-21T00:40:00Z')]).length, 0);
  });
});
