import { describe, expect, it } from 'vitest';
import type { BetIdea } from './types';
import { ideas } from '../fixtures';
import { runLabel, streakOf } from './streak';

/** One graded pick per result, a day apart, oldest first. */
const seq = (id: string, results: BetIdea['result'][], extra: Partial<BetIdea> = {}): BetIdea[] =>
  results.map((result, k) => {
    const base = ideas[0];
    const startsAt = new Date(Date.UTC(2026, 8, 1 + k, 17)).toISOString();
    return { ...base, id: `${id}-${k}`, handicapperId: id, guestId: undefined, attribution: 'own', result, legs: [{ ...base.legs[0], game: { ...base.legs[0].game, startsAt } }], ...extra };
  });

describe('streakOf', () => {
  it('counts the current run of wins from the latest pick back; a push neither extends nor breaks it', () => {
    const s = streakOf(seq('c', ['lost', 'won', 'won', 'push', 'won']), 'c');
    expect(s.run).toEqual({ kind: 'won', length: 3 });
    expect(runLabel(s)).toBe('W3');
    expect(s.hot).toBe(true);
  });
  it('a losing run is a cold streak, never hot', () => {
    const s = streakOf(seq('c', ['won', 'lost', 'lost']), 'c');
    expect(runLabel(s)).toBe('L2');
    expect(s.hot).toBe(false);
  });
  it('a good last 10 without a current run is not a streak (no flame); 8+ of 10 is elite', () => {
    const seven = streakOf(seq('c', ['won', 'won', 'won', 'won', 'lost', 'won', 'won', 'lost', 'won', 'lost']), 'c');
    expect(seven.lastN).toEqual({ won: 7, lost: 3, push: 0 });
    expect(seven.run).toEqual({ kind: 'lost', length: 1 });
    expect(seven.hot).toBe(false);
    expect(seven.elite).toBe(false);
    const two = streakOf(seq('c', ['lost', 'won', 'won']), 'c');
    expect(two.hot).toBe(false);
    const eight = streakOf(seq('c', ['lost', 'won', 'won', 'won', 'won', 'won', 'won', 'won', 'won', 'lost', 'won']), 'c');
    expect(eight.lastN.won).toBe(9);
    expect(eight.elite).toBe(true);
  });
  it('only the latest 10, newest first; pending, leans and guest picks are left out', () => {
    const mine = seq('c', Array<BetIdea['result']>(12).fill('lost').concat(['won', 'pending']));
    const lean = seq('c', ['won'], { id: 'lean', attribution: 'lean' });
    const s = streakOf([...mine, ...lean], 'c');
    expect(s.last).toHaveLength(10);
    expect(s.last[0]).toBe('won');
    expect(s.run).toEqual({ kind: 'won', length: 1 });
  });
  it('nothing graded: no run, not hot', () => {
    const s = streakOf(seq('c', ['pending']), 'c');
    expect(s.run).toBeNull();
    expect(runLabel(s)).toBeNull();
    expect(s.hot).toBe(false);
  });
});
