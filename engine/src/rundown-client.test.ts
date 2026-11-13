/** rundown-client: the 5-a-second gate (spacing, order, quiet spells) and the client's use of it. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { HEADROOM_MS, REQUESTS_PER_SECOND, rateLimiter, rundownClient, type Fetch } from '../../supabase/functions/_shared/rundown-client.ts';

/** A clock that only moves when the gate sleeps, and the time each caller got through. */
function fakeClock(start = 1_000_000) {
  let t = start;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => { sleeps.push(ms); t += ms; },
    advance: (ms: number) => { t += ms; },
    sleeps,
  };
}

const ok = (points = 1) => new Response('{"ok":true}', { status: 200, headers: { 'x-datapoints': String(points) } });

describe('rateLimiter', () => {
  it('matches the plan: 5 requests a second', () => {
    assert.equal(REQUESTS_PER_SECOND, 5);
  });

  it('lets the first caller straight through and spaces a sequential burst 200 ms apart', async () => {
    const c = fakeClock();
    const gate = rateLimiter(5, c);
    const at: number[] = [];
    for (let i = 0; i < 12; i++) { await gate(); at.push(c.now()); }
    assert.deepEqual(at.map((t) => t - at[0]), [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200]);
    assert.equal(c.sleeps.length, 11);
  });

  it('never gives more than 5 turns inside any one second, for callers that arrive together', async () => {
    // The clock stands still, so every caller arrives at the same instant: each wait is the turn it was given.
    const waits: number[] = [];
    const gate = rateLimiter(5, { now: () => 0, sleep: async (ms) => { waits.push(ms); } });
    await Promise.all(Array.from({ length: 20 }, () => gate()));
    const turns = [0, ...waits];
    assert.equal(turns.length, 20);
    for (const t of turns) assert.ok(turns.filter((u) => u >= t && u < t + 1000).length <= 5, `more than 5 turns in the second from ${t}`);
  });

  it('gives turns in call order', async () => {
    const order: number[] = [];
    const pending: Array<{ ms: number; go: () => void }> = [];
    const gate = rateLimiter(5, { now: () => 0, sleep: (ms) => new Promise<void>((go) => { pending.push({ ms, go }); }) });
    const all = [0, 1, 2, 3].map((i) => gate().then(() => { order.push(i); }));
    await Promise.resolve();
    assert.deepEqual(pending.map((p) => p.ms), [200, 400, 600]);
    for (const p of pending) p.go();
    await Promise.all(all);
    assert.deepEqual(order, [0, 1, 2, 3]);
  });

  it('does not make a caller wait after a quiet spell, and does not save up unused turns', async () => {
    const c = fakeClock();
    const gate = rateLimiter(5, c);
    await gate();
    c.advance(60_000);
    await gate();
    assert.deepEqual(c.sleeps, []);
    // Right after the quiet spell a burst is still spaced: no credit for the idle minute.
    await gate();
    await gate();
    assert.deepEqual(c.sleeps, [200, 200]);
  });

  it('spaces requests further apart with headroom: six never fall inside one second', async () => {
    const c = fakeClock();
    const gate = rateLimiter(REQUESTS_PER_SECOND, { ...c, headroomMs: HEADROOM_MS });
    const at: number[] = [];
    for (let i = 0; i < 6; i++) { await gate(); at.push(c.now()); }
    assert.deepEqual(at.map((t) => t - at[0]), [0, 220, 440, 660, 880, 1100]);
  });

  it('a caller that wakes late pushes the next turn back: two requests are never closer than the gap', async () => {
    let t = 0;
    const sleeps: number[] = [];
    // Every sleep overshoots by 80 ms, as a busy process would.
    const gate = rateLimiter(5, { now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms + 80; } });
    const at: number[] = [];
    for (let i = 0; i < 4; i++) { await gate(); at.push(t); }
    assert.deepEqual(at, [0, 280, 560, 840]);
    assert.deepEqual(sleeps, [200, 200, 200]);
  });

  it('waits only for what is left of the gap', async () => {
    const c = fakeClock();
    const gate = rateLimiter(5, c);
    await gate();
    c.advance(150);
    await gate();
    assert.deepEqual(c.sleeps, [50]);
  });
});

