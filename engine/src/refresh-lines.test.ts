/** refresh-lines: what gets written, what counts as a move, and when TheRundown is asked. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dueEvents, diffLeg, marketFor, MIN_RECHECK_MS, type StoredSnap, type UpcomingLeg } from './refresh-lines.ts';
import { latestPerBook } from './snapshots.ts';

const leg: UpcomingLeg = {
  id: 'leg1', idea_id: 'idea1', position: 0, sport: 'NFL', away: 'Baltimore Ravens', home: 'Kansas City Chiefs', away_abbr: 'BAL', home_abbr: 'KC',
  starts_at: '2026-10-11T20:25:00Z', selection: 'Ravens +3.5', stated_line: 3.5, rundown_event_id: 'ev', rundown_market_id: 2, rundown_participant_id: '7',
  bet_ideas: { bet_type: 'spread' },
};
const snap = (book: string, line: number | null, price: number, at: string, id = 1): StoredSnap => ({ id, idea_id: 'idea1', leg_id: 'leg1', book, line, price, captured_at: at });
const book = (line: number | null, price: number) => ({ line, price, is_main_line: true, line_source: 'stated' as const, link: { depth: 'event', url: 'https://book/e' } });
const NOW = '2026-10-10T12:00:00.000Z';

describe('diffLeg', () => {
  const stored = [
    snap('draftkings', 3.5, -110, '2026-10-09T17:00:00Z', 1),
    snap('draftkings', 3.5, -105, '2026-10-09T20:00:00Z', 2), // newest DK row
    snap('fanduel', 3.5, -110, '2026-10-09T17:00:00Z', 3),
    snap('betmgm', 3.5, -110, '2026-10-09T17:00:00Z', 4),
  ];

  it('writes only books whose line or price changed, and books priced for the first time', () => {
    const { rows, moves } = diffLeg(leg, stored, { draftkings: book(3.5, -105), fanduel: book(3, -110), betmgm: book(3.5, -110), caesars: book(3.5, -112) }, NOW);
    assert.deepEqual(rows.map((r) => r.book).sort(), ['caesars', 'fanduel']);
    assert.ok(rows.every((r) => r.captured_at === NOW && r.leg_id === 'leg1' && r.idea_id === 'idea1'));
    assert.deepEqual(moves, [{
      idea_id: 'idea1', leg_id: 'leg1', book: 'fanduel', from: { line: 3.5, price: -110 }, to: { line: 3, price: -110 },
      selection: 'Ravens +3.5', sport: 'NFL', matchup: 'BAL @ KC', starts_at: '2026-10-11T20:25:00Z', captured_at: NOW,
    }], 'a new book is not a move');
  });

  it('compares with the newest row per book, not the oldest', () => {
    // DK went -110 → -105 earlier; -105 again now is no change.
    assert.equal(diffLeg(leg, stored, { draftkings: book(3.5, -105) }, NOW).rows.length, 0);
    const back = diffLeg(leg, stored, { draftkings: book(3.5, -110) }, NOW);
    assert.deepEqual(back.moves.map((m) => [m.from.price, m.to.price]), [[-105, -110]]);
  });

  it('a book that stopped offering the bet writes nothing', () => {
    assert.deepEqual(diffLeg(leg, stored, { draftkings: null, fanduel: null, betmgm: null, caesars: null }, NOW), { rows: [], moves: [] });
  });

  it('a price-only move is a move', () => {
    const { moves } = diffLeg(leg, stored, { betmgm: book(3.5, -125) }, NOW);
    assert.deepEqual(moves.map((m) => [m.book, m.from.line, m.to.line, m.to.price]), [['betmgm', 3.5, 3.5, -125]]);
  });
});

describe('dueEvents', () => {
  const now = Date.parse(NOW);
  const state = { events: { fresh: new Date(now - MIN_RECHECK_MS + 60000).toISOString(), stale: new Date(now - MIN_RECHECK_MS - 60000).toISOString() } };
  it('skips events checked less than 2 hours ago', () => {
    assert.deepEqual(dueEvents(['fresh', 'stale', 'never'], state, now), { due: ['stale', 'never'], skipped: ['fresh'] });
  });
  it('--force checks them all', () => {
    assert.deepEqual(dueEvents(['fresh', 'stale'], state, now, true).due, ['fresh', 'stale']);
  });
});

describe('marketFor', () => {
  it('uses the stored market, else the bet type / selection', () => {
    assert.equal(marketFor(leg), 2);
    assert.equal(marketFor({ ...leg, rundown_market_id: null, bet_ideas: { bet_type: 'parlay' }, selection: 'Chiefs ML' }), 1);
    assert.equal(marketFor({ ...leg, rundown_market_id: null, bet_ideas: { bet_type: 'player_prop' }, selection: 'Kelce over 60.5 receiving yards' }), 57);
  });
});

describe('latestPerBook', () => {
  it('keeps the newest row per book (timestamps compared as instants)', () => {
    const rows = [snap('draftkings', 3, -110, '2026-10-09T17:00:00Z'), snap('draftkings', 3.5, -105, '2026-10-09T13:30:00-04:00'), snap('fanduel', 3, -110, '2026-10-09T17:00:00+00:00')];
    assert.deepEqual(latestPerBook(rows).map((r) => [r.book, r.line]), [['draftkings', 3.5], ['fanduel', 3]]);
  });
});
