/** live-games: parsing TheRundown into rows, when it is asked, paging new plays, and backoff. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  HEARTBEAT_MS, INTERVAL_MS, MAX_GAME_MS, PRE_MS, advanceByPeriod, backoff, dueGames, needsEvent, newPlays, nextWake, playsPath, rowFromEvent,
  rowFromPlays, rundown, toPlayRow, type BoardGame, type EventState, type GameRow, type RawEvent, type RawPlay, type State,
} from './live-games.ts';

const KICK = Date.parse('2026-10-09T23:00:00Z');
const board: BoardGame = { event_id: 'ev1', sport: 'NCAAF', away: 'Florida State Seminoles', home: 'Louisville Cardinals', away_abbr: 'FSU', home_abbr: 'LOU', starts_at: '2026-10-09T23:00:00Z' };
const st = (o: Partial<EventState> = {}): EventState => ({ last_seq: 0, event_at: null, period: null, status: null, errors: 0, retry_at: null, ...o });
const iso = (t: number) => new Date(t).toISOString();

// Shapes as TheRundown returned them for FSU @ LOU (trimmed).
const event: RawEvent = {
  event_id: 'ev1',
  event_date: '2026-10-09T23:00:00Z',
  score: {
    event_status: 'STATUS_IN_PROGRESS', score_away: 7, score_home: 3, score_away_by_period: [7, 0], score_home_by_period: [3, 0],
    venue_name: 'L&N Federal Credit Union Stadium', venue_location: 'Louisville, KY', broadcast: 'ESPN', display_clock: '14:54', game_period: 2,
  },
  live_game_state: { period: 2, display_clock: '14:40', football: { down_distance_text: '2nd & 4 at FSU 31' } },
  teams_normalized: [
    { team_id: 151, name: 'Florida State', mascot: 'Seminoles', abbreviation: 'FSU', is_away: true, is_home: false },
    { team_id: 169, name: 'Louisville', mascot: 'Cardinals', abbreviation: 'LOU', is_away: false, is_home: true },
  ],
};
const play: RawPlay = {
  sequence: 2, team_id: 151, period: 1, type: 'rush',
  description: '14:59 — No Huddle-Shotgun #32 O.Kromah rush middle for 6 yards gain to the FSU31',
  scoring_play: false, score_away_after: 0, score_home_after: 0, display_clock: '14:54', occurred_at: '2026-10-09T23:06:45Z',
  participants: [{ name: 'Ousmane Kromah', role: 'rusher', team_id: 151 }],
  football: { stat_yardage: 6, start_down_distance_text: '1st & 10 at FSU 25' },
};

describe('parsing', () => {
  it('turns a play into a game_plays row with the team abbreviation', () => {
    const row = toPlayRow('ev1', play, (id) => (id === 151 ? 'FSU' : null));
    assert.deepEqual(row, {
      event_id: 'ev1', seq: 2, q: 1, clock: '14:54', team: 'FSU', type: 'rush', text: play.description, scoring: false, score_away: 0, score_home: 0,
      at: '2026-10-09T23:06:45Z', yards: 6, situation: '1st & 10 at FSU 25', players: [{ name: 'Ousmane Kromah', role: 'rusher' }],
    });
  });

  it('turns an event into a games row: board abbreviations, live clock and down & distance', () => {
    const row = rowFromEvent(event, board, null, '2026-10-09T23:30:00Z');
    assert.equal(row.away_name, 'Florida State Seminoles');
    assert.equal(row.home_abbr, 'LOU');
    assert.equal(row.status, 'STATUS_IN_PROGRESS');
    assert.deepEqual([row.score_away, row.score_home, row.period, row.clock], [7, 3, 2, '14:40']);
    assert.equal(row.situation, '2nd & 4 at FSU 31');
    assert.deepEqual(row.by_period, { away: [7, 0], home: [3, 0] });
    assert.equal(row.venue, 'L&N Federal Credit Union Stadium, Louisville, KY');
    assert.equal(row.broadcast, 'ESPN');
  });

  it('uses the display abbreviation when the board has none (Raiders are LV, not LAS)', () => {
    const ev: RawEvent = { ...event, teams_normalized: [{ team_id: 1, name: 'Las Vegas', mascot: 'Raiders', abbreviation: 'LAS', is_away: true, is_home: false }, { team_id: 2, name: 'New England', mascot: 'Patriots', abbreviation: 'NE', is_away: false, is_home: true }] };
    const row = rowFromEvent(ev, { ...board, sport: 'NFL', away_abbr: null, home_abbr: null }, null, 'now');
    assert.deepEqual([row.away_abbr, row.home_abbr], ['LV', 'NE']);
  });

  it('baseball has no clock, and period 0 (not started) is no period', () => {
    const row = rowFromEvent({ ...event, live_game_state: null, score: { ...event.score, display_clock: '0.00', game_period: 0 } }, { ...board, sport: 'MLB' }, null, 'now');
    assert.deepEqual([row.clock, row.period], [null, null]);
  });

  it('a final clears the down & distance', () => {
    const row = rowFromEvent({ ...event, score: { ...event.score, event_status: 'STATUS_FINAL' } }, board, null, 'now');
    assert.equal(row.situation, null);
  });
});

describe('between event reads', () => {
  const prev: GameRow = rowFromEvent(event, board, null, '2026-10-09T23:30:00Z');
  const p = (seq: number, q: number, a: number, h: number) => toPlayRow('ev1', { ...play, sequence: seq, period: q, score_away_after: a, score_home_after: h, display_clock: `${seq}:00` }, () => null);

  it('carries quarter scores forward from the plays', () => {
    assert.deepEqual(advanceByPeriod({ away: [7, 0], home: [3, 0] }, [7, 3], [p(10, 2, 14, 3), p(11, 2, 14, 6), p(12, 3, 21, 6)]), { away: [7, 7, 7], home: [3, 3, 0] });
  });

  it('moves score, period and clock to the newest play and drops the stale down & distance', () => {
    const row = rowFromPlays(prev, [p(10, 2, 14, 3), p(11, 3, 14, 6)], 'later');
    assert.deepEqual([row.score_away, row.score_home, row.period, row.clock, row.situation], [14, 6, 3, '11:00', null]);
    assert.equal(row.status, 'STATUS_IN_PROGRESS');
    assert.equal(rowFromPlays(prev, [], 'later'), prev);
  });
});

describe('when TheRundown is asked', () => {
  const now = KICK + 3600 * 1000;
  it('reads the event the first time, on the heartbeat, at a new period, at the end, and when the game starts', () => {
    const recent = st({ event_at: iso(now - 60 * 1000), period: 2, status: 'STATUS_IN_PROGRESS' });
    assert.equal(needsEvent(st(), now, { kickoff: KICK, newPlays: [], haveRow: false }), true);
    assert.equal(needsEvent(recent, now, { kickoff: KICK, newPlays: [], haveRow: true }), false);
    assert.equal(needsEvent(recent, now, { kickoff: KICK, newPlays: [{ period: 2, type: 'rush' }], haveRow: true }), false);
    assert.equal(needsEvent({ ...recent, event_at: iso(now - HEARTBEAT_MS) }, now, { kickoff: KICK, newPlays: [], haveRow: true }), true);
    assert.equal(needsEvent(recent, now, { kickoff: KICK, newPlays: [{ period: 3, type: 'kickoff' }], haveRow: true }), true);
    assert.equal(needsEvent(recent, now, { kickoff: KICK, newPlays: [{ period: 2, type: 'end_of_half' }], haveRow: true }), true);
    assert.equal(needsEvent({ ...recent, status: 'STATUS_SCHEDULED' }, now, { kickoff: KICK, newPlays: [{ period: 1, type: 'kickoff' }], haveRow: true }), true);
  });

  it('asks only for plays after the last stored one; outside football just the newest', () => {
    assert.equal(playsPath('ev1', 0, true), 'events/ev1/plays?limit=500');
    assert.equal(playsPath('ev1', 41, true), 'events/ev1/plays?limit=500&after_sequence=41');
    assert.equal(playsPath('ev1', 41, false), 'events/ev1/plays?limit=1&after_sequence=41');
    assert.equal(playsPath('ev1', 41, true, 600), 'events/ev1/plays?limit=500&after_sequence=41&before_sequence=600');
  });

  it('polls from 30 minutes before kickoff until final, skipping finals, backoffs and stale games', () => {
    const games: BoardGame[] = [
      { ...board, event_id: 'soon', starts_at: iso(now + PRE_MS - 1000) },
      { ...board, event_id: 'later', starts_at: iso(now + PRE_MS + 60 * 1000) },
      { ...board, event_id: 'live', starts_at: iso(now - 3600 * 1000) },
      { ...board, event_id: 'final', starts_at: iso(now - 3600 * 1000) },
      { ...board, event_id: 'stale', starts_at: iso(now - MAX_GAME_MS - 1000) },
      { ...board, event_id: 'backing-off', starts_at: iso(now - 3600 * 1000) },
    ];
    const rows = new Map([['final', { status: 'STATUS_FINAL' }]]);
    const state: State = { events: { 'backing-off': st({ errors: 1, retry_at: iso(now + 60 * 1000) }) } };
    assert.deepEqual(dueGames(games, rows, state, now).map((g) => g.event_id), ['soon', 'live']);
  });

  it('the next wake is now while something is due, else 30 minutes before the next kickoff', () => {
    const rows = new Map<string, { status: string }>();
    const later = { ...board, event_id: 'later', starts_at: iso(now + 5 * 3600 * 1000) };
    assert.equal(nextWake([later], rows, { events: {} }, now), Math.floor((now + 5 * 3600 * 1000 - PRE_MS) / 1000));
    assert.equal(nextWake([later, { ...board, starts_at: iso(now - 600 * 1000) }], rows, { events: {} }, now), Math.floor(now / 1000));
    rows.set('ev1', { status: 'STATUS_FINAL' });
    assert.equal(nextWake([{ ...board, starts_at: iso(now - 600 * 1000) }], rows, { events: {} }, now), Math.floor((now + 6 * 3600 * 1000) / 1000));
  });
});

describe('paging and backoff', () => {
  it('pages back when 500 or more plays came in since the last poll, and keeps only new ones', async () => {
    const asked: string[] = [];
    const mk = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ ...play, sequence: from + i }));
    const get = async <T,>(path: string) => {
      asked.push(path);
      return { plays: path.includes('before_sequence=600') ? mk(100, 599) : mk(600, 1099) } as T;
    };
    const plays = await newPlays('ev1', 450, true, get);
    assert.deepEqual(asked, ['events/ev1/plays?limit=500&after_sequence=450', 'events/ev1/plays?limit=500&after_sequence=450&before_sequence=600']);
    assert.equal(plays[0].sequence, 451);
    assert.equal(plays.at(-1)!.sequence, 1099);
    assert.equal(plays.length, 1099 - 450);
  });

  it('backs off 2, 4, 8 … minutes, at most 30', () => {
    const now = KICK;
    let s = st();
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      s = backoff(s, now);
      waits.push((Date.parse(s.retry_at!) - now) / 60000);
    }
    assert.deepEqual(waits, [2, 4, 8, 16, 30, 30]);
    assert.equal(INTERVAL_MS, 120000);
  });

  it('retries a rate-limited call, counts data points, and fails on other errors without the key', async () => {
    process.env.THERUNDOWN_API_KEY ??= 'test-key';
    const answers = [new Response('', { status: 429 }), new Response('{"plays":[]}', { status: 200, headers: { 'x-datapoints': '4' } })];
    const r = await rundown<{ plays: unknown[] }>('events/x/plays', async () => answers.shift()!, async () => {});
    assert.deepEqual(r, { body: { plays: [] }, points: 4 });
    await assert.rejects(rundown('events/x', async () => new Response('nope', { status: 500 }), async () => {}), (e: Error) => e.message === 'events/x: HTTP 500' && !e.message.includes(process.env.THERUNDOWN_API_KEY!));
  });
});
