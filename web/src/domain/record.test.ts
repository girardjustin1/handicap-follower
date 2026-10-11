import { describe, expect, it } from 'vitest';
import { recordBreakdown, recordBy } from './derive';
import { sampleRecord } from '../fixtures/records';

describe('record breakdown', () => {
  const data = recordBreakdown(sampleRecord('codybrown'), 'codybrown');

  it('adds up: every slice sums to the overall record, pending left out', () => {
    expect(data.overall).toMatchObject({ won: 46, lost: 45, push: 1, graded: 92 });
    for (const slices of [data.sports, data.betTypes]) {
      expect(slices.reduce((n, s) => n + s.won, 0)).toBe(46);
      expect(slices.reduce((n, s) => n + s.lost, 0)).toBe(45);
      expect(slices.reduce((n, s) => n + s.push, 0)).toBe(1);
    }
  });

  it('splits by league and bet type, most graded first', () => {
    expect(data.sports.map((s) => [s.key, s.won, s.lost])).toEqual([['NFL', 31, 31], ['NCAAF', 9, 6], ['MLB', 6, 8]]);
    expect(data.betTypes[0]).toMatchObject({ key: 'player_prop', won: 19, lost: 17, push: 1 });
    expect(data.typesBySport.MLB?.map((s) => s.key)).toEqual(['moneyline', 'total']);
  });

  it('win % leaves pushes out, and is null with nothing graded', () => {
    expect(data.betTypes.find((s) => s.key === 'player_prop')!.winPct).toBeCloseTo(19 / 36);
    expect(recordBy([{ result: 'push' as const }], () => 'x')[0].winPct).toBeNull();
    expect(recordBy([{ result: 'pending' as const }], () => 'x')).toEqual([]);
  });

  it('counts only the handicapper’s own picks', () => {
    expect(recordBreakdown(sampleRecord('codybrown'), 'kostos').overall.graded).toBe(0);
  });
});
