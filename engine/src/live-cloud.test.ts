/**
 * The cloud poller and the Mac backup: the shared pass against a fake database, the lease
 * (never two pollers at once), the heartbeat / backoff decisions, and the 2-minute
 * interval kept in one place (live-core.ts) and matched by the cron job, launchd and the gate.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import * as core from '../../supabase/functions/_shared/live-core.ts';
import {
  CLOUD_HEALTHY_MS, CRON_SCHEDULE, LIVE_HOLD_MS, LIVE_INTERVAL_MS, REPUBLISH_MIN_COPIES, RUN_CAP_MS, backupDecision, dropCopies, passOk, poll, toPlayRow,
  type Db, type Get, type Holder, type PlayRow, type PollerRow, type RawEvent, type RawPlay, type StateRow,
} from './live-games.ts';
import * as engine from './live-games.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const KICK = Date.parse('2026-10-10T19:00:00Z');
const iso = (t: number) => new Date(t).toISOString();

// ---- a fake PostgREST: the tables and lease RPCs the pass uses ---------------------

interface Lease { holder: Holder | null; run_id: string | null; lease_until: number | null; run_until: number | null; heartbeat_at: number | null; mac_heartbeat_at: number | null; cloud_waiting_at: number | null; next_wake: string | null }

type StoredPlay = Partial<PlayRow> & { event_id: string; seq: number };
function fakeDb(clock: { now: number }, seed: { legs?: object[]; games?: object[]; state?: StateRow[]; plays?: StoredPlay[] } = {}) {
  const t = {
    legs: seed.legs ?? [],
    games: new Map<string, Record<string, unknown>>((seed.games ?? []).map((g) => [(g as { rundown_event_id: string }).rundown_event_id, g as Record<string, unknown>])),
    state: new Map<string, StateRow>((seed.state ?? []).map((s) => [s.event_id, s])),
    plays: new Map<string, StoredPlay>((seed.plays ?? []).map((p) => [`${p.event_id}:${p.seq}`, p])),
    lease: { holder: null, run_id: null, lease_until: null, run_until: null, heartbeat_at: null, mac_heartbeat_at: null, cloud_waiting_at: null, next_wake: null } as Lease,
    calls: [] as string[],
    /** game_plays seqs written, in order. */
    writes: [] as number[],
  };
  const inList = (path: string, col: string) => (new RegExp(`${col}=in\\.\\(([^)]*)\\)`).exec(path)?.[1] ?? '').split(',').filter(Boolean);
  const page = <T,>(path: string, rows: T[]) => (/offset=(\d+)/.exec(path)?.[1] === '0' || !/offset=/.test(path) ? rows : []);
  const db: Db = async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    t.calls.push(`${method} ${path.split('?')[0]}`);
    const now = clock.now;
    if (method === 'GET' && path.startsWith('bet_legs')) return page(path, t.legs) as T;
    if (method === 'GET' && path.startsWith('games')) return page(path, inList(path, 'rundown_event_id').map((id) => t.games.get(id)).filter(Boolean)) as T;
    if (method === 'GET' && path.startsWith('live_game_state')) return page(path, inList(path, 'event_id').map((id) => t.state.get(id)).filter(Boolean)) as T;
    if (method === 'GET' && path.startsWith('game_plays')) {
      const id = /event_id=eq\.([^&]+)/.exec(path)![1];
      const mine = [...t.plays.values()].filter((p) => p.event_id === id).sort((a, b) => a.seq - b.seq);
      if (path.includes('select=q,clock,team,type,text')) {
        return page(path, mine.map((p) => ({ q: p.q, clock: p.clock ?? null, team: p.team ?? null, type: p.type, text: p.text ?? '' }))) as T;
      }
      const top = mine.at(-1);
      return (top ? [{ seq: top.seq }] : []) as T;
    }
    if (method === 'POST' && path.startsWith('games')) { for (const r of body as { rundown_event_id: string }[]) t.games.set(r.rundown_event_id, r as Record<string, unknown>); return null as T; }
    if (method === 'POST' && path.startsWith('game_plays')) { t.writes.push(...(body as StoredPlay[]).map((r) => r.seq)); for (const r of body as StoredPlay[]) t.plays.set(`${r.event_id}:${r.seq}`, r); return null as T; }
    if (method === 'POST' && path.startsWith('live_game_state')) { for (const r of body as StateRow[]) t.state.set(r.event_id, r); return null as T; }
    if (method === 'DELETE' && path.startsWith('live_game_state')) return null as T;
    // The SQL of live_poll_claim / live_poll_release (supabase/migrations/…_cloud_live_scores.sql).
    const L = t.lease;
    if (path === 'rpc/live_poll_claim') {
      const { p_holder, p_run_id, p_run_seconds } = body as { p_holder: Holder; p_run_id: string; p_run_seconds: number };
      const free = L.lease_until === null || L.lease_until <= now || (L.holder === p_holder && (L.run_until === null || L.run_until <= now));
      if (free) Object.assign(L, { holder: p_holder, run_id: p_run_id, lease_until: now + p_run_seconds * 1000, run_until: now + p_run_seconds * 1000 });
      else if (p_holder === 'cloud' && L.holder === 'mac') L.cloud_waiting_at = now;
      return { claimed: free, holder: L.holder, lease_until: L.lease_until && iso(L.lease_until), heartbeat_at: L.heartbeat_at && iso(L.heartbeat_at) } as T;
    }
    if (path === 'rpc/live_poll_release') {
      const { p_run_id, p_hold_seconds, p_ok, p_next_wake } = body as { p_run_id: string; p_hold_seconds: number; p_ok: boolean; p_next_wake: string | null };
      if (L.run_id !== p_run_id) return null as T;
      L.lease_until = now + p_hold_seconds * 1000;
      L.run_until = null;
      if (p_ok && L.holder === 'cloud') L.heartbeat_at = now;
      if (p_ok && L.holder === 'mac') L.mac_heartbeat_at = now;
      if (L.holder === 'cloud') L.cloud_waiting_at = null;
      L.next_wake = p_next_wake ?? L.next_wake;
      return null as T;
    }
    throw new Error(`fake db: unexpected ${method} ${path}`);
  };
  const row = (): PollerRow => ({
    holder: t.lease.holder, lease_until: t.lease.lease_until && iso(t.lease.lease_until), run_until: t.lease.run_until && iso(t.lease.run_until),
    heartbeat_at: t.lease.heartbeat_at && iso(t.lease.heartbeat_at), mac_heartbeat_at: t.lease.mac_heartbeat_at && iso(t.lease.mac_heartbeat_at),
    cloud_waiting_at: t.lease.cloud_waiting_at && iso(t.lease.cloud_waiting_at), next_wake: t.lease.next_wake,
  });
  return { db, t, row };
}

