/** Finding stored snapshots that the old matcher priced wrong. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { badBooks, offMarket, propTodo, wrongSided, type PropLeg } from './rematch.ts';

const snap = (book: string, line: number | null, price: number) => ({ book, line, price, link_depth: 'none', link_url: null, captured_at: '' });

describe('wrongSided', () => {
  it('flags the stated line with its sign flipped', () => {
    const leg = { stated_line: -3, line_snapshots: [snap('draftkings', 3, -108), snap('betmgm', -3, 230), snap('caesars', 3.5, -107)] };
    assert.deepEqual(wrongSided(leg).map((b) => b.book), ['draftkings']);
  });
  it('with no stated line, flags a book on the other sign from every other book', () => {
    const leg = { stated_line: null, line_snapshots: [snap('draftkings', 5.5, -110), snap('fanduel', 5.5, -110), snap('betmgm', 6, -115), snap('caesars', -1.5, 179)] };
    assert.deepEqual(wrongSided(leg).map((b) => b.book), ['caesars']);
  });
});

describe('offMarket', () => {
  it('flags an alternate more than 3 points from the other books', () => {
    const leg = { stated_line: -12, rundown_market_id: 2, line_snapshots: [snap('draftkings', -11.5, -105), snap('fanduel', -11.5, -110), snap('betmgm', -12, -108), snap('caesars', -22.5, 305)] };
    assert.deepEqual(offMarket(leg).map((b) => b.book), ['caesars']);
  });
  it('flags totals too', () => {
    const leg = { stated_line: null, rundown_market_id: 3, line_snapshots: [snap('draftkings', 43.5, -112), snap('fanduel', 43.5, -105), snap('caesars', 32.5, -769)] };
    assert.deepEqual(offMarket(leg).map((b) => b.book), ['caesars']);
  });
  it('flags a spread priced beyond ±200 off the stated line', () => {
    const leg = { stated_line: null, rundown_market_id: 2, line_snapshots: [snap('draftkings', -3, -110), snap('fanduel', -3, -110), snap('betmgm', -1, -240)] };
    assert.deepEqual(offMarket(leg).map((b) => b.book), ['betmgm']);
  });
  it('never flags the stated line, even as a long-priced alternate', () => {
    const leg = { stated_line: -3, rundown_market_id: 2, line_snapshots: [snap('draftkings', 4.5, -122), snap('fanduel', 3.5, -105), snap('betmgm', -3, 230), snap('caesars', 3.5, -107)] };
    assert.deepEqual(offMarket(leg), []);
    const rams = { stated_line: 2.5, rundown_market_id: 2, line_snapshots: [snap('draftkings', 2.5, -251), snap('fanduel', 2.5, -265)] };
    assert.deepEqual(offMarket(rams), []);
  });
  it('leaves normal book-to-book differences alone', () => {
    const leg = { stated_line: -4, rundown_market_id: 2, line_snapshots: [snap('draftkings', -3.5, -110), snap('fanduel', -4.5, -110), snap('betmgm', -4, -110), snap('caesars', -5.5, -104)] };
    assert.deepEqual(offMarket(leg), []);
  });
});

describe('badBooks', () => {
  it('reports each book once, wrong side first', () => {
    const leg = { stated_line: -3, rundown_market_id: 2, line_snapshots: [snap('draftkings', 3, -108), snap('fanduel', -3, -110), snap('betmgm', -3, -110), snap('caesars', -3, -110)] };
    assert.deepEqual(badBooks(leg).map((b) => [b.book, b.kind]), [['draftkings', 'wrong side']]);
  });
});

describe('propTodo (rematch --props)', () => {
  const pl = (selection: string, extra: Partial<PropLeg> = {}): PropLeg => ({
    id: selection, idea_id: 'i', position: 0, sport: 'NFL', selection, stated_line: null, starts_at: '2026-10-02T00:15:00Z',
    rundown_event_id: 'e', rundown_market_id: null, rundown_participant_id: null,
    bet_ideas: { bet_type: 'parlay', match_status: 'ambiguous', market_label: null }, line_snapshots: [], ...extra,
  });
  it('picks never-priced props with a market; lists the ones no market prices', () => {
    const { todo, skipped } = propTodo([
      pl('DeVonta Smith 5+ Receptions'),
      pl('Derrick Henry To Score 2+ Touchdowns'),
      pl('Angel Reese 12+ Rebounds', { sport: 'WNBA' }),
      pl("D'Andre Swift or DeVonta Smith Anytime TD"),
      pl('Aaron Rodgers Under 35.5 Longest Completion', { bet_ideas: { bet_type: 'player_prop', match_status: 'ambiguous', market_label: null } }),
      pl('Kalif Raymond Over 2.5 Receptions', { line_snapshots: [{ id: 1 }] }), // already priced
      pl('Rashee Rice Over 4.5 Receptions', { bet_ideas: { bet_type: 'parlay', match_status: 'matched', market_label: null } }),
      pl('Cowboys -8.5'),
    ]);
    assert.deepEqual(todo.map((t) => [t.leg.selection, t.market]), [['DeVonta Smith 5+ Receptions', 58], ['Derrick Henry To Score 2+ Touchdowns', 286], ['Angel Reese 12+ Rebounds', 35]]);
    assert.deepEqual(skipped.map((s) => s.leg.selection), ["D'Andre Swift or DeVonta Smith Anytime TD", 'Aaron Rodgers Under 35.5 Longest Completion']);
  });
});
