import { describe, expect, it } from 'vitest';
import { feedFor, initialState, momentFeed, reducer, replyCount } from './store';
import { assemble } from '../live/bets';
import type { RawBets } from '../live/rows';
import sample from '../live/__fixtures__/bets.sample.json';
import { gameKey, gamesOf } from '../domain/derive';
import { shortName, teamShort } from '../domain/format';

const live = assemble(sample as unknown as RawBets);
const seeded = () => reducer(initialState(), { type: 'seed', me: 'user_1', episodes: live.episodes, moments: live.moments, ideas: live.ideas });

describe('store on live data', () => {
  it('seed drops every fixture: sample takes, replies, alerts and the replay', () => {
    const s = seeded();
    expect(s.data).toBe('live');
    expect(s.me).toBe('user_1');
    expect(s.ideas.map((i) => i.id)).toEqual(live.ideas.map((i) => i.id));
    expect([s.takes, s.replies, s.notices, s.people]).toEqual([[], [], [], []]);
    expect(s.live).toBeNull();
  });

  it('the feed is the real moments, one show together, latest moment first', () => {
    const s = seeded();
    const items = feedFor(s);
    expect(items.every((i) => i.kind === 'moment')).toBe(true);
    expect(items.length).toBe(live.moments.filter((m) => m.ideaIds.length).length);
    const ms = items.map((i) => live.moments.find((m) => i.kind === 'moment' && m.id === i.momentId)!);
    // Within an episode, offsets go down.
    for (let k = 1; k < ms.length; k++) {
      const [a, b] = [ms[k - 1].source, ms[k].source];
      if (a.kind === 'youtube' && b.kind === 'youtube' && a.episodeId === b.episodeId) expect(a.t).toBeGreaterThanOrEqual(b.t);
    }
  });

  it('votes and takes are authored by the real viewer id', () => {
    let s = seeded();
    const id = s.ideas[0].id;
    s = reducer(s, { type: 'vote', ideaId: id, vote: 'tail' });
    expect(s.takes[0]).toMatchObject({ authorId: 'user_1', action: 'tail', private: true });
    // A bare vote is private: it doesn't go in the feed.
    expect(feedFor(s).some((i) => i.kind === 'take')).toBe(false);
    s = reducer(s, { type: 'postTake', ideaId: id, text: 'Love it' });
    expect(feedFor(s)[0]).toMatchObject({ kind: 'take' });
  });

  it('a loaded thread replaces the optimistic one, and its vote wins', () => {
    let s = seeded();
    const id = s.ideas[0].id;
    s = reducer(s, { type: 'vote', ideaId: id, vote: 'tail' });
    s = reducer(s, {
      type: 'thread',
      ideaId: id,
      thread: {
        takes: [{ id: 'real-take', ideaId: id, authorId: 'user_1', action: 'fade', postedAt: '2026-10-09T12:00:00Z', reactions: { '🔥': 2 } }],
        replies: [{ id: 'r1', parent: { kind: 'take', id: 'real-take' }, authorId: 'user_2', text: 'nah', postedAt: '2026-10-09T12:01:00Z', reactions: {} }],
        people: [{ id: 'user_2', kind: 'user', name: 'Two', handle: 'two', hue: '#000' }],
      },
    });
    expect(s.takes.filter((t) => t.ideaId === id).map((t) => t.id)).toEqual(['real-take']);
    expect(s.ideas.find((i) => i.id === id)!.myVote).toBe('fade');
    expect(replyCount(s, { kind: 'take', id: 'real-take' })).toBe(1);
    expect(s.people.map((p) => p.id)).toEqual(['user_2']);
  });

  it('counts come from the server', () => {
    let s = seeded();
    const id = s.ideas[0].id;
    s = reducer(s, { type: 'ideaCounts', ideaId: id, counts: { tails: 7, fades: 2, comments: 3 } });
    expect(s.ideas.find((i) => i.id === id)).toMatchObject({ tails: 7, fades: 2, comments: 3 });
  });

  it('moment comment counts: bulk numbers until the thread is opened', () => {
    let s = seeded();
    const m = s.moments[0].id;
    s = reducer(s, { type: 'momentReplies', counts: { [m]: 4 } });
    expect(replyCount(s, { kind: 'moment', id: m })).toBe(4);
    s = reducer(s, { type: 'thread', momentId: m, thread: { takes: [], replies: [], people: [], momentReactions: { '🔒': 1 } } });
    expect(replyCount(s, { kind: 'moment', id: m })).toBe(0);
    expect(s.momentReactions[m]).toEqual({ '🔒': 1 });
  });

  it('reset does nothing to real rows; a reload keeps ideas loaded on their own', () => {
    const s = seeded();
    expect(reducer(s, { type: 'reset' })).toBe(s);
    const extra = { ...live.ideas[0], id: 'extra-idea' };
    const withExtra = reducer(s, { type: 'addDetail', episode: null, moment: live.moments[0], ideas: [extra] });
    const reloaded = reducer(withExtra, { type: 'seed', me: 'user_1', episodes: live.episodes, moments: live.moments, ideas: live.ideas });
    expect(reloaded.ideas.some((i) => i.id === 'extra-idea')).toBe(true);
  });

  it('more posts update in place and go after the rest; never onto fixtures', () => {
    const s = seeded();
    const older = { ...live.moments[0], id: 'older-moment' };
    const changed = { ...live.ideas[0], result: 'won' as const };
    const more = reducer(s, { type: 'more', episodes: [], moments: [older, live.moments[0]], ideas: [changed] });
    expect(more.moments.map((m) => m.id)).toEqual([...s.moments.map((m) => m.id), 'older-moment']);
    expect(more.ideas.map((i) => i.id)).toEqual(s.ideas.map((i) => i.id));
    expect(more.ideas[0].result).toBe('won');
    const fixtures = initialState();
    expect(reducer(fixtures, { type: 'more', episodes: [], moments: [older], ideas: [] })).toBe(fixtures);
  });

  it('momentFeed leaves out moments with no ideas', () => {
    const empty = { ...live.moments[0], id: 'empty', ideaIds: [] };
    expect(momentFeed([empty], live.episodes)).toEqual([]);
  });
});

