import { describe, expect, it } from 'vitest';
import { liveBetsOf } from './liveBets';
import { LIVE_SAMPLE_NOW, liveGameOf, liveSampleBets, liveSampleIdeas } from '../fixtures/liveBets';
import { handicappers } from '../fixtures';

const byId = (id: string) => liveSampleBets.find((b) => b.idea.id === id)!;

describe('Live tab bets (liveBetsOf)', () => {
  it('in play first (earliest kickoff first), then the just-finished', () => {
    expect(liveSampleBets).toHaveLength(liveSampleIdeas.length);
    const done = liveSampleBets.map((b) => b.outcome !== null);
    expect(done.indexOf(true)).toBeGreaterThan(0);
    expect(done.slice(done.indexOf(true)).every(Boolean)).toBe(true);
  });

  it('a bet whose game just ended stays, with how it finished (Hurts 150+: WON on the real final)', () => {
    const b = byId('77581600-1809-4d87-94bd-ab135fd4375a');
    expect(b.outcome).toBe('won');
    expect(b.legs[0].race?.track.status).toBe('won');
    expect(b.legs[0].game.clock).toBe('Final');
  });

  it('…and drops off 30 minutes after its game ended', () => {
    const later = liveBetsOf(liveSampleIdeas, liveGameOf, (id) => handicappers.find((h) => h.id === id), LIVE_SAMPLE_NOW + 25 * 60 * 1000);
    expect(later.find((b) => b.idea.id === '77581600-1809-4d87-94bd-ab135fd4375a')).toBeUndefined();
    expect(later.find((b) => b.idea.id === 'i-ferguson')).toBeDefined(); // still in play
  });

  it('a spread with no line said and split books still gets a tracker', () => {
    const r = byId('sample-noline').legs[0].race!;
    expect(r.lineLabel).toBe('Buccaneers +9.5/+10');
    expect(r.line).toBe(-10);
  });

  it('a parlay keeps every leg; a leg not kicked off says so', () => {
    const b = byId('sample-cross');
    expect(b.legs.map((l) => l.status ?? l.race?.track.status)).toEqual(['ahead', 'won', 'pending']);
    expect(b.outcome).toBeNull(); // still a leg to play
    expect(b.legs[2]).toMatchObject({ label: 'Not started', race: null });
  });

  it('no play-by-play (MLB): the plain state from the score', () => {
    const b = byId('sample-nyy');
    expect(b.legs[0].race).toBeNull();
    expect(b.legs[0].status).toBe('ahead');
    expect(b.legs[0].label).toMatch(/lead by 2/);
  });

  it('bets with no game on, and finished ones past the 30 minutes, are left out', () => {
    const graded = { ...liveSampleIdeas[0], id: 'x', result: 'won' as const };
    const later = { ...liveSampleIdeas[0], id: 'y', legs: [{ ...liveSampleIdeas[0].legs[0], game: { ...liveSampleIdeas[0].legs[0].game, startsAt: '2027-01-01T00:00:00Z' } }] };
    const stale = { ...liveSampleIdeas[0], id: 'z' };
    expect(liveBetsOf([later], liveGameOf, (id) => handicappers.find((h) => h.id === id), LIVE_SAMPLE_NOW)).toEqual([]);
    expect(liveBetsOf([graded, stale], liveGameOf, (id) => handicappers.find((h) => h.id === id), LIVE_SAMPLE_NOW + 3600_000)).toEqual([]);
  });
});
