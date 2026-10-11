import { describe, expect, it } from 'vitest';
import { liveBetsOf } from './liveBets';
import { liveGameOf, liveSampleBets, liveSampleIdeas } from '../fixtures/liveBets';
import { handicappers } from '../fixtures';

const byId = (id: string) => liveSampleBets.find((b) => b.idea.id === id)!;

describe('Live tab bets (liveBetsOf)', () => {
  it('every open bet with a game in progress, earliest kickoff first', () => {
    expect(liveSampleBets.map((b) => b.idea.id)).toHaveLength(liveSampleIdeas.length);
    const firsts = liveSampleBets.map((b) => Math.min(...b.idea.legs.map((l) => Date.parse(l.game.startsAt))));
    expect([...firsts].sort((a, b) => a - b)).toEqual(firsts);
  });

  it('a football single carries the tracker (Hurts 150+ at halftime: 122, behind)', () => {
    const b = byId('77581600-1809-4d87-94bd-ab135fd4375a');
    expect(b.legs).toHaveLength(1);
    expect(b.legs[0].race?.value).toBe(122);
    expect(b.legs[0].race?.track.status).toBe('behind');
    expect(b.legs[0].game.clock).toBe('Halftime');
  });

  it('a parlay keeps every leg; a leg not kicked off says so', () => {
    const b = byId('sample-cross');
    expect(b.legs.map((l) => l.status ?? l.race?.track.status)).toEqual(['ahead', 'ahead', 'pending']);
    expect(b.legs[2]).toMatchObject({ label: 'Not started', race: null });
  });

  it('no play-by-play (MLB): the plain state from the score', () => {
    const b = byId('sample-nyy');
    expect(b.legs[0].race).toBeNull();
    expect(b.legs[0].status).toBe('ahead');
    expect(b.legs[0].label).toMatch(/lead by 2/);
  });

  it('graded bets, and bets with no game on, are left out', () => {
    const graded = { ...liveSampleIdeas[0], id: 'x', result: 'won' as const };
    const later = { ...liveSampleIdeas[0], id: 'y', legs: [{ ...liveSampleIdeas[0].legs[0], game: { ...liveSampleIdeas[0].legs[0].game, startsAt: '2027-01-01T00:00:00Z' } }] };
    expect(liveBetsOf([graded, later], liveGameOf, (id) => handicappers.find((h) => h.id === id))).toEqual([]);
  });
});