describe('games and names', () => {
  it('gameKey tells a baseball series apart, and NFL from MLB', () => {
    const base = { sport: 'MLB' as const, away: 'Philadelphia Phillies', home: 'Atlanta Braves', awayAbbr: 'PHI', homeAbbr: 'ATL', startsAt: '2026-09-29T18:00:00Z' };
    expect(gameKey(base)).toBe('mlb-phi-atl-202609291800');
    expect(gameKey({ ...base, startsAt: '2026-09-30T18:00:00Z' })).not.toBe(gameKey(base));
    expect(gameKey({ ...base, sport: 'NFL' })).not.toBe(gameKey(base));
    expect(gamesOf(live.ideas).size).toBeGreaterThan(0);
  });

  it('teamShort: mascots for pros, schools for college', () => {
    expect(teamShort('Tampa Bay Buccaneers', 'NFL')).toBe('Buccaneers');
    expect(teamShort('Boston Red Sox', 'MLB')).toBe('Red Sox');
    expect(teamShort('San Francisco 49ers', 'NFL')).toBe('49ers');
    expect(teamShort('Ohio State Buckeyes', 'NCAAF')).toBe('Ohio State');
    expect(teamShort('Notre Dame Fighting Irish', 'NCAAF')).toBe('Notre Dame');
    expect(teamShort('North Carolina Tar Heels', 'NCAAF')).toBe('North Carolina');
    expect(teamShort('Miami (FL) Hurricanes', 'NCAAF')).toBe('Miami (FL)');
    expect(teamShort('Michigan Wolverines', 'NCAAF')).toBe('Michigan');
    expect(teamShort('Ravens')).toBe('Ravens');
  });

  it('shortName', () => {
    expect(shortName('Nick Kostos')).toBe('Nick');
    expect(shortName('All In Sports')).toBe('All In');
  });
});
