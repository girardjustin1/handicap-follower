/**
 * Friends-beta polish: feedback notes, account saves, take-by-id links and the
 * kickoff vote lock — the pure parts, plus each Supabase call against a small
 * recording stand-in for the query builder (what was sent, and how errors map).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, cleanNote, demoFeedbackApi, entryFromRow, liveFeedbackApi, sendErrorText, type FeedbackRow } from './feedback';
import { addSave, importSaves, loadSaves, removeSave, rowToSaved } from './saves';
import { castVote, isVotingClosedError, loadTake, VOTING_CLOSED } from './social';
import { votingClosed } from '../domain/derive';
import { parse, toHash } from '../prototype/router';
import { routeLabel } from '../prototype/manifest';
import * as fx from '../fixtures';

type Call = { table?: string; rpc?: string; op: string; payload?: unknown; filters: [string, unknown][]; opts?: unknown };

/** Records every call; answers with `reply(call)`. */
function recorder(reply: (c: Call) => { data: unknown; error: unknown } = () => ({ data: null, error: null })) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const c: Call = { table, op: 'select', filters: [] };
    const b = {
      select: () => b,
      insert: (p: unknown) => ((c.op = 'insert'), (c.payload = p), b),
      upsert: (p: unknown, o: unknown) => ((c.op = 'upsert'), (c.payload = p), (c.opts = o), b),
      update: (p: unknown) => ((c.op = 'update'), (c.payload = p), b),
      delete: () => ((c.op = 'delete'), b),
      eq: (k: string, v: unknown) => (c.filters.push([k, v]), b),
      order: () => b,
      limit: () => b,
      maybeSingle: () => b,
      single: () => b,
      then: (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) => {
        calls.push(c);
        return Promise.resolve(reply(c)).then(ok, bad);
      },
    };
    return b;
  };
  const rpc = (fn: string) => {
    const c: Call = { rpc: fn, op: 'rpc', filters: [] };
    calls.push(c);
    return Promise.resolve(reply(c));
  };
  return { sb: { from, rpc } as unknown as SupabaseClient, calls };
}

// ---- feedback -----------------------------------------------------------------------

describe('feedback', () => {
  it('needs a note or a face, trims, and caps the length', () => {
    expect(cleanNote({ mood: null, text: '   ' }).error).toMatch(/note or pick a face/);
    expect(cleanNote({ mood: '🙂', text: '  ' })).toEqual({ mood: '🙂', text: null, error: null });
    expect(cleanNote({ mood: null, text: ' hi ' })).toEqual({ mood: null, text: 'hi', error: null });
    expect(cleanNote({ mood: '🤡' as never, text: 'x' }).mood).toBeNull();
    expect(cleanNote({ mood: null, text: 'x'.repeat(4001) }).error).toMatch(/4,000/);
  });

  it('sends one insert without asking for the row back (the sender can’t read it)', async () => {
    const db = recorder();
    const api = liveFeedbackApi(db.sb);
    expect(await api.send({ mood: '😍', text: ' Love it ', screen: 'Feed', route: '#/feed' })).toEqual({ ok: true });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]).toMatchObject({ table: 'feedback', op: 'insert', payload: { screen: 'Feed', route: '#/feed', mood: '😍', text: 'Love it', app_version: APP_VERSION } });
    expect(db.calls[0].payload).not.toHaveProperty('user_id');
    expect(APP_VERSION).toMatch(/^web@/);
  });

  it('turns database errors into sentences', async () => {
    expect(sendErrorText({ code: '23514', message: 'too much feedback at once' })).toMatch(/a lot of feedback/);
    expect(sendErrorText({ code: '23503' })).toMatch(/profile/);
    const db = recorder(() => ({ data: null, error: { code: '42501', message: 'new row violates row-level security' } }));
    expect(await liveFeedbackApi(db.sb).send({ mood: null, text: 'x', screen: 'Feed', route: '' })).toEqual({ ok: false, error: 'Sign in to send feedback.' });
  });

  it('lists only for admins: is_admin() first, then the rows with who sent them', async () => {
    const row: FeedbackRow = { id: 'f1', user_id: 'user_a', screen: 'Board', route: '#/board', mood: '😕', text: null, app_version: 'web@abc1234', created_at: '2026-10-09T12:00:00Z', profiles: { handle: 'sam', display_name: 'Sam O' } };
    const admin = recorder((c) => (c.rpc ? { data: true, error: null } : { data: [row], error: null }));
    expect(await liveFeedbackApi(admin.sb).list()).toEqual([entryFromRow(row)]);
    expect(entryFromRow(row)).toMatchObject({ mood: '😕', text: null, from: { id: 'user_a', name: 'Sam O', handle: 'sam' } });
    const friend = recorder((c) => (c.rpc ? { data: false, error: null } : { data: [row], error: null }));
    await expect(liveFeedbackApi(friend.sb).list()).rejects.toMatchObject({ code: '42501' });
    expect(friend.calls.map((c) => c.rpc ?? c.table)).toEqual(['is_admin']);
  });

  it('demo: sends into the in-memory list; non-admin is refused', async () => {
    const api = demoFeedbackApi({ items: [], delayMs: 0 });
    expect(await api.send({ mood: null, text: 'hello', screen: 'Feed', route: '#/feed' })).toEqual({ ok: true });
    expect((await api.list()).map((x) => x.text)).toEqual(['hello']);
    await expect(demoFeedbackApi({ admin: false, delayMs: 0 }).list()).rejects.toMatchObject({ code: '42501' });
  });

  it('has a route and a label', () => {
    expect(parse('#/feedback')).toEqual({ name: 'feedback' });
    expect(toHash({ name: 'feedback' })).toBe('#/feedback');
    expect(routeLabel({ name: 'feedback' })).toBe('Feedback (owner)');
  });
});

