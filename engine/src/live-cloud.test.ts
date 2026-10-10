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
  CLOUD_HEALTHY_MS, CRON_SCHEDULE, LIVE_HOLD_MS, LIVE_INTERVAL_MS, RUN_CAP_MS, backupDecision, passOk, poll,
  type Db, type Get, type Holder, type PollerRow, type StateRow,
} from './live-games.ts';
import * as engine from './live-games.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const KICK = Date.parse('2026-10-10T19:00:00Z');
const iso = (t: number) => new Date(t).toISOString();

// ---- a fake PostgREST: the tables and lease RPCs the pass uses ---------------------

interface Lease { holder: Holder | null; run_id: string | null; lease_until: number | null; run_until: number | null; heartbeat_at: number | null; mac_heartbeat_at: number | null; cloud_waiting_at: number | null; next_wake: string | null }

function fakeDb(clock: { now: number }, seed: { legs?: object[]; games?: object[]; state?: StateRow[]; plays?: { event_id: string; seq: number }[] } = {}) {
  const t = {
    legs: seed.legs ?? [],
    games: new Map<string, Record<string, unknown>>((seed.games ?? []).map((g) => [(g as { rundown_event_id: string }).rundown_event_id, g as Record<string, unknown>])),
    state: new Map<string, StateRow>((seed.state ?? []).map((s) => [s.event_id, s])),
    plays: new Map<string, { event_id: string; seq: number }>((seed.plays ?? []).map((p) => [`${p.event_id}:${p.seq}`, p])),
    lease: { holder: null, run_id: null, lease_until: null, run_until: null, heartbeat_at: null, mac_heartbeat_at: null, cloud_waiting_at: null, next_wake: null } as Lease,
    calls: [] as string[],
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
      const top = [...t.plays.values()].filter((p) => p.event_id === id).sort((a, b) => b.seq - a.seq)[0];
      return (top ? [{ seq: top.seq }] : []) as T;
    }
    if (method === 'POST' && path.startsWith('games')) { for (const r of body as { rundown_event_id: string }[]) t.games.set(r.rundown_event_id, r as Record<string, unknown>); return null as T; }
    if (method === 'POST' && path.startsWith('game_plays')) { for (const r of body as { event_id: string; seq: number }[]) t.plays.set(`${r.event_id}:${r.seq}`, r); return null as T; }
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
function fakeRundown(plays: { sequence: number; period: number; type: string; score_away_after: number; score_home_after: number }[] = []) {
  const paths: string[] = [];
  const get: Get = async <T,>(path: string) => {
    paths.push(path);
    if (path.includes('/plays')) {
      const after = Number(/after_sequence=(\d+)/.exec(path)?.[1] ?? 0);
      const body = { plays: plays.filter((p) => p.sequence > after) };
      return { body: body as T, points: body.plays.length };
    }
    const ev = { event_id: 'ev1', event_date: iso(KICK), score: { event_status: 'STATUS_IN_PROGRESS', score_away: 7, score_home: 0, game_period: 1 }, teams_normalized: [] };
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
    const plays = [1, 2, 3].map((s) => ({ sequence: s, period: 1, type: 'rush', score_away_after: 0, score_home_after: 0 }));
    const { db, t } = fakeDb(clock, { legs: [leg] });
    const rd = fakeRundown(plays);
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, now: clock.now });
    assert.deepEqual(rd.paths, ['events/ev1/plays?limit=500', 'events/ev1?affiliate_ids=0']);
    assert.equal(t.state.get('ev1')!.last_seq, 3);
    assert.equal(t.plays.size, 3);
    plays.push({ sequence: 4, period: 1, type: 'pass', score_away_after: 7, score_home_after: 0 });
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

  it('a final is not polled again, unless forced for that one event (one event read)', async () => {
    const clock = { now: KICK + 5 * 3600_000 };
    const game = { rundown_event_id: 'ev1', sport: 'NCAAF', status: 'STATUS_FINAL', away_abbr: 'FSU', home_abbr: 'LOU', score_away: 20, score_home: 44, by_period: { away: [], home: [] } };
    const { db, t } = fakeDb(clock, { legs: [leg], games: [game], plays: [{ event_id: 'ev1', seq: 172 }] });
    const rd = fakeRundown();
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, only: 'ev1', now: clock.now });
    assert.deepEqual(rd.paths, []);
    clock.now += LIVE_INTERVAL_MS;
    await poll(db, rd.get, { holder: 'cloud', runId: runIds(), haveKey: true, only: 'ev1', force: true, now: clock.now });
    // Lost state rebuilt from the newest stored play: plays after 172 (none), then the event.
    assert.deepEqual(rd.paths, ['events/ev1/plays?limit=500&after_sequence=172', 'events/ev1?affiliate_ids=0']);
    assert.equal(t.state.get('ev1')!.last_seq, 172);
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