/** A fake TheRundown that records every path and bills like the real one. */
function fakeRundown(plays: RawPlay[] = [], event?: RawEvent) {
  const paths: string[] = [];
  const get: Get = async <T,>(path: string) => {
    paths.push(path);
    if (path.includes('/plays')) {
      const after = Number(/after_sequence=(\d+)/.exec(path)?.[1] ?? 0);
      const body = { plays: plays.filter((p) => p.sequence > after) };
      return { body: body as T, points: body.plays.length };
    }
    const ev = event ?? { event_id: 'ev1', event_date: iso(KICK), score: { event_status: 'STATUS_IN_PROGRESS', score_away: 7, score_home: 0, game_period: 1 }, teams_normalized: [] };
    return { body: { events: [ev] } as T, points: 3 };
  };
  return { get, paths, points: () => paths.reduce((n, p) => n + (p.includes('/plays') ? plays.filter((x) => x.sequence > Number(/after_sequence=(\d+)/.exec(p)?.[1] ?? 0)).length : 3), 0) };
}

const leg = { sport: 'NCAAF', away: 'Florida State', home: 'Louisville', away_abbr: 'FSU', home_abbr: 'LOU', starts_at: iso(KICK), rundown_event_id: 'ev1' };
const runIds = (() => { let n = 0; return () => `run-${++n}`; })();

// ---- one place for the interval ----------------------------------------------------

