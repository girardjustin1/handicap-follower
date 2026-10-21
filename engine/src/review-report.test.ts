import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decisions, report, summarize } from './review-report.ts';

const idea = (id: string, confidence: number, extra = {}) => [id, { id, extraction_confidence: confidence, match_status: 'matched', bet_type: 'spread', attribution: 'own', handicapper_id: 'h', name: 'Kostos', ...extra }] as const;
const log = (idea_id: string, action: string, note: string | null = null, at = '2026-10-20T12:00:00Z', actor_id = 'user_owner') => ({ idea_id, action, note, created_at: at, actor_id });

describe('review report', () => {
  it('counts only one-by-one decisions, the last per idea, leans and bulk rules left out', () => {
    const ideas = new Map([idea('a', 0.7), idea('b', 0.65), idea('c', 0.55), idea('d', 0.7, { attribution: 'lean' }), idea('e', 0.6)]);
    const ds = decisions([
      log('a', 'confirm'),
      log('b', 'reject', '[reason:played] recap'), log('b', 'undo', null, '2026-10-20T12:01:00Z'),
      log('c', 'reject', '[reason:not_bet]'),
      log('d', 'confirm'),
      log('e', 'confirm', 'Bulk confirm approved by the owner on 2026-10-20: …'),
      log('a', 'edit', null, '2026-10-19T00:00:00Z', 'engine:load'),
      log('c', 'reject', '[reason:duplicate] Owner rule 2026-10-20: the same pick…', '2026-10-21T00:00:00Z'),
      log('a', 'reject', '[reason:duplicate] Same pick as …', '2026-10-21T00:00:00Z', 'engine:dedupe'),
    ], ideas);
    assert.deepEqual(ds.map((d) => [d.action, d.reason]).sort(), [['confirm', null], ['reject', 'not_bet']]);
  });
  it('flags a band only with enough decisions, nearly all confirms', () => {
    const many = Array.from({ length: 12 }, (_, k) => ({ action: k === 0 ? 'reject' as const : 'confirm' as const, confidence: 0.72, capper: 'Kostos', matched: true, reason: null }));
    assert.match(report(many, 't'), /0\.70–0\.74: you confirmed 11 of 12/);
    assert.match(report(many.slice(0, 5), 't'), /Not enough decisions yet/);
    const card = summarize(many, 'Oct 13 – Oct 19');
    assert.equal(card.confirmed, 11);
    assert.deepEqual(card.bands.find((b) => b.label === '0.70–0.74'), { label: '0.70–0.74', decisions: 12, confirmed: 11 });
    assert.equal(card.suggestions.length, 1);
  });
});
