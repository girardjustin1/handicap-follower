import { describe, expect, it } from 'vitest';
import type { BetIdea, Handicapper } from './types';
import { handicappers, ideas } from '../fixtures';
import { MIN_GRADED, NO_FILTER, activeFilters, capperRows, filterCappers, isOpen, kindOf, openOf, sortCappers } from './capperList';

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
  it('coldest puts the longest current losing run first, then the worst last 10', () => {
    expect(order('cold')).toEqual(['cold', 'big', 'streaky', 'small']); // big's run is L1; then 40% before 100%
  });
  it('the Cold streak filter keeps only 3+ straight losses', () => {
    expect(filterCappers(rows, { ...NO_FILTER, coldOnly: true }, []).map((r) => r.h.id)).toEqual(['cold']);
    expect(activeFilters({ ...NO_FILTER, coldOnly: true })).toBe(1);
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

describe('open bets', () => {
  const HOUR = 3_600_000;
  const at = (id: string, k: number, starts: number[], result: BetIdea['result'] = 'pending'): BetIdea => ({
    ...ideas[0], id: `${id}-o${k}`, handicapperId: id, guestId: undefined, attribution: 'own', result,
    legs: starts.map((t) => ({ ...ideas[0].legs[0], game: { ...ideas[0].legs[0].game, sport: 'NBA' as const, startsAt: new Date(NOW + t * HOUR).toISOString() } })),
  });
  it('a bet is open while it is pending and none of its games has started', () => {
    expect(isOpen(at('a', 0, [2]), NOW)).toBe(true);
    expect(isOpen(at('a', 1, [-1]), NOW)).toBe(false); // underway
    expect(isOpen(at('a', 2, [-1, 5]), NOW)).toBe(false); // a parlay whose first leg has started
    expect(isOpen(at('a', 3, [2], 'won'), NOW)).toBe(false);
  });
  const people = [h('open'), h('live'), h('none')];
  const all = [...picks('open', [W, W, W]), at('open', 0, [30]), at('open', 1, [4]), ...picks('live', [W, W, W]), at('live', 0, [-1]), ...picks('none', [W])];
  const rows = capperRows(people, all, NOW);
  it('counts them, with the soonest start', () => {
    const r = rows.find((x) => x.h.id === 'open')!;
    expect([r.open, r.nextStart]).toEqual([2, new Date(NOW + 4 * HOUR).toISOString()]);
    expect(rows.find((x) => x.h.id === 'live')!.open).toBe(0);
  });
  it('the Open bets filter, alone and with On a streak', () => {
    expect(filterCappers(rows, { ...NO_FILTER, openOnly: true }, []).map((r) => r.h.id)).toEqual(['open']);
    expect(filterCappers(rows, { ...NO_FILTER, openOnly: true, streakOnly: true }, []).map((r) => r.h.id)).toEqual(['open']);
    expect(activeFilters({ ...NO_FILTER, openOnly: true, streakOnly: true })).toBe(2);
  });
});

describe('open bet types', () => {
  const HR = 3_600_000;
  const typed = (id: string, k: number, inHours: number, betType: BetIdea['betType']): BetIdea =>
    ({ ...ideas[0], id: `${id}-t${k}`, handicapperId: id, guestId: undefined, attribution: 'own', result: 'pending', betType,
      legs: [{ ...ideas[0].legs[0], game: { ...ideas[0].legs[0].game, startsAt: new Date(NOW + inHours * HR).toISOString() } }] });
  const rows = capperRows([h('a'), h('b')], [typed('a', 0, 5, 'parlay'), typed('a', 1, 2, 'spread'), typed('b', 0, 3, 'anytime_td'), typed('b', 1, -1, 'parlay')], NOW);
  const row = (id: string) => rows.find((r) => r.h.id === id)!;
  it('groups bet types', () => {
    expect(['spread', 'moneyline', 'total', 'player_prop', 'anytime_td', 'parlay', 'teaser'].map((t) => kindOf(t as BetIdea['betType'])))
      .toEqual(['straight', 'straight', 'straight', 'props', 'props', 'parlays', 'teasers']);
  });
  it('counts only the chosen kinds, with their own next start', () => {
    expect(openOf(row('a'))).toEqual({ count: 2, next: new Date(NOW + 2 * HR).toISOString(), kinds: ['straight', 'parlays'] });
    expect(openOf(row('a'), ['parlays'])).toEqual({ count: 1, next: new Date(NOW + 5 * HR).toISOString(), kinds: ['parlays'] });
  });
  it('filters to cappers with an open bet of those kinds (a started parlay does not count)', () => {
    expect(filterCappers(rows, { ...NO_FILTER, betTypes: ['parlays'] }, []).map((r) => r.h.id)).toEqual(['a']);
    expect(filterCappers(rows, { ...NO_FILTER, betTypes: ['props', 'teasers'] }, []).map((r) => r.h.id)).toEqual(['b']);
    expect(activeFilters({ ...NO_FILTER, openOnly: true, betTypes: ['props', 'teasers'] })).toBe(2);
  });
});