describe('the 2-minute interval, in one place', () => {
  it('is two minutes, and the pg_cron job in the migration uses exactly that schedule', () => {
    assert.equal(LIVE_INTERVAL_MS, 120000);
    assert.equal(CRON_SCHEDULE, '*/2 * * * *');
    const sql = read('../../supabase/migrations/20261010180000_cloud_live_scores.sql');
    const m = /cron\.schedule\(\s*'live-games',\s*'([^']+)'/.exec(sql);
    assert.ok(m, 'the migration schedules the live-games cron job');
    assert.equal(m![1], CRON_SCHEDULE);
  });

  it('launchd runs the Mac backup on the same interval, and the gate uses the same numbers', async () => {
    const plist = read('../launchd/com.roar.live-games.plist');
    assert.equal(Number(/<key>StartInterval<\/key><integer>(\d+)<\/integer>/.exec(plist)![1]) * 1000, LIVE_INTERVAL_MS);
    const gate = await import('../launchd/live-games-gate.mjs');
    assert.equal(gate.LIVE_INTERVAL_MS, LIVE_INTERVAL_MS);
    assert.equal(gate.CLOUD_HEALTHY_MS, CLOUD_HEALTHY_MS);
    assert.equal(gate.LIVE_HOLD_MS, LIVE_HOLD_MS);
    assert.equal(gate.MAC_RUN_CAP_MS, RUN_CAP_MS.mac);
  });

  it('the cloud counts as healthy for longer than one interval plus a margin (5 minutes)', () => {
    assert.equal(CLOUD_HEALTHY_MS, 5 * 60 * 1000);
    assert.ok(CLOUD_HEALTHY_MS >= LIVE_INTERVAL_MS + 60 * 1000);
  });

  it('the engine and the Edge Function run the same code: one shared module', () => {
    assert.equal(engine.pass, core.pass);
    assert.equal(engine.poll, core.poll);
    assert.match(read('../../supabase/functions/live-games/handler.ts'), /from "\.\.\/_shared\/live-core\.ts"/);
    assert.match(read('../../supabase/functions/live-games/index.ts'), /from "\.\.\/_shared\/live-core\.ts"/);
  });
});

// ---- the Mac backup's decision -----------------------------------------------------

describe('the Mac backup: poll only when the cloud has gone quiet', () => {
  const now = KICK;
  const r = (o: Partial<PollerRow>): PollerRow => ({ holder: null, lease_until: null, run_until: null, heartbeat_at: null, mac_heartbeat_at: null, cloud_waiting_at: null, next_wake: null, ...o });

  it('skips while the cloud had a successful pass in the last 5 minutes', () => {
    assert.deepEqual(backupDecision(r({ heartbeat_at: iso(now - 30_000) }), now), { poll: false, reason: 'cloud poller healthy (last pass 30 s ago)' });
    assert.equal(backupDecision(r({ heartbeat_at: iso(now - CLOUD_HEALTHY_MS + 1000) }), now).poll, false);
  });

  it('polls once the cloud has been quiet for 5 minutes, or has never passed', () => {
    assert.deepEqual(backupDecision(r({ heartbeat_at: iso(now - CLOUD_HEALTHY_MS) }), now), { poll: true, reason: 'cloud poller quiet for 300 s: polling' });
    assert.equal(backupDecision(r({}), now).poll, true);
    assert.equal(backupDecision(null, now).poll, true);
  });

  it('stands aside when the cloud is back and found the Mac holding the lease', () => {
    const back = r({ holder: 'mac', heartbeat_at: iso(now - 20 * 60_000), cloud_waiting_at: iso(now - 60_000) });
    assert.equal(backupDecision(back, now).poll, false);
    // …but not for ever: a cloud that waited once and then went away again.
    assert.equal(backupDecision({ ...back, cloud_waiting_at: iso(now - LIVE_INTERVAL_MS - LIVE_HOLD_MS) }, now).poll, true);
  });

  it('a pass is a success unless every game it polled failed', () => {
    assert.equal(passOk(0, 0), true);
    assert.equal(passOk(3, 2), true);
    assert.equal(passOk(2, 2), false);
  });
});

// ---- the pass and the lease, against the fake database ------------------------------