describe('rundownClient and the gate', () => {
  it('takes a turn at the gate before every request, retries included, and reports the retries', async () => {
    const log: string[] = [];
    const answers = [new Response('', { status: 429 }), new Response('', { status: 429 }), ok(4)];
    const f: Fetch = async () => { log.push('fetch'); return answers.shift()!; };
    const calls: Array<{ path: string; status: number; points: number; retries: number }> = [];
    const get = rundownClient('k', f, { sleep: async () => { log.push('backoff'); }, gate: async () => { log.push('gate'); }, onCall: (c) => calls.push(c) });
    const r = await get<{ ok: boolean }>('events/x/plays?limit=1');
    assert.deepEqual(r, { body: { ok: true }, points: 4 });
    assert.deepEqual(log, ['gate', 'fetch', 'backoff', 'gate', 'fetch', 'backoff', 'gate', 'fetch']);
    assert.deepEqual(calls, [{ path: 'events/x/plays?limit=1', status: 200, points: 4, retries: 2 }]);
  });

  it('reports no retries for a call that went through at once, and still gates a call that fails', async () => {
    let gated = 0;
    const calls: Array<{ status: number; retries: number }> = [];
    const opts = { gate: async () => { gated++; }, onCall: (c: { status: number; retries: number }) => calls.push({ status: c.status, retries: c.retries }) };
    await rundownClient('k', async () => ok(), opts)('events/a');
    await assert.rejects(rundownClient('secret-key', async () => new Response('nope', { status: 403 }), opts)('events/b/players/stats?x=1'), (e: Error) => e.message === 'events/b/players/stats: HTTP 403' && !e.message.includes('secret-key'));
    assert.equal(gated, 2);
    assert.deepEqual(calls, [{ status: 200, retries: 0 }, { status: 403, retries: 0 }]);
  });

  it('gives up after 4 retries of a rate-limited call, having waited at the gate 5 times', async () => {
    let gated = 0;
    const get = rundownClient('k', async () => new Response('', { status: 429 }), { sleep: async () => {}, gate: async () => { gated++; } });
    await assert.rejects(get('events/x'), /events\/x: HTTP 429/);
    assert.equal(gated, 5);
  });

  it('does not ask the gate for a turn when the key is missing', async () => {
    let gated = 0;
    await assert.rejects(rundownClient(undefined, async () => ok(), { gate: async () => { gated++; } })('events/x'), /THERUNDOWN_API_KEY is not set/);
    assert.equal(gated, 0);
  });

  it("shares the process's gate when none is passed: two clients together stay under 5 a second", async () => {
    // Real time, on purpose: this is the wiring the Mac and the Edge Functions run with.
    const starts: number[] = [];
    const f: Fetch = async () => { starts.push(Date.now()); return ok(); };
    const a = rundownClient('k', f);
    const b = rundownClient('k', f);
    await Promise.all([a('events/1'), b('events/2'), a('events/3'), b('events/4')]);
    assert.equal(starts.length, 4);
    // Four requests through one gate span 3 gaps of 220 ms (a timer may fire a few ms early).
    assert.ok(starts[3] - starts[0] >= 640, `4 requests started within ${starts[3] - starts[0]} ms`);
    for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 200, `requests ${i - 1} and ${i} started ${starts[i] - starts[i - 1]} ms apart`);
  });
});

describe('every TheRundown request goes through the gate', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

  it("match.ts and game.ts take a turn on the line before each request", () => {
    for (const [file, call] of [['./match.ts', 'fetch(`${API}/${path}`'], ['./game.ts', 'fetch(`https://therundown.io/api/v2/${path}`']] as const) {
      const lines = read(file).split('\n');
      const at = lines.flatMap((l, i) => (l.includes(call) ? [i] : []));
      assert.equal(at.length, 1, `${file}: one TheRundown request expected`);
      assert.equal(lines[at[0] - 1].trim(), 'await rundownGate();', `${file}: the request is not behind the gate`);
    }
  });

  it('no other file calls TheRundown directly (check-keys.ts makes its two calls once, by hand)', () => {
    const direct = (dir: string): string[] => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? direct(`${dir}${e.name}/`) : /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) && read(`${dir}${e.name}`).includes('therundown.io') ? [`${dir}${e.name}`] : []);
    assert.deepEqual([...direct('./'), ...direct('../../supabase/functions/')].sort(), ['../../supabase/functions/_shared/rundown-client.ts', './check-keys.ts', './game.ts', './match.ts']);
  });
});