// ---- saves --------------------------------------------------------------------------

describe('saves', () => {
  it('maps the table’s bet/moment/game to the app’s idea/moment/game', () => {
    expect(rowToSaved({ kind: 'bet', target_id: 'x', created_at: 't' })).toEqual({ kind: 'idea', id: 'x', savedAt: 't' });
    expect(rowToSaved({ kind: 'game', target_id: 'nfl-tb-dal-202610090015', created_at: 't' })).toEqual({ kind: 'game', id: 'nfl-tb-dal-202610090015', savedAt: 't' });
    expect(rowToSaved({ kind: 'capper', target_id: 'x', created_at: 't' })).toBeNull();
  });

  it('loads, adds (a duplicate is fine), and removes by kind + id', async () => {
    const db = recorder((c) =>
      c.op === 'select'
        ? { data: [{ kind: 'bet', target_id: 'i1', created_at: '2026-10-09T10:00:00Z' }, { kind: 'odd', target_id: 'x', created_at: '' }], error: null }
        : c.op === 'insert' && (c.payload as { target_id: string }).target_id === 'dup'
          ? { data: null, error: { code: '23505', message: 'duplicate' } }
          : { data: null, error: null },
    );
    expect(await loadSaves(db.sb)).toEqual([{ kind: 'idea', id: 'i1', savedAt: '2026-10-09T10:00:00Z' }]);
    expect(await addSave(db.sb, 'idea', 'i2')).toEqual({ error: null });
    expect(await addSave(db.sb, 'moment', 'dup')).toEqual({ error: null });
    expect(await removeSave(db.sb, 'idea', 'i2')).toEqual({ error: null });
    expect(db.calls.slice(1).map((c) => [c.op, c.payload, c.filters])).toEqual([
      ['insert', { kind: 'bet', target_id: 'i2' }, []],
      ['insert', { kind: 'moment', target_id: 'dup' }, []],
      ['delete', undefined, [['kind', 'bet'], ['target_id', 'i2']]],
    ]);
  });

  it('imports device saves once, keeping their times (future ones become now), skipping duplicates', async () => {
    const db = recorder();
    const past = '2026-10-01T09:00:00.000Z';
    await importSaves(db.sb, [
      { kind: 'idea', id: 'i1', savedAt: past },
      { kind: 'game', id: 'tb-dal-2026-10-08', savedAt: '2999-01-01T00:00:00Z' },
      { kind: 'moment', id: 'x'.repeat(121), savedAt: past },
    ]);
    const [c] = db.calls;
    expect(c.op).toBe('upsert');
    expect(c.opts).toEqual({ onConflict: 'user_id,kind,target_id', ignoreDuplicates: true });
    const rows = c.payload as { kind: string; target_id: string; created_at: string }[];
    expect(rows.map((r) => [r.kind, r.target_id])).toEqual([['bet', 'i1'], ['game', 'tb-dal-2026-10-08']]);
    expect(rows[0].created_at).toBe(past);
    expect(Date.parse(rows[1].created_at)).toBeLessThanOrEqual(Date.now());
    expect((await importSaves(db.sb, [])).error).toBeNull();
    expect(db.calls).toHaveLength(1);
  });
});

// ---- takes by id and the kickoff lock --------------------------------------------------

describe('take links', () => {
  const ID = '6c4ad2f2-bfed-4e39-afbf-bee927c7e327';
  it('loads one take by id; a non-uuid or hidden one is null', async () => {
    const row = { id: ID, idea_id: 'idea-1', author_id: 'user_a', action: 'tail', text: 'yes', is_private: false, created_at: 't0', updated_at: 't1' };
    const db = recorder(() => ({ data: row, error: null }));
    expect(await loadTake(db.sb, ID)).toEqual({ take: { id: ID, ideaId: 'idea-1', authorId: 'user_a', action: 'tail', text: 'yes', postedAt: 't1', reactions: {} }, error: null });
    expect(db.calls[0].filters).toEqual([['id', ID]]);
    expect(await loadTake(recorder(() => ({ data: null, error: null })).sb, ID)).toEqual({ take: null, error: null });
    const none = recorder();
    expect(await loadTake(none.sb, 't-sam')).toEqual({ take: null, error: null });
    expect(none.calls).toHaveLength(0);
  });
});

describe('voting closes at kickoff', () => {
  const ravens = fx.ideas.find((i) => i.id === 'i-ravens')!;
  const kickoff = Date.parse(ravens.legs[0].game.startsAt);
  it('is open before the first leg starts and closed from kickoff, or once graded', () => {
    expect(votingClosed(ravens, kickoff - 1)).toBe(false);
    expect(votingClosed(ravens, kickoff)).toBe(true);
    expect(votingClosed({ ...ravens, result: 'won' }, kickoff - 60_000)).toBe(true);
    const teaser = fx.ideas.find((i) => i.legs.length > 1)!;
    const first = Math.min(...teaser.legs.map((l) => Date.parse(l.game.startsAt)));
    expect(votingClosed(teaser, first)).toBe(true);
  });

  it('the database’s refusal reads “Voting closed at kickoff.”', async () => {
    const refused = { code: 'P0001', message: 'voting_closed', hint: 'Tail and fade lock at kickoff.' };
    expect(isVotingClosedError(refused)).toBe(true);
    expect(isVotingClosedError({ code: 'P0001', message: 'other' })).toBe(false);
    const db = recorder((c) => (c.op === 'select' ? { data: null, error: null } : { data: null, error: refused }));
    expect(await castVote(db.sb, 'user_a', 'idea-1', 'tail')).toEqual({ error: VOTING_CLOSED });
  });
});