describe('one cloud pass', () => {
  it('nothing live or within 30 minutes of kickoff: no TheRundown call, and the heartbeat moves', async () => {
    const clock = { now: KICK - 31 * 60_000 };
    const { db, row } = fakeDb(clock, { legs: [leg] });
    const rd = fakeRundown();
    const out = await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.equal(out.ran && 'summary' in out && out.summary.polled, 0);
    assert.deepEqual(rd.paths, []);
    assert.equal(row().heartbeat_at, iso(clock.now));
    assert.equal(row().next_wake, iso(KICK - 30 * 60_000));
  });

  it('a live game: plays after the stored sequence, state saved in the database, the next pass picks up from there', async () => {
    const clock = { now: KICK + 20 * 60_000 };
    const plays: RawPlay[] = [1, 2, 3].map((s) => ({ sequence: s, period: 1, type: 'rush', description: `rush ${s}`, score_away_after: 0, score_home_after: 0 }));
    const { db, t } = fakeDb(clock, { legs: [leg] });
    const rd = fakeRundown(plays);
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.deepEqual(rd.paths, ['events/ev1/plays?limit=500', 'events/ev1?affiliate_ids=0']);
    assert.equal(t.state.get('ev1')!.last_seq, 3);
    assert.equal(t.plays.size, 3);
    plays.push({ sequence: 4, period: 1, type: 'pass', description: 'pass 4, touchdown', score_away_after: 7, score_home_after: 0 });
    clock.now += LIVE_INTERVAL_MS;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    // Only the new play is asked for (and billed); no event read inside the 10-minute heartbeat.
    assert.deepEqual(rd.paths.slice(2), ['events/ev1/plays?limit=500&after_sequence=3']);
    assert.equal(t.state.get('ev1')!.last_seq, 4);
    assert.equal((t.games.get('ev1') as { score_away: number }).score_away, 7);
  });

  it('a failed call backs that game off in the shared state: the Mac would wait too', async () => {
    const clock = { now: KICK + 20 * 60_000 };
    const { db, t, row } = fakeDb(clock, { legs: [leg] });
    const failing: Get = async () => { throw new Error('events/ev1/plays: HTTP 503'); };
    const out = await poll(db, failing, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.equal(out.ran && out.ok, false);
    assert.equal(t.state.get('ev1')!.errors, 1);
    assert.equal(t.state.get('ev1')!.retry_at, iso(clock.now + LIVE_INTERVAL_MS));
    assert.equal(row().heartbeat_at, null, 'every polled game failed: no heartbeat, so the Mac takes over');
  });

  it('without the TheRundown key: nothing polled, nothing backed off, no heartbeat', async () => {
    const clock = { now: KICK + 20 * 60_000 };
    const { db, t, row } = fakeDb(clock, { legs: [leg] });
    const rd = fakeRundown();
    const out = await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: false, now: clock.now });
    assert.ok(out.ran && 'error' in out && /THERUNDOWN_API_KEY/.test(out.error));
    assert.deepEqual(rd.paths, []);
    assert.equal(t.state.size, 0);
    assert.equal(row().heartbeat_at, null);
    // And with nothing due a keyless pass still gives no heartbeat.
    clock.now = KICK - 2 * 3600_000;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: false, now: clock.now });
    assert.equal(row().heartbeat_at, null);
  });

  it('a final is not polled again; forced, it gets the event read only (3 points), never its plays', async () => {
    const clock = { now: KICK + 5 * 3600_000 };
    const game = { rundown_event_id: 'ev1', sport: 'NCAAF', status: 'STATUS_FINAL', away_abbr: 'FSU', home_abbr: 'LOU', score_away: 20, score_home: 44, by_period: { away: [], home: [] } };
    const { db, t } = fakeDb(clock, { legs: [leg], games: [game], plays: [{ event_id: 'ev1', seq: 172 }] });
    const rd = fakeRundown();
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, only: 'ev1', now: clock.now });
    assert.deepEqual(rd.paths, []);
    clock.now += LIVE_INTERVAL_MS;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, only: 'ev1', force: true, now: clock.now });
    // Lost state rebuilt from the newest stored play; no plays call (TheRundown may have republished it).
    assert.deepEqual(rd.paths, ['events/ev1?affiliate_ids=0']);
    assert.equal(t.state.get('ev1')!.last_seq, 172);
    assert.deepEqual(t.writes, []);
  });
});

