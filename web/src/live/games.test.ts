/**
 * Live games on recorded real rows (live/__fixtures__/games.sample.json: `games` and
 * `game_plays` as `pnpm live-games` wrote them from TheRundown, Oct 9 2026 — public
 * sports data). The TB @ DAL rows must give the Game screen exactly what the saved
 * fixture does: same score, quarters and bet tracking.
 */
import { describe, expect, it } from 'vitest';
import sample from './__fixtures__/games.sample.json';
import { feedFromRows, liveChip, mergeRows, rowFor, rowToPlay, watchResume, type GamePlayRow, type GameRow } from './games';
import { stateAt, trackIdea } from '../domain/game';
import { gameFeeds } from '../fixtures/games';
import { gamesOf } from '../domain/derive';
import { realConfirmed } from './sampleData';
import type { Game } from '../domain/types';

const games = sample.games as GameRow[];
const plays = sample.plays as Record<string, GamePlayRow[]>;
const row = (abbr: string) => games.find((g) => g.away_abbr === abbr)!;
const tbDal = row('TB');
const fixture = gameFeeds['tb-dal-2026-10-08'];

describe('feedFromRows', () => {
  const feed = feedFromRows(tbDal, plays[tbDal.rundown_event_id]);

  it('gives the same plays as the saved fixture', () => {
    expect(feed.plays).toHaveLength(fixture.plays.length);
    expect(feed.plays.map((p) => [p.seq, p.q, p.type, p.score, p.team])).toEqual(fixture.plays.map((p) => [p.seq, p.q, p.type, p.score, p.team]));
    expect(rowToPlay(plays[tbDal.rundown_event_id][0])).toEqual(fixture.plays[0]);
  });

  it('gives the same game state as the saved fixture', () => {
    const live = stateAt(feed);
    const saved = stateAt(fixture);
    expect(live.phase).toBe('final');
    expect(live.score).toEqual(saved.score);
    expect(live.byPeriod).toEqual(saved.byPeriod);
  });

  it('tracks the real bets on it exactly as the fixture does', () => {
    const on = [...gamesOf(realConfirmed).values()].find((g) => g.game.awayAbbr === 'TB' && g.game.homeAbbr === 'DAL')!;
    const f = feedFromRows(tbDal, plays[tbDal.rundown_event_id], on.game);
    for (const i of on.ideas) expect(trackIdea(i, f, stateAt(f))).toEqual(trackIdea(i, fixture, stateAt(fixture)));
    expect(on.ideas.length).toBeGreaterThan(0);
  });

  it('a live row is the authority over the plays: score, period, clock, down & distance', () => {
    const r: GameRow = { ...tbDal, status: 'STATUS_IN_PROGRESS', score_away: 10, score_home: 7, period: 2, clock: '1:12', situation: '3rd & 2 at DAL 40', by_period: { away: [0, 10], home: [7, 0] } };
    const firstHalf = plays[tbDal.rundown_event_id].filter((p) => p.q <= 2);
    const g = stateAt(feedFromRows(r, firstHalf));
    expect(g.phase).toBe('live');
    expect(g.score).toEqual({ away: 10, home: 7 });
    expect([g.quarter, g.clock, g.last?.situation]).toEqual([2, '1:12', '3rd & 2 at DAL 40']);
    expect(g.byPeriod).toEqual({ away: [0, 10], home: [7, 0] });
  });

  it('baseball: score and innings from the row, no plays needed', () => {
    const cle = row('CLE');
    const g = stateAt(feedFromRows(cle, []));
    expect(g.phase).toBe('final');
    expect(g.score).toEqual({ away: 9, home: 5 });
    expect(g.byPeriod.away).toHaveLength(9);
    // A partial play row outside football is never shown as a play-by-play.
    expect(feedFromRows(cle, plays[tbDal.rundown_event_id].slice(0, 1)).plays).toEqual([]);
  });

  it('pre-game: a scheduled row with no plays', () => {
    const g = stateAt(feedFromRows(row('UGA'), []));
    expect(g.phase).toBe('pre');
  });
});

describe('matching rows to the Board', () => {
  const game: Game = { sport: 'NFL', away: 'Tampa Bay Buccaneers', home: 'Dallas Cowboys', awayAbbr: 'TB', homeAbbr: 'DAL', startsAt: '2026-10-09T00:15:00Z' };
  it('same sport and teams, the nearest kickoff within 6 hours', () => {
    expect(rowFor(game, games)?.rundown_event_id).toBe(tbDal.rundown_event_id);
    expect(rowFor({ ...game, startsAt: '2026-10-09T05:00:00Z' }, games)?.rundown_event_id).toBe(tbDal.rundown_event_id);
    expect(rowFor({ ...game, startsAt: '2026-10-10T00:15:00Z' }, games)).toBeUndefined();
    expect(rowFor({ ...game, sport: 'NCAAF' }, games)).toBeUndefined();
  });

  it('chips: live with period and clock, final, nothing before kickoff', () => {
    expect(liveChip(tbDal)).toEqual({ kind: 'final', label: 'Final', score: 'TB 24–16 DAL' });
    expect(liveChip({ ...tbDal, status: 'STATUS_IN_PROGRESS', period: 3, clock: '7:12' })).toEqual({ kind: 'live', label: 'Q3 7:12', score: 'TB 24–16 DAL' });
    expect(liveChip({ ...tbDal, status: 'STATUS_HALFTIME' })?.label).toBe('Half');
    expect(liveChip({ ...row('CLE'), status: 'STATUS_IN_PROGRESS', period: 7 })?.label).toBe('Inn 7');
    expect(liveChip(row('UGA'))).toBeNull();
    expect(liveChip(undefined)).toBeNull();
  });

  it('merging keeps a newer Realtime row over an older fetched one', () => {
    const newer = { ...tbDal, score_away: 31, updated_at: '2026-10-10T00:00:00Z' };
    const older = (a: GameRow, b: GameRow) => Date.parse(a.updated_at) < Date.parse(b.updated_at);
    expect(mergeRows([newer], [tbDal], (r) => r.rundown_event_id, older)[0].score_away).toBe(31);
    expect(mergeRows([tbDal], [newer], (r) => r.rundown_event_id, older)[0].score_away).toBe(31);
  });
});

describe('watchResume (a phone pauses Realtime in the background and never replays what it missed)', () => {
  const setup = () => {
    const doc = Object.assign(new EventTarget(), { hidden: true });
    const win = new EventTarget();
    let bumps = 0;
    const stop = watchResume(doc as unknown as Document, win as unknown as Window, () => bumps++);
    return { doc, win, stop, bumps: () => bumps };
  };
  it('refetches when the app is visible again, not when it hides', () => {
    const t = setup();
    t.doc.dispatchEvent(new Event('visibilitychange'));
    expect(t.bumps()).toBe(0);
    t.doc.hidden = false;
    t.doc.dispatchEvent(new Event('visibilitychange'));
    expect(t.bumps()).toBe(1);
  });
  it('refetches when the network returns and when the page comes back from the back/forward cache', () => {
    const t = setup();
    t.win.dispatchEvent(new Event('online'));
    t.win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
    t.win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(t.bumps()).toBe(2);
  });
  it('stops listening on cleanup', () => {
    const t = setup();
    t.stop();
    t.doc.hidden = false;
    t.doc.dispatchEvent(new Event('visibilitychange'));
    t.win.dispatchEvent(new Event('online'));
    expect(t.bumps()).toBe(0);
  });
});
