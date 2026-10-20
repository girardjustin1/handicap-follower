import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';
import {
  Budget, DEFAULT_MAX_USD, FALLBACK_OUTPUT_RATIO, FALLBACK_TOKENS_PER_SEC, claudeCost, estimate, makeEstimator, planSpend, whisperCost, type PastRun, etDayStart, xBudget,
} from './budget.ts';
import { planChunks, segmentsToJson3 } from './whisper.ts';

const run = (p: Partial<PastRun>): PastRun => ({ videoId: 'v', slug: 'kostos', inputTokens: 50_000, outputTokens: 10_000, costUsd: 0.4, durationSec: 11_000, ...p });

test('claudeCost uses claude-opus-5-5 pricing ($4 in / $20 out per MTok) and matches a real run', () => {
  assert.equal(claudeCost(1e6, 0), 4);
  assert.equal(claudeCost(0, 1e6), 20);
  // CauaMi_7z4s: 49,364 in / 6,301 out → $0.3235 in out/CauaMi_7z4s.bets.json
  assert.equal(claudeCost(49_364, 6_301).toFixed(4), '0.3235');
});

test('whisperCost bills whole minutes at $0.006', () => {
  assert.equal(whisperCost(60), 0.006);
  assert.equal(whisperCost(61), 0.012);
  assert.equal(whisperCost(11_089).toFixed(3), '1.110');
});

test('the estimator learns output/input from that show, then from all shows, then falls back high', () => {
  const past = [run({ slug: 'kostos', outputTokens: 10_000 }), run({ slug: 'kostos', outputTokens: 5_000 }), run({ slug: 'allin', inputTokens: 20_000, outputTokens: 8_000 })];
  const e = makeEstimator(past);
  assert.equal(e.outputTokens('kostos', 50_000), 7_500); // mean ratio 0.15
  assert.equal(e.outputTokens('allin', 20_000), 8_000);
  assert.equal(e.outputTokens('newshow', 10_000), Math.round(10_000 * ((0.2 + 0.1 + 0.4) / 3)));
  assert.equal(makeEstimator([]).outputTokens('kostos', 10_000), 10_000 * FALLBACK_OUTPUT_RATIO);
  assert.match(e.basis('kostos'), /2 past runs \(kostos\)/);
  assert.match(makeEstimator([]).basis('x'), /fallback/);
});

test('without a transcript, input tokens come from duration', () => {
  const e = makeEstimator([run({ inputTokens: 44_000, durationSec: 11_000 })]);
  assert.equal(e.inputTokensFromDuration('kostos', 5_500), 22_000);
  assert.equal(makeEstimator([]).inputTokensFromDuration('kostos', 100), 100 * FALLBACK_TOKENS_PER_SEC);
});

test('estimate adds Whisper only when the show needs it', () => {
  const e = makeEstimator([run({ inputTokens: 50_000, outputTokens: 10_000 })]);
  const plain = estimate(e, 'kostos', { inputTokens: 50_000, needsWhisper: false, durationSec: 11_000 });
  assert.equal(plain.whisperUsd, 0);
  assert.equal(plain.totalUsd, claudeCost(50_000, 10_000));
  const w = estimate(e, 'kostos', { inputTokens: null, needsWhisper: true, durationSec: 11_000 });
  assert.equal(w.inputTokens, 50_000);
  assert.equal(w.whisperUsd, whisperCost(11_000));
  assert.equal(w.totalUsd, w.whisperUsd + w.claudeUsd);
});

test('Budget refuses every paid step without --spend', () => {
  const b = new Budget(false, 100);
  const r = b.check(0.01);
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /--spend/);
});

test('Budget allows spending up to the cap and refuses the call that would cross it', () => {
  const b = new Budget(true, DEFAULT_MAX_USD);
  assert.equal(DEFAULT_MAX_USD, 2);
  assert.deepEqual(b.check(0.5), { ok: true });
  b.record(0.5);
  b.record(1.2);
  assert.deepEqual(b.check(0.3), { ok: true }); // exactly at the cap is fine
  const r = b.check(0.31);
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /over budget/);
  assert.equal(b.remaining.toFixed(2), '0.30');
});

test('Budget rejects a nonsense cap', () => {
  assert.throws(() => new Budget(true, Number.NaN));
  assert.throws(() => new Budget(true, -1));
});

test('planSpend takes episodes in order until the cap, deferring what does not fit', () => {
  const items = [{ id: 'a', estUsd: 0.4 }, { id: 'b', estUsd: 1.5 }, { id: 'c', estUsd: 0.3 }];
  const p = planSpend(items, 1);
  assert.deepEqual(p.fits.map((i) => i.id), ['a', 'c']);
  assert.deepEqual(p.deferred.map((i) => i.id), ['b']);
  assert.equal(p.totalUsd.toFixed(2), '0.70');
  // The October batch: 10 episodes for $3.52 would not fit a default $2 run.
  const october = Array.from({ length: 10 }, (_, i) => ({ id: String(i), estUsd: 0.352 }));
  assert.equal(planSpend(october, DEFAULT_MAX_USD).fits.length, 5);
});

test('Whisper chunking stays under the upload limit, and segments become json3 events', () => {
  assert.deepEqual(planChunks(100, 10, 24), [[0, 100]]);
  const chunks = planChunks(11_000, 90 * 1024 * 1024);
  assert.equal(chunks.length, 4);
  assert.equal(chunks.reduce((a, [, d]) => a + d, 0), 11_000);
  assert.deepEqual(segmentsToJson3([{ start: 1.5, end: 3, text: ' Ravens plus three ' }, { start: 4, end: 5, text: '  ' }]), {
    events: [{ tStartMs: 1500, dDurationMs: 1500, segs: [{ utf8: 'Ravens plus three' }] }],
  });
});

describe('xBudget — the X daily cap', () => {
  it('X gets the smaller of what the run has left and what the day has left', () => {
    const run = new Budget(true, 2);
    assert.equal(xBudget(run, 10, 0).maxUsd, 2);
    assert.equal(xBudget(run, 10, 9.25).maxUsd, 0.75);
    assert.equal(xBudget(run, 10, 12).maxUsd, 0);
    run.record(1.5);
    assert.equal(xBudget(run, 10, 0).maxUsd, 0.5);
    assert.equal(xBudget(run, null, 50).maxUsd, 0.5, 'no daily cap: the run cap alone');
    assert.equal(xBudget(new Budget(false, 2), 10, 0).check(0.01).ok, false, 'still needs --spend');
  });
  it('the day starts at midnight US Eastern (EDT and EST)', () => {
    assert.equal(etDayStart(new Date('2026-10-20T19:00:00Z')), '2026-10-20T04:00:00.000Z');
    assert.equal(etDayStart(new Date('2026-10-21T03:30:00Z')), '2026-10-20T04:00:00.000Z');
    assert.equal(etDayStart(new Date('2026-12-01T12:00:00Z')), '2026-12-01T05:00:00.000Z');
  });
});