describe('the lease: the two pollers never poll at once', () => {
  it('while the cloud holds it (and for a minute after its pass) the Mac cannot poll; the cloud re-claims at once', async () => {
    const clock = { now: KICK + 20 * 60_000 };
    const { db } = fakeDb(clock, { legs: [leg] });
    const rd = fakeRundown([{ sequence: 1, period: 1, type: 'rush', score_away_after: 0, score_home_after: 0 }]);
    assert.equal((await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now })).ran, true);
    clock.now += 30_000;
    const mac = await poll(db, rd.get, { holder: 'mac', runId: runIds(), haveKey: true, now: clock.now });
    assert.equal(mac.ran, false);
    assert.equal(rd.paths.length, 2, 'the Mac made no TheRundown call');
    clock.now += LIVE_INTERVAL_MS - 30_000;
    assert.equal((await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now })).ran, true);
  });

  it('a cloud run that overlaps one still running is refused', async () => {
    const clock = { now: KICK - 3600_000 };
    const { db } = fakeDb(clock);
    assert.equal((await core.claimLease(db, 'cloud', 'a')).claimed, true);
    assert.equal((await core.claimLease(db, 'cloud', 'b')).claimed, false);
    clock.now += RUN_CAP_MS.cloud;
    assert.equal((await core.claimLease(db, 'cloud', 'b')).claimed, true, 'a run that never released expires');
  });

  it('when the cloud comes back it waits, the Mac stands aside, and the cloud takes over', async () => {
    const clock = { now: KICK + 20 * 60_000 };
    const { db, row } = fakeDb(clock, { legs: [leg] });
    const rd = fakeRundown();
    // The cloud is quiet: the Mac polls and holds the lease.
    assert.equal(backupDecision(row(), clock.now).poll, true);
    assert.equal((await poll(db, rd.get, { holder: 'mac', runId: runIds(), haveKey: true, now: clock.now })).ran, true);
    // The cloud is back 30 s later: refused, and it says it is waiting.
    clock.now += 30_000;
    assert.equal((await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now })).ran, false);
    // The Mac's next run stands aside…
    clock.now += LIVE_INTERVAL_MS - 30_000;
    assert.equal(backupDecision(row(), clock.now).poll, false);
    // …so the lease runs out and the cloud's next call takes over, with a heartbeat.
    clock.now += 30_000;
    const cloud = await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.equal(cloud.ran && cloud.ok, true);
    assert.equal(backupDecision(row(), clock.now + LIVE_INTERVAL_MS).poll, false);
  });
});

// ---- TheRundown republishing a finished game -----------------------------------------

/**
 * Shaped like the real FSU @ LOU republish (2026-10-10): plays 1–172 stored, then
 * TheRundown sent 173 (a coin-toss note never sent before) and 174–345 repeating 1–172
 * — same quarter, clock, team, type and text, new sequence numbers.
 */
const FSU_TEAMS = { away: 151, home: 169 };
const fsuOriginal = (i: number): RawPlay => ({
  sequence: i, period: Math.min(4, 1 + Math.floor((i - 1) / 43)), team_id: i % 2 ? FSU_TEAMS.away : FSU_TEAMS.home,
  type: i === 172 ? 'end_period' : i % 3 ? 'rush' : 'pass', description: i === 172 ? 'End of the 4th Quarter' : `${15 - (i % 15)}:00 — play ${i}`,
  display_clock: i === 172 ? '0:00' : `${15 - (i % 15)}:00`, score_away_after: Math.floor(i / 9) * 1, score_home_after: Math.floor(i / 4) * 1,
});
const fsuToss: RawPlay = { sequence: 173, period: 1, type: 'coin_toss', description: 'louisville wins the toss, and defers.', display_clock: '15:00', score_away_after: 0, score_home_after: 0 };
const fsuRepublished = (): RawPlay[] => [fsuToss, ...Array.from({ length: 172 }, (_, k) => ({ ...fsuOriginal(k + 1), sequence: 174 + k }))];
const fsuEvent = (status: string): RawEvent => ({
  event_id: 'ev1', event_date: iso(KICK), score: { event_status: status, score_away: 20, score_home: 44, game_period: 4 },
  teams_normalized: [
    { team_id: FSU_TEAMS.away, name: 'Florida State', mascot: 'Seminoles', abbreviation: 'FSU', is_away: true, is_home: false },
    { team_id: FSU_TEAMS.home, name: 'Louisville', mascot: 'Cardinals', abbreviation: 'LOU', is_away: false, is_home: true },
  ],
});
const abbr = (id?: number) => (id === FSU_TEAMS.away ? 'FSU' : id === FSU_TEAMS.home ? 'LOU' : null);
const fsuStored = () => Array.from({ length: 172 }, (_, k) => toPlayRow('ev1', fsuOriginal(k + 1), abbr));
const fsuGame = (status: string) => ({ rundown_event_id: 'ev1', sport: 'NCAAF', status, away_abbr: 'FSU', home_abbr: 'LOU', score_away: 20, score_home: 44, period: 4, by_period: { away: [], home: [] } });
const fsuState = (o: Partial<StateRow> = {}): StateRow => ({ event_id: 'ev1', last_seq: 172, event_at: null, period: 4, status: 'STATUS_IN_PROGRESS', errors: 0, retry_at: null, teams: { '151': 'FSU', '169': 'LOU' }, ...o });

