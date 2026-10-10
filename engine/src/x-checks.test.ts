/**
 * Cloud X checks (supabase/functions/_shared/x-check.ts): the schedule (ET slots, DST), the
 * caps, the Mac's backup decision, the lease / cursor handover between the cloud and the Mac,
 * and "no new posts → no Claude call" — the shared pass run against a fake PostgREST, a fake X
 * API, a fake Anthropic client and a fake TheRundown. Plus: the shared copies (props.ts, the
 * sha256 behind notify's group keys) match the engine's.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  CLOUD_X_ACCOUNTS, RundownCapError, X_CHECK_CAPS, X_CHECK_CRON, X_CHECK_LEASE, X_CHECK_SCHEDULE, allowanceGuard, backupDecision, cappedRundown,
  cloudAllowance, dailySlots, dueAccounts, fmtMinutes, slotOf, xCheckPass, xCheckTick,
  type PassDeps, type PointedGet, type StateRow,
} from '../../supabase/functions/_shared/x-check.ts';
import type { ClaudeClient } from '../../supabase/functions/_shared/claude-core.ts';
import type { Db } from '../../supabase/functions/_shared/db.ts';
import { sha256Hex } from '../../supabase/functions/_shared/sha256.ts';
import { X_ACCOUNTS } from '../../supabase/functions/_shared/x-core.ts';
import { groupKey } from './notify.ts';
import { Budget } from './budget.ts';
import { ingestX } from './x.ts';
import type { Supabase } from './sources.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const at = (iso: string) => new Date(iso);
const slot = (iso: string) => fmtMinutes(slotOf(at(iso)));

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

describe('x-checks — schedule (US Eastern)', () => {
  it('Cody: hourly at :03 7 AM–11 PM, every 15 min 8:33 AM–5:03 PM; nobody else', () => {
    const slots = dailySlots('codybrown');
    const every15: string[] = [];
    for (let m = 8 * 60 + 33; m <= 17 * 60 + 3; m += 15) every15.push(fmtMinutes(m));
    const hourly = [7, 8, 18, 19, 20, 21, 22, 23].map((h) => fmtMinutes(h * 60 + 3));
    assert.deepEqual(slots, [...new Set([...hourly, ...every15])].sort());
    assert.equal(slots.length, 43);
    assert.equal(slots[0], '07:03');
    assert.equal(slots.at(-1), '23:03');
    assert.ok(!slots.includes('08:18') && slots.includes('08:33') && slots.includes('17:03') && !slots.includes('17:18') && slots.includes('18:03'));
    assert.deepEqual(CLOUD_X_ACCOUNTS, ['codybrown']);
    assert.deepEqual(dailySlots('abebefe'), []);
    assert.deepEqual(dailySlots('kostos'), []);
    assert.deepEqual(dailySlots('kenbarkley'), [], 'Ken stays on the Mac\'s nine runs');
    assert.ok('kenbarkley' in X_ACCOUNTS && !CLOUD_X_ACCOUNTS.includes('kenbarkley'));
  });

  it('the slot is the latest :03/:18/:33/:48 — a late cron call still counts for its slot', () => {
    assert.equal(slot('2026-10-10T12:33:00Z'), '08:33'); // EDT, UTC−4
    assert.equal(slot('2026-10-10T12:35:41Z'), '08:33');
    assert.equal(slot('2026-10-10T13:01:00Z'), '08:48'); // before :03 → the previous hour's :48
    assert.equal(slot('2026-10-10T04:01:00Z'), '23:48'); // 00:01 ET → 23:48 the day before
    assert.deepEqual(dueAccounts(at('2026-10-10T12:33:05Z')), ['codybrown']);
    assert.deepEqual(dueAccounts(at('2026-10-10T12:18:05Z')), []); // 08:18 ET: not yet every 15
    assert.deepEqual(dueAccounts(at('2026-10-10T03:03:05Z')), ['codybrown']); // 23:03 ET
    assert.deepEqual(dueAccounts(at('2026-10-10T03:18:05Z')), []); // 23:18 ET
    assert.deepEqual(dueAccounts(at('2026-10-10T04:03:05Z')), []); // 00:03 ET
    assert.deepEqual(dueAccounts(at('2026-10-10T21:03:05Z')), ['codybrown']); // 17:03 ET
    assert.deepEqual(dueAccounts(at('2026-10-10T21:18:05Z')), []); // 17:18 ET
  });

  it('DST: the same UTC time is due in EDT and not in EST, and 8:33 ET moves an hour in UTC', () => {
    // Fall back: Sunday 2026-11-01 02:00 EDT → 01:00 EST.
    assert.equal(slot('2026-10-31T12:33:00Z'), '08:33'); // Sat, EDT
    assert.deepEqual(dueAccounts(at('2026-10-31T12:33:00Z')), ['codybrown']);
    assert.equal(slot('2026-11-02T12:33:00Z'), '07:33'); // Mon, EST
    assert.deepEqual(dueAccounts(at('2026-11-02T12:33:00Z')), []);
    assert.deepEqual(dueAccounts(at('2026-11-02T13:33:00Z')), ['codybrown']);
    assert.deepEqual(dueAccounts(at('2026-11-02T12:03:00Z')), ['codybrown']); // 07:03 EST hourly
    // Spring forward: Sunday 2027-03-14 02:00 EST → 03:00 EDT.
    assert.deepEqual(dueAccounts(at('2027-03-13T13:33:00Z')), ['codybrown']); // Sat 08:33 EST
    assert.deepEqual(dueAccounts(at('2027-03-15T12:33:00Z')), ['codybrown']); // Mon 08:33 EDT
    assert.deepEqual(dueAccounts(at('2027-03-15T13:33:00Z')), ['codybrown']); // 09:33 EDT
    assert.deepEqual(dueAccounts(at('2027-03-15T21:18:00Z')), []); // 17:18 EDT
    // Every day has the same 43 slots, whatever the offset.
    for (const day of ['2026-10-31', '2026-11-01', '2026-11-02', '2027-03-14']) {
      const due = new Set<string>();
      for (let t = Date.parse(`${day}T00:00:00Z`); t < Date.parse(`${day}T00:00:00Z`) + 2 * 86400_000; t += 15 * 60_000) {
        for (const off of [3]) {
          const d = new Date(t + off * 60_000);
          if (dueAccounts(d).length) due.add(d.toISOString());
        }
      }
      assert.ok(due.size >= 43, `${day}: ${due.size}`);
    }
  });

  it('the migration schedules X_CHECK_CRON, paused, every 15 min at :03/:18/:33/:48', () => {
    const sql = read('../../supabase/migrations/20261010210000_cloud_x_checks.sql');
    assert.equal(X_CHECK_CRON, '3,18,33,48 * * * *');
    assert.ok(sql.includes(`'x-checks',\n  '${X_CHECK_CRON}',`), 'cron.schedule uses X_CHECK_CRON');
    assert.match(sql, /cron\.alter_job\(\(select jobid from cron\.job where jobname = 'x-checks'\), active := false\)/);
    assert.match(sql, /revoke all on public\.x_check_state from public, anon, authenticated/);
    assert.ok(Object.keys(X_CHECK_SCHEDULE).every((s) => sql.includes(`('${s}')`)), 'every cloud account has a state row');
  });
});

// ---------------------------------------------------------------------------
// Caps
// ---------------------------------------------------------------------------

describe('x-checks — caps', () => {
  it('the caps the owner set, in one place', () => {
    assert.deepEqual(X_CHECK_CAPS, { claudeUsdPerPass: 0.5, claudeUsdPerDay: 3, rundownPointsPerPass: 6000, rundownPointsPerDay: 20000 });
  });

  it('a pass may spend the per-pass cap, less what the day has used', () => {
    assert.deepEqual([cloudAllowance(null).claudeUsd, cloudAllowance(null).rundownPoints], [0.5, 6000]);
    const late = cloudAllowance({ claude_usd: '2.8000', rundown_points: 18000 });
    assert.equal(late.claudeUsd.toFixed(2), '0.20');
    assert.equal(late.rundownPoints, 2000);
    assert.match(late.claudeWhy, /daily Claude cap: \$2\.80 of \$3\.00/);
    assert.match(late.rundownWhy, /daily TheRundown cap: 18000 of 20000/);
    const over = cloudAllowance({ claude_usd: 3.1, rundown_points: 25000 });
    assert.deepEqual([over.claudeUsd, over.rundownPoints], [0, 0]);
  });

  it('the guard refuses a call that would go over, and counts what was spent', () => {
    const g = allowanceGuard(0.5, 'per-pass');
    assert.equal(g.check(0.4).ok, true);
    g.record(0.3);
    const no = g.check(0.25);
    assert.equal(no.ok, false);
    assert.match((no as { reason: string }).reason, /\$0\.30 spent \+ ~\$0\.25 > \$0\.50/);
  });

  it('TheRundown: one call per path, none once the cap is spent', async () => {
    const paths: string[] = [];
    const get: PointedGet = async <T,>(p: string) => {
      paths.push(p);
      return { body: { events: [] } as T, points: 400 };
    };
    const c = cappedRundown(get, 700);
    await c.get('a');
    await c.get('a');
    await c.get('b');
    await assert.rejects(c.get('c'), RundownCapError);
    assert.deepEqual([paths, c.points, c.calls], [['a', 'b'], 800, 2]);
  });
});

// ---------------------------------------------------------------------------
// The Mac's backup decision
// ---------------------------------------------------------------------------

describe('x-checks — the Mac backup', () => {
  const now = Date.parse('2026-10-10T15:00:00Z');
  const row = (o: Partial<StateRow>): StateRow => ({ slug: 'codybrown', holder: 'cloud', lease_until: null, run_until: null, heartbeat_at: null, failing_since: null, mac_heartbeat_at: null, ...o });
  it('stands aside while the cloud ticks and nothing is failing', () => {
    assert.equal(backupDecision(row({ heartbeat_at: new Date(now - 20 * 60_000).toISOString() }), now).run, false);
  });
  it('checks when the cloud is quiet, never ran, or its due passes fail or are capped', () => {
    assert.equal(backupDecision(null, now).run, true);
    assert.equal(backupDecision(row({}), now).run, true);
    assert.equal(backupDecision(row({ heartbeat_at: new Date(now - X_CHECK_LEASE.cloudHealthyMs).toISOString() }), now).run, true);
    const failing = backupDecision(row({ heartbeat_at: new Date(now - 60_000).toISOString(), failing_since: new Date(now - 30 * 60_000).toISOString() }), now);
    assert.equal(failing.run, true);
    assert.match(failing.reason, /failed or been capped for 30 min/);
  });
  it('healthy = two 15-minute cron intervals and 5 minutes', () => {
    assert.equal(X_CHECK_LEASE.cloudHealthyMs, 35 * 60_000);
  });
});

// ---------------------------------------------------------------------------
// A fake PostgREST (the tables and RPCs the pass uses), X, Claude and TheRundown
// ---------------------------------------------------------------------------

type R = Record<string, any>;
const CODY = { id: 'h-cody', slug: 'codybrown', name: 'Cody Brown' };
const POST1 = '2109000000000000001';
const POST2 = '2109000000000000002';

function fakeDb(clock: { now: number }, seed: { cursor?: string | null; spentToday?: number; day?: string } = {}) {
  const t: Record<string, R[]> = {
    handicappers: [CODY, { id: 'h-femi', slug: 'abebefe', name: 'Femi Abebefe' }],
    handicapper_sources: [{ id: 'src-cody', kind: 'x', external_id: '1556995661408735233', cursor: seed.cursor ?? '2108921305772826734', cursor_at: null, handicapper_id: CODY.id }],
    follows: [{ user_id: 'user_fan', target_id: CODY.id, target_kind: 'handicapper' }],
    moments: [], bet_ideas: [], bet_legs: [], idea_reasons: [], line_snapshots: [], review_log: [], ingest_jobs: [], x_batches: [], notifications: [],
    takes: [], replies: [], reactions: [], saves: [],
    x_check_state: [{ slug: 'codybrown', holder: null, run_id: null, lease_until: null, run_until: null, heartbeat_at: null, failing_since: null, mac_heartbeat_at: null, last_pass: null }],
    x_check_spend: seed.spentToday ? [{ day: seed.day ?? '2026-10-10', holder: 'cloud', claude_usd: seed.spentToday, rundown_points: 0, passes: 0 }] : [],
  };
  const calls: string[] = [];
  let seq = 0;
  const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
  const unq = (v: string) => v.replace(/^"|"$/g, '');
  const test = (row: R, key: string, raw: string) => {
    const v = row[key];
    const [op, ...rest] = raw.split('.');
    const arg = rest.join('.');
    if (op === 'eq') return String(v) === arg;
    if (op === 'neq') return String(v) !== arg;
    if (op === 'in') return arg.slice(1, -1).split(',').map(unq).includes(String(v));
    if (op === 'gte') return v != null && (Date.parse(v) >= Date.parse(arg) || v >= arg);
    if (op === 'lt') return v != null && (Date.parse(v) < Date.parse(arg));
    if (op === 'is') return arg === 'null' ? v == null : true;
    if (op === 'not') return arg === 'is.null' ? v != null : true;
    if (op === 'ov') { const want = arg.slice(1, -1).split(',').map(unq); return Array.isArray(v) && v.some((x) => want.includes(x)); }
    throw new Error(`fake db: filter ${key}=${raw}`);
  };
  const filter = (table: string, q: URLSearchParams) => (t[table] ??= []).filter((row) => {
    for (const [k, v] of q) {
      if (RESERVED.has(k)) continue;
      if (k === 'handicappers.slug') { if (t.handicappers.find((h) => h.id === row.handicapper_id)?.slug !== v.slice(3)) return false; continue; }
      if (!test(row, k, v)) return false;
    }
    return true;
  });
  const db: Db = async <T,>(method: string, path: string, body?: unknown, prefer = 'return=minimal'): Promise<T> => {
    const [table, qs = ''] = path.split('?');
    calls.push(`${method} ${table}`);
    const q = new URLSearchParams(qs);
    const now = clock.now;
    const iso = new Date(now).toISOString();
    const st = t.x_check_state[0];
    if (table === 'rpc/x_check_claim') {
      const b = body as R;
      const free = !st.lease_until || Date.parse(st.lease_until) <= now || (st.holder === b.p_holder && (!st.run_until || Date.parse(st.run_until) <= now));
      if (free) Object.assign(st, { holder: b.p_holder, run_id: b.p_run_id, lease_until: new Date(now + b.p_run_seconds * 1000).toISOString(), run_until: new Date(now + b.p_run_seconds * 1000).toISOString() });
      return { claimed: free, holder: st.holder, lease_until: st.lease_until } as T;
    }
    if (table === 'rpc/x_check_release') {
      const b = body as R;
      if (st.run_id !== b.p_run_id) return null as T;
      st.lease_until = iso;
      st.run_until = null;
      if (b.p_ok && st.holder === 'cloud') st.heartbeat_at = iso;
      if (b.p_ok && st.holder === 'mac') st.mac_heartbeat_at = iso;
      if (st.holder === 'cloud' && b.p_covering === true) st.failing_since = null;
      if (st.holder === 'cloud' && b.p_covering === false) st.failing_since ??= iso;
      if (!b.p_summary?.tick) st.last_pass = b.p_summary;
      return null as T;
    }
    if (table === 'rpc/x_check_add_spend') {
      const b = body as R;
      let r = t.x_check_spend.find((x) => x.day === b.p_day && x.holder === b.p_holder);
      if (!r) t.x_check_spend.push((r = { day: b.p_day, holder: b.p_holder, claude_usd: 0, rundown_points: 0, passes: 0 }));
      r.claude_usd = Number(r.claude_usd) + b.p_usd;
      r.rundown_points += b.p_points;
      r.passes += b.p_passes;
      return null as T;
    }
    if (method === 'GET') {
      if (/offset=[1-9]/.test(qs)) return [] as T;
      let rows = filter(table, q);
      if (table === 'handicapper_sources') rows = rows.map((r) => ({ ...r, handicappers: t.handicappers.find((h) => h.id === r.handicapper_id) }));
      if (table === 'bet_ideas' && (q.get('select') ?? '').includes('legs:bet_legs(')) rows = rows.map((r) => ({ ...r, legs: t.bet_legs.filter((l) => l.idea_id === r.id) }));
      if ((q.get('order') ?? '').endsWith('.desc')) rows = [...rows].reverse();
      return rows.map((r) => ({ ...r })) as T;
    }
    if (method === 'POST') {
      const out: R[] = [];
      for (const r of body as R[]) {
        const row: R = { ...r };
        if (table === 'ingest_jobs') Object.assign(row, { id: row.id ?? `job-${++seq}`, attempts: 0, permanent_failure: false, created_at: iso, ...r });
        if (table === 'notifications') {
          if (t.notifications.some((n) => n.user_id === row.user_id && n.kind === row.kind && n.dedupe_key === row.dedupe_key)) continue;
          Object.assign(row, { id: `n-${++seq}`, created_at: iso, pushed_at: null });
        }
        if (table === 'bet_ideas') Object.assign(row, { created_at: iso, result: 'pending', graded_at: null }); // the columns' defaults
        if (table === 'x_batches') {
          const i = t.x_batches.findIndex((b) => b.batch_id === row.batch_id);
          if (i >= 0) { t.x_batches[i] = { ...t.x_batches[i], ...row }; continue; }
          Object.assign(row, { matched: null, created_at: iso });
        }
        (t[table] ??= []).push(row);
        out.push(row);
      }
      return (prefer.includes('return=representation') ? out : null) as T;
    }
    if (method === 'PATCH') {
      const rows = filter(table, q);
      for (const r of rows) Object.assign(r, body as R);
      return (prefer.includes('return=representation') ? rows : null) as T;
    }
    if (method === 'DELETE') {
      const gone = new Set(filter(table, q));
      t[table] = t[table].filter((r) => !gone.has(r));
      return null as T;
    }
    throw new Error(`fake db: ${method} ${path}`);
  };
  return { db, t, calls };
}

const post = (id: string, text: string) => ({ id, text, created_at: '2026-10-10T14:30:00.000Z', author_id: '1556995661408735233' });
function fakeX(pages: Record<string, R[]>) {
  const urls: string[] = [];
  const f = async (url: string) => {
    urls.push(url);
    const since = new URL(url).searchParams.get('since_id') ?? '';
    const data = (pages[since] ?? []).filter((p) => BigInt(p.id) > BigInt(since || '0'));
    return new Response(JSON.stringify({ data, meta: { result_count: data.length } }), { status: 200, headers: { 'x-rate-limit-remaining': '1400' } });
  };
  return { f, urls };
}

const BET = {
  who: 'Cody Brown', attribution: 'own', bet_type: 'spread', teaser_points: null, stated_price: -110, quote: 'Ravens +3.5 is the play', reasons: [], confidence: 0.92, notes: '',
  legs: [{ sport: 'NFL', away: 'Baltimore Ravens', home: 'Pittsburgh Steelers', game_date: '2026-10-18', selection: 'Ravens +3.5', stated_line: 3.5 }],
};
function fakeClaude(out: () => R) {
  const n = { count: 0, stream: 0 };
  const client = {
    messages: { countTokens: async () => { n.count++; return { input_tokens: 2000 }; } },
    beta: { messages: { stream: () => { n.stream++; return { finalMessage: async () => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out()) }], usage: { input_tokens: 2000, output_tokens: 1000 } }) }; } } },
  } as unknown as ClaudeClient;
  return { client, n };
}
function fakeRundown() {
  const paths: string[] = [];
  const get: PointedGet = async <T,>(p: string) => {
    paths.push(p);
    return { body: { events: [] } as T, points: 3 };
  };
  return { get, paths };
}

function deps(db: Db, clock: { now: number }, over: Partial<PassDeps> = {}): PassDeps {
  return {
    db, holder: 'cloud', runId: `run-${clock.now}`, xToken: 'tok', claude: null, rundown: fakeRundown().get,
    allowance: async () => cloudAllowance(null), now: () => new Date(clock.now), log: () => {}, sleep: async () => {}, ...over,
  };
}

// ---------------------------------------------------------------------------
// The pass
// ---------------------------------------------------------------------------

describe('x-checks — the pass', () => {
  it('no new posts → no Claude call, no TheRundown call; the cursor stays and the cloud covers', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock);
    const x = fakeX({});
    const c = fakeClaude(() => ({ bets: [], image_checks: [] }));
    const r = fakeRundown();
    const s = await xCheckPass('codybrown', deps(db, clock, { xFetch: x.f, claude: c.client, rundown: r.get }));
    assert.deepEqual([s.ran, s.covering, s.read, s.fresh, s.errors], [true, true, 0, 0, []]);
    assert.deepEqual([c.n.count, c.n.stream, r.paths.length], [0, 0, 0]);
    assert.match(x.urls[0], /since_id=2108921305772826734/);
    assert.equal(t.handicapper_sources[0].cursor, '2108921305772826734');
    const st = t.x_check_state[0];
    assert.equal(st.heartbeat_at, new Date(clock.now).toISOString());
    assert.equal(st.failing_since, null);
    assert.ok(Date.parse(st.lease_until) <= clock.now, 'released');
  });

  it('posts already stored as moments are not sent to Claude either', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock);
    t.moments.push({ id: 'm1', source_kind: 'x', external_id: POST1 });
    const c = fakeClaude(() => ({ bets: [], image_checks: [] }));
    const s = await xCheckPass('codybrown', deps(db, clock, { xFetch: fakeX({ '2108921305772826734': [post(POST1, 'Ravens +3.5')] }).f, claude: c.client }));
    assert.deepEqual([s.read, s.fresh, c.n.stream], [1, 0, 0]);
    assert.equal(t.handicapper_sources[0].cursor, POST1, 'the cursor passes a post that is already in');
  });

  it('a new post: one extraction, stored; matched, loaded, a new_call alert; cursor moves; spend logged', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock);
    const c = fakeClaude(() => ({ bets: [{ ...BET, post_id: POST1 }], image_checks: [] }));
    const r = fakeRundown();
    const s = await xCheckPass('codybrown', deps(db, clock, { xFetch: fakeX({ '2108921305772826734': [post(POST1, 'Ravens +3.5 is the play')] }).f, claude: c.client, rundown: r.get }));
    assert.deepEqual(s.errors, []);
    assert.deepEqual([c.n.stream, s.extracted, s.bets, s.loaded_ideas, s.confirmed, s.alerts, s.covering], [1, 1, 1, 1, 1, 1, true]);
    assert.equal(t.x_batches.length, 1);
    assert.ok(t.x_batches[0].matched, 'matched legs stored with the batch');
    assert.equal(t.ingest_jobs[0].stage, 'done');
    assert.equal(t.moments[0].external_id, POST1);
    assert.equal(t.moments[0].source_kind, 'x');
    assert.equal(t.bet_ideas[0].review_status, 'confirmed');
    assert.equal(t.notifications[0].kind, 'new_call');
    assert.equal(t.notifications[0].title, 'Brown called Ravens +3.5.');
    assert.equal(t.handicapper_sources[0].cursor, POST1);
    assert.equal(s.rundown_points, r.paths.length * 3);
    const spend = t.x_check_spend.find((x) => x.holder === 'cloud')!;
    assert.equal(Number(spend.claude_usd).toFixed(3), '0.028'); // 2,000 in + 1,000 out at $4 / $20
    assert.equal(spend.rundown_points, s.rundown_points);
    assert.equal(spend.passes, 1);
  });

  it('over the daily Claude cap: skipped and logged, no call, cursor stays, the Mac is told to cover', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock, { spentToday: 2.95 });
    const c = fakeClaude(() => ({ bets: [{ ...BET, post_id: POST1 }], image_checks: [] }));
    const s = await xCheckPass('codybrown', deps(db, clock, {
      xFetch: fakeX({ '2108921305772826734': [post(POST1, 'Ravens +3.5')] }).f, claude: c.client,
      allowance: async () => cloudAllowance(t.x_check_spend[0] as never),
    }));
    assert.deepEqual([c.n.stream, s.extracted, s.covering], [0, 0, false]);
    assert.match(s.skipped.join(' '), /daily Claude cap: \$2\.95 of \$3\.00/);
    assert.equal(t.handicapper_sources[0].cursor, '2108921305772826734');
    assert.equal(t.x_check_state[0].failing_since, new Date(clock.now).toISOString());
    assert.equal(backupDecision(t.x_check_state[0] as StateRow, clock.now + 60_000).run, true);
  });

  it('TheRundown cap mid-batch: the extraction is kept, the next pass matches it without a second Claude call', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock);
    const c = fakeClaude(() => ({ bets: [{ ...BET, post_id: POST1 }], image_checks: [] }));
    const x = fakeX({ '2108921305772826734': [post(POST1, 'Ravens +3.5')] });
    const none = async () => ({ ...cloudAllowance(null), rundownPoints: 0, rundownWhy: 'daily TheRundown cap: 20000 of 20000 points used today' });
    const s1 = await xCheckPass('codybrown', deps(db, clock, { xFetch: x.f, claude: c.client, allowance: none }));
    assert.deepEqual([c.n.stream, s1.extracted, s1.loaded_ideas, s1.covering], [1, 1, 0, false]);
    assert.match(s1.skipped.join(' '), /TheRundown allowance used up/);
    assert.equal(t.ingest_jobs[0].stage, 'matching');
    assert.equal(t.ingest_jobs[0].attempts, 0, 'a cap is not a failed attempt');
    assert.equal(t.handicapper_sources[0].cursor, '2108921305772826734');

    clock.now += 15 * 60_000;
    const s2 = await xCheckPass('codybrown', deps(db, clock, { xFetch: x.f, claude: c.client }));
    assert.deepEqual([c.n.stream, s2.fresh, s2.loaded_ideas, s2.covering], [1, 0, 1, true]);
    assert.equal(t.handicapper_sources[0].cursor, POST1);
    assert.equal(t.x_check_state[0].failing_since, null, 'a covering pass clears it');
  });

  it('lease + cursor handover: never both at once; each reads from where the other stopped', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock);
    const c = fakeClaude(() => ({ bets: [], image_checks: [] }));
    // The Mac is mid-pass (holds the lease, its run not over).
    Object.assign(t.x_check_state[0], { holder: 'mac', run_id: 'mac-run', lease_until: new Date(clock.now + 10 * 60_000).toISOString(), run_until: new Date(clock.now + 10 * 60_000).toISOString() });
    const x = fakeX({ '2108921305772826734': [post(POST1, 'gm')], [POST1]: [post(POST2, 'lunch')] });
    const blocked = await xCheckPass('codybrown', deps(db, clock, { xFetch: x.f, claude: c.client }));
    assert.deepEqual([blocked.ran, x.urls.length], [false, 0]);
    assert.match(blocked.skipped[0], /lease held by mac/);
    // A tick can't take it either.
    assert.equal((await xCheckTick(db, 'codybrown', 'tick-1', null)).ticked, false);

    // The Mac's lease runs out (or it releases); the Mac then does a pass of its own.
    clock.now += 11 * 60_000;
    const mac = await xCheckPass('codybrown', deps(db, clock, { holder: 'mac', runId: 'mac-2', xFetch: x.f, claude: c.client }));
    assert.deepEqual([mac.ran, mac.covering], [true, true]);
    assert.equal(t.handicapper_sources[0].cursor, POST1, 'a post with no bet still moves the cursor once it is extracted');
    assert.equal(t.x_check_state[0].mac_heartbeat_at, new Date(clock.now).toISOString());
    assert.equal(t.x_check_state[0].heartbeat_at, null, "the Mac's pass is not the cloud's heartbeat");

    // The cloud carries on from the Mac's cursor: POST1 is never read or sent again.
    clock.now += 60_000;
    const cloud = await xCheckPass('codybrown', deps(db, clock, { xFetch: x.f, claude: c.client }));
    assert.match(x.urls.at(-1)!, new RegExp(`since_id=${POST1}`));
    assert.deepEqual([cloud.ran, cloud.read, cloud.fresh], [true, 1, 1]);
    assert.equal(t.handicapper_sources[0].cursor, POST2);
    assert.equal(c.n.stream, 2, 'one extraction per post, by whoever had it');
    assert.equal(t.x_batches.filter((b) => b.file.posts.some((p: R) => p.id === POST1)).length, 1);
  });

  it('a tick: heartbeat without an X call; a missing key marks the account uncovered', async () => {
    const clock = { now: Date.parse('2026-10-10T07:18:00Z') };
    const { db, t, calls } = fakeDb(clock);
    assert.equal((await xCheckTick(db, 'codybrown', 'tick-1', null)).ticked, true);
    assert.deepEqual(calls, ['POST rpc/x_check_claim', 'POST rpc/x_check_release']);
    assert.equal(t.x_check_state[0].heartbeat_at, new Date(clock.now).toISOString());
    assert.equal(t.x_check_state[0].failing_since, null);
    clock.now += 15 * 60_000;
    await xCheckTick(db, 'codybrown', 'tick-2', false);
    assert.equal(t.x_check_state[0].failing_since, new Date(clock.now).toISOString());
  });

  it('a dry pass reads and counts tokens only: no lease, no Claude call, no write', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t, calls } = fakeDb(clock);
    const c = fakeClaude(() => ({ bets: [], image_checks: [] }));
    const s = await xCheckPass('codybrown', deps(db, clock, { dry: true, xFetch: fakeX({ '2108921305772826734': [post(POST1, 'Ravens +3.5')] }).f, claude: c.client }));
    assert.deepEqual([s.fresh, c.n.count, c.n.stream], [1, 1, 0]);
    assert.match(s.skipped.join(' '), /dry run: would extract 1 post/);
    assert.ok(calls.every((x) => x.startsWith('GET')), calls.join(', '));
    assert.equal(t.handicapper_sources[0].cursor, '2108921305772826734');
  });

  it('no X token: nothing read, not covering', async () => {
    const clock = { now: Date.parse('2026-10-10T15:03:00Z') };
    const { db, t } = fakeDb(clock);
    const s = await xCheckPass('codybrown', deps(db, clock, { xToken: undefined }));
    assert.deepEqual([s.ran, s.covering], [true, false]);
    assert.match(s.errors[0], /X_BEARER_TOKEN is not set/);
    assert.ok(t.x_check_state[0].failing_since);
  });
});

describe('x-checks — pnpm ingest on the Mac', () => {
  it('skips a cloud-checked account while the cloud is healthy: no X read, no spend', async () => {
    const clock = { now: Date.now() };
    const { db, t } = fakeDb(clock);
    Object.assign(t.x_check_state[0], { heartbeat_at: new Date(clock.now - 5 * 60_000).toISOString() });
    const sb = { get: (p: string) => db('GET', p, undefined, ''), rest: db } as unknown as Supabase;
    const saved = globalThis.fetch;
    let fetched = 0;
    globalThis.fetch = (async () => { fetched++; throw new Error('no network in tests'); }) as typeof fetch;
    try {
      const lines: string[] = [];
      const r = await ingestX({ sb, mode: 'spend', budget: new Budget(true, 2), since: new Date(clock.now - 86400_000), now: new Date(clock.now), log: (l) => lines.push(l), runMatch: async () => '' });
      assert.deepEqual([r.xCalls, r.spentUsd, r.failed, fetched], [0, 0, 0, 0]);
      assert.equal(r.rows[0].status, 'checked in the cloud — skipped here');
      assert.match(lines.join('\n'), /checked in the cloud \(last tick 5 min ago\)/);
    } finally {
      globalThis.fetch = saved;
    }
  });
});

// ---------------------------------------------------------------------------
// Shared copies
// ---------------------------------------------------------------------------

describe('x-checks — shared code', () => {
  it('supabase/functions/_shared/props.ts is a byte-for-byte copy of engine/src/props.ts', () => {
    assert.ok(read('./props.ts') === read('../../supabase/functions/_shared/props.ts'), 'copy it: cp engine/src/props.ts supabase/functions/_shared/props.ts');
  });
  it("the pure sha256 is node:crypto's (notify's group keys are the same from the cloud and the Mac)", () => {
    for (const s of ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'é🏈,'.repeat(50)]) {
      assert.equal(sha256Hex(s), createHash('sha256').update(s).digest('hex'));
    }
    const covers = ['b', 'a'];
    assert.equal(groupKey(covers), `group:${createHash('sha256').update('a,b').digest('hex').slice(0, 24)}`);
  });
});
