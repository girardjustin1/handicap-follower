import { describe, expect, it } from 'vitest';
import { minutesAt, raceOf, raceSide } from './race';
import { stateAt, type GameFeed } from './game';
import { gameFeeds, ideaById } from '../fixtures';
import { hurts150, phiJaxFeed } from '../fixtures/propTrack';
import type { Leg } from './types';

const tbDal = gameFeeds['tb-dal-2026-10-08'];
const legOf = (id: string) => ideaById(id).legs[0];
const TB_DAL = legOf('i-ferguson').game;
const at = (feed: GameFeed, n: number): GameFeed => ({ ...feed, plays: feed.plays.slice(0, n), status: 'STATUS_IN_PROGRESS', live: undefined });

describe('bet tracker (race)', () => {
  it('game clock → minutes, with OT', () => {
    expect(minutesAt(1, '15:00')).toBe(0);
    expect(minutesAt(2, '0:00')).toBe(30);
    expect(minutesAt(3, '7:30')).toBe(37.5);
    expect(minutesAt(5, '5:00')).toBe(65);
  });

  it('Hurts 150+ pass yds (real): cleared in Q3 at 4:34, tail wins, can’t un-hit', () => {
    const r = raceOf(hurts150.legs[0], 'player_prop', stateAt(phiJaxFeed))!;
    expect(r.title).toBe('Hurts pass yds');
    expect(r.lineLabel).toBe('150+');
    expect(r.cleared).toEqual({ q: 3, clock: '4:34' });
    expect(r.track.status).toBe('won');
    expect(r.value).toBeGreaterThanOrEqual(186);
    expect(raceSide(r)).toEqual({ who: 'tail', text: 'Tail wins' });
    // Every point steps up from the one before (a counting stat), from kickoff.
    expect(r.points[0]).toEqual({ t: 0, v: 0, td: false });
  });

  it('Hurts at halftime: behind, fade ahead, on pace', () => {
    const half = phiJaxFeed.plays.findIndex((p) => p.q === 3);
    const r = raceOf(hurts150.legs[0], 'player_prop', stateAt(at(phiJaxFeed, half)))!;
    expect(r.value).toBe(122);
    expect(r.track.status).toBe('behind');
    expect(raceSide(r).who).toBe('fade');
    expect(r.cleared).toBeNull();
    expect(r.pace).toBeGreaterThan(150);
  });

  it('Ferguson Over 27.5 rec yds (real, final): 19, lost', () => {
    const r = raceOf(legOf('i-ferguson'), 'player_prop', stateAt(tbDal))!;
    expect([r.value, r.line, r.tailWins, r.lineLabel]).toEqual([19, 27.5, 'above', 'Over 27.5']);
    expect(r.track.status).toBe('lost');
    expect(r.phase).toBe('final');
  });

  it('Cowboys −8.5 (real, final): margin line at +8.5, lost by 8', () => {
    const r = raceOf(legOf('i-dallas-lean'), 'spread', stateAt(tbDal))!;
    expect([r.title, r.line, r.signed, r.value]).toEqual(['Cowboys margin', 8.5, true, -8]);
    expect(r.track.status).toBe('lost');
  });

  it('Buccaneers +10 (real, final): covered', () => {
    const leg: Leg = { game: TB_DAL, selection: 'Buccaneers +10', statedLine: 10 };
    const r = raceOf(leg, 'spread', stateAt(tbDal))!;
    expect([r.line, r.value, r.track.status]).toEqual([-10, 8, 'won']);
  });

  it('an under: the tail wins below the line', () => {
    const leg: Leg = { game: TB_DAL, selection: 'Under 47.5', statedLine: 47.5 };
    const r = raceOf(leg, 'total', stateAt(tbDal))!;
    expect(r.tailWins).toBe('below');
    expect(r.title).toBe('Total points');
  });

  it('anytime TD: line at 0.5, no touchdown = lost', () => {
    const r = raceOf(legOf('i-tucker'), 'anytime_td', stateAt(tbDal))!;
    expect([r.lineLabel, r.line, r.value, r.track.status]).toEqual(['Anytime TD', 0.5, 0, 'lost']);
  });

  it('no line said and the books split (−3 / −2.5): drawn at the most common, labelled with both', () => {
    const leg: Leg = { game: TB_DAL, selection: 'Buccaneers', statedLine: null };
    const r = raceOf(leg, 'spread', stateAt(tbDal), [10, 9.5, 10])!;
    expect([r.line, r.lineLabel]).toEqual([-10, 'Buccaneers +9.5/+10']);
    expect(r.track.status).toBe('won'); // won by 8: covers at both
  });

  it('nothing to draw: other sports, no line at all', () => {
    expect(raceOf({ ...hurts150.legs[0], game: { ...hurts150.legs[0].game, sport: 'MLB' } }, 'player_prop', stateAt(phiJaxFeed))).toBeNull();
    expect(raceOf({ game: TB_DAL, selection: 'Buccaneers', statedLine: null }, 'spread', stateAt(tbDal), [])).toBeNull();
  });
});

describe('a final game with unnamed participants (PHI @ JAX: 17 plays list one)', () => {
  const final = stateAt({ ...phiJaxFeed, status: 'STATUS_FINAL', live: undefined });
  it('tracks every prop on it without crashing — the Game page used to go blank', () => {
    for (const selection of ['Jalen Hurts 150+ Passing Yards', 'Will Shipley Under 36.5 Rushing Yards', 'Chris Rodriguez 30+ Rushing Yards', 'Bhayshul Tuten 50+ Rushing Yards']) {
      expect(() => raceOf({ ...hurts150.legs[0], selection, statedLine: null }, 'player_prop', final)).not.toThrow();
    }
    expect(raceOf(hurts150.legs[0], 'player_prop', final)?.track.status).toBe('won');
  });
});
