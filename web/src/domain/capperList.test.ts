import { describe, expect, it } from 'vitest';
import type { BetIdea, Handicapper } from './types';
import { handicappers, ideas } from '../fixtures';
import { MIN_GRADED, NO_FILTER, activeFilters, capperRows, filterCappers, sortCappers } from './capperList';

const NOW = Date.parse('2026-10-20T16:00:00Z');
const h = (id: string, extra: Partial<Handicapper> = {}): Handicapper => ({ ...handicappers[0], id, name: id, followers: 0, sources: [{ kind: 'x', label: id, url: '' }], ...extra });
const picks = (id: string, results: BetIdea['result'][], sport: 'NBA' | 'NFL' | 'NCAAF' = 'NBA', daysAgo = 3): BetIdea[] =>
  results.map((result, k) => ({ ...ideas[0], id: `${id}-${k}`, handicapperId: id, guestId: undefined, attribution: 'own', result,
    legs: [{ ...ideas[0].legs[0], game: { ...ideas[0].legs[0].game, sport, startsAt: new Date(NOW - (daysAgo + results.length - k) * 86_400_000).toISOString() } }] }));
const W = 'won' as const, L = 'lost' as const;

describe('sortCappers', () => {
  const people = [h('small'), h('big'), h('streaky'), h('cold')];
  const all = [
    ...picks('small', [W, W]),
    ...picks('big', [W, W, W, L, W, W, L, W, L, W, W, L]),
    ...picks('streaky', [L, L, L, L, L, L, W, W, W, W]),
    ...picks('cold', [W, L, L, L, L, L, L, L, L, L, L], 'NFL', 30),
  ];
  const rows = capperRows(people, all, NOW);
  const order = (s: Parameters<typeof sortCappers>[1]) => sortCappers(rows, s).map((r) => r.h.id);

  it('win % ranks a small sample after everyone with enough bets', () => {
    expect(order('winPct')).toEqual(['big', 'streaky', 'cold', 'small']);
  });
  it('on a streak puts the longest current win run first', () => {
    expect(order('hot')[0]).toBe('streaky');
  });
  it('most active counts bets on games in the last two weeks', () => {
    expect(order('active').at(-1)).toBe('cold');
  });
  it('A–Z by name', () => {
    expect(order('name')).toEqual(['big', 'cold', 'small', 'streaky']);
  });
});

describe('filterCappers', () => {
  const people = [h('nba'), h('cfb', { sources: [{ kind: 'youtube', label: 'show', url: '' }] }), h('none')];
  const rows = capperRows(people, [...picks('nba', Array(MIN_GRADED).fill(W)), ...picks('cfb', [W, L], 'NCAAF')], NOW);
  it('by sport (college groups NCAAF), source, following, streak and sample size', () => {
    expect(filterCappers(rows, { ...NO_FILTER, sports: ['College'] }, []).map((r) => r.h.id)).toEqual(['cfb']);
    expect(filterCappers(rows, { ...NO_FILTER, source: 'youtube' }, []).map((r) => r.h.id)).toEqual(['cfb']);
    expect(filterCappers(rows, { ...NO_FILTER, following: 'following' }, ['none']).map((r) => r.h.id)).toEqual(['none']);
    expect(filterCappers(rows, { ...NO_FILTER, streakOnly: true }, []).map((r) => r.h.id)).toEqual(['nba']);
    expect(filterCappers(rows, { ...NO_FILTER, minGraded: true }, []).map((r) => r.h.id)).toEqual(['nba']);
  });
  it('counts active filters for the badge', () => {
    expect(activeFilters(NO_FILTER)).toBe(0);
    expect(activeFilters({ ...NO_FILTER, sports: ['NBA', 'NFL'], streakOnly: true })).toBe(3);
  });
});