describe('TheRundown republishing a finished game (FSU @ LOU, plays 173+ repeating 1–172)', () => {
  it('drops copies matched on quarter, clock, team, type and text; keeps genuinely new plays', () => {
    const stored = fsuStored();
    const incoming = fsuRepublished().map((p) => toPlayRow('ev1', p, abbr));
    const r = dropCopies(incoming, stored);
    assert.equal(r.copies, 172);
    assert.deepEqual(r.kept.map((p) => p.seq), [173]);
    assert.equal(r.allCopies, false);
    // A different text, clock, quarter, type or team is a different play.
    const one = stored[0];
    for (const change of [{ text: 'other' }, { clock: '9:59' }, { q: 2 }, { type: 'pass' }, { team: 'LOU' }]) {
      assert.equal(dropCopies([{ ...one, seq: 999, ...change }], [one]).copies, 0, JSON.stringify(change));
    }
    // An unknown team (no event read yet) matches any team; a play repeated within one fetch is one play.
    assert.equal(dropCopies([{ ...one, seq: 999, team: null }], [one]).copies, 1);
    assert.deepEqual(dropCopies([{ ...one, seq: 5 }, { ...one, seq: 6 }], []).kept.map((p) => p.seq), [5]);
    assert.deepEqual(dropCopies([], stored), { kept: [], copies: 0, allCopies: false });
  });

  it('a forced re-read of the final makes one event read and fetches no plays (the 176-point mistake)', async () => {
    const clock = { now: KICK + 10 * 3600_000 };
    const { db, t } = fakeDb(clock, { legs: [leg], games: [fsuGame('STATUS_FINAL')], plays: fsuStored() });
    const rd = fakeRundown(fsuRepublished(), fsuEvent('STATUS_FINAL'));
    const out = await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, only: 'ev1', force: true, now: clock.now });
    assert.deepEqual(rd.paths, ['events/ev1?affiliate_ids=0']);
    assert.equal(out.ran && 'summary' in out && out.summary.event_reads, 1);
    assert.deepEqual(t.writes, []);
    assert.equal(t.plays.size, 172);
  });

  it('a live fetch that brings the republish: 172 copies dropped and not written, one log line, the new play kept', async () => {
    const clock = { now: KICK + 3 * 3600_000 };
    const { db, t } = fakeDb(clock, { legs: [leg], games: [fsuGame('STATUS_IN_PROGRESS')], plays: fsuStored(), state: [fsuState({ event_at: iso(clock.now - 60_000) })] });
    const rd = fakeRundown(fsuRepublished(), fsuEvent('STATUS_IN_PROGRESS'));
    const lines: string[] = [];
    const out = await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now, log: (l) => lines.push(l) });
    assert.equal(rd.paths[0], 'events/ev1/plays?limit=500&after_sequence=172');
    assert.deepEqual(t.writes, [173]);
    assert.equal(t.plays.size, 173);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^FSU @ LOU: dropped 172 copies of stored plays \(TheRundown re-sent them\), kept 1 new$/);
    assert.ok(out.ran && 'results' in out);
    assert.equal(out.results[0].copies_dropped, 172);
    assert.equal(out.results[0].new_plays, 1);
    // The next fetch starts after the copies, and the game is not marked (a new play came in).
    assert.equal(t.state.get('ev1')!.last_seq, 345);
    assert.equal(t.state.get('ev1')!.plays_stopped_at, null);
  });

  it('a fetch of nothing but copies, at least REPUBLISH_MIN_COPIES of them, marks the game: later passes fetch no plays', async () => {
    assert.equal(REPUBLISH_MIN_COPIES, 20);
    const clock = { now: KICK + 3 * 3600_000 };
    const copiesOnly = fsuRepublished().slice(1);
    const { db, t } = fakeDb(clock, { legs: [leg], games: [fsuGame('STATUS_IN_PROGRESS')], plays: fsuStored(), state: [fsuState({ event_at: iso(clock.now - 60_000) })] });
    const rd = fakeRundown(copiesOnly, fsuEvent('STATUS_IN_PROGRESS'));
    const lines: string[] = [];
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now, log: (l) => lines.push(l) });
    assert.deepEqual(t.writes, []);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /dropped 172 copies .* kept 0 new; no more plays fetches for this game$/);
    assert.equal(t.state.get('ev1')!.plays_stopped_at, iso(clock.now));
    // Next pass (and after the 10-minute heartbeat): no plays call, only the event read.
    const before = rd.paths.length;
    clock.now += LIVE_INTERVAL_MS;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.deepEqual(rd.paths.slice(before), []);
    clock.now += 10 * 60_000;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.deepEqual(rd.paths.slice(before), ['events/ev1?affiliate_ids=0']);
    assert.ok(t.state.get('ev1')!.plays_stopped_at, 'the mark stays');
  });
});

describe('a small re-send during a live game is not a republish', () => {
  const liveFetch = async (copies: RawPlay[], status: string) => {
    const clock = { now: KICK + 3 * 3600_000 };
    const { db, t } = fakeDb(clock, { legs: [leg], games: [fsuGame('STATUS_IN_PROGRESS')], plays: fsuStored(), state: [fsuState({ event_at: iso(clock.now - 60_000) })] });
    const rd = fakeRundown(copies, fsuEvent(status));
    const lines: string[] = [];
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now, log: (l) => lines.push(l) });
    return { clock, db, t, rd, lines };
  };

  it('1 copy, game live: dropped, not marked, and the next pass still fetches plays', async () => {
    const { clock, db, t, rd, lines } = await liveFetch([{ ...fsuOriginal(171), sequence: 173 }], 'STATUS_IN_PROGRESS');
    assert.deepEqual(t.writes, []);
    assert.deepEqual(lines, ['FSU @ LOU: dropped 1 copy of stored plays (TheRundown re-sent them), kept 0 new']);
    assert.equal(t.state.get('ev1')!.plays_stopped_at, null);
    assert.equal(t.state.get('ev1')!.last_seq, 173);
    const before = rd.paths.length;
    clock.now += LIVE_INTERVAL_MS;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.deepEqual(rd.paths.slice(before), ['events/ev1/plays?limit=500&after_sequence=173']);
  });

  it('19 copies, game live: still polled; the same 19 on a final game do mark it', async () => {
    const nineteen = Array.from({ length: REPUBLISH_MIN_COPIES - 1 }, (_, k) => ({ ...fsuOriginal(k + 1), sequence: 174 + k }));
    const live = await liveFetch(nineteen, 'STATUS_IN_PROGRESS');
    assert.equal(live.t.state.get('ev1')!.plays_stopped_at, null);
    assert.doesNotMatch(live.lines[0], /no more plays fetches/);
    const final = await liveFetch(nineteen, 'STATUS_FINAL');
    assert.ok(final.t.state.get('ev1')!.plays_stopped_at);
    assert.match(final.lines[0], /dropped 19 copies .* kept 0 new; no more plays fetches for this game$/);
  });

  it('copies mixed with a new play never mark the game, however many', async () => {
    const { t } = await liveFetch(fsuRepublished(), 'STATUS_FINAL');
    assert.deepEqual(t.writes, [173]);
    assert.equal(t.state.get('ev1')!.plays_stopped_at, null);
  });
});
