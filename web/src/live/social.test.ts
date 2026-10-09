/**
 * Social writes against a tiny in-memory stand-in for the Supabase query builder.
 * It mimics what the database does for these tables: author_id/user_id default to
 * the signed-in user, unique (idea_id, author_id) on takes, unique reactions, and
 * the private.take_counts / reply_counts triggers (counts recomputed on read).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { castVote, deleteTake, isReactionEmoji, loadIdeaThread, postReply, postTake, reactionMap, rowToReply, rowToTake, setReaction, type TakeRow } from './social';

type Row = Record<string, unknown>;

function fakeDb(viewer: string) {
  const tables: Record<string, Row[]> = { takes: [], replies: [], reactions: [], profiles: [{ id: viewer, handle: 'me', display_name: 'Me', hue: '#000000' }] };
  let seq = 0;
  const now = () => new Date(Date.UTC(2026, 9, 9, 12, 0, seq++)).toISOString();
  const calls: string[] = [];

  const counts = (ideaId: string) => {
    const takes = tables.takes.filter((t) => t.idea_id === ideaId);
    const takeIds = new Set(takes.map((t) => t.id));
    return {
      tails: takes.filter((t) => t.action === 'tail').length,
      fades: takes.filter((t) => t.action === 'fade').length,
      comments: takes.filter((t) => t.text && !t.is_private).length + tables.replies.filter((r) => takeIds.has(r.take_id)).length,
    };
  };

  function from(table: string) {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Row = {};
    const filters: [string, string, unknown][] = [];
    let mode: 'many' | 'single' | 'maybe' = 'many';
    const b = {
      select: () => b,
      insert: (row: Row) => ((op = 'insert'), (payload = row), b),
      update: (patch: Row) => ((op = 'update'), (payload = patch), b),
      delete: () => ((op = 'delete'), b),
      eq: (c: string, v: unknown) => (filters.push(['eq', c, v]), b),
      in: (c: string, v: unknown[]) => (filters.push(['in', c, v]), b),
      order: () => b,
      single: () => ((mode = 'single'), b),
      maybeSingle: () => ((mode = 'maybe'), b),
      then: (ok: (r: { data: unknown; error: unknown }) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    const match = (r: Row) => filters.every(([k, c, v]) => (k === 'eq' ? r[c] === v : (v as unknown[]).includes(r[c])));
    function run(): { data: unknown; error: unknown } {
      calls.push(`${op} ${table}`);
      if (table === 'bet_ideas') {
        const id = filters.find(([, c]) => c === 'id')?.[2] as string;
        return { data: { ...counts(id) }, error: null };
      }
      if (table === 'reaction_counts') return { data: [], error: null };
      const rows = (tables[table] ??= []);
      let out: Row[] = [];
      if (op === 'select') out = rows.filter(match);
      if (op === 'insert') {
        const row: Row = { id: `id-${seq}`, created_at: now(), ...payload };
        if (table === 'takes') {
          Object.assign(row, { author_id: viewer, updated_at: row.created_at, action: payload.action ?? null, text: payload.text ?? null, is_private: payload.is_private ?? true });
          if (rows.some((r) => r.idea_id === row.idea_id && r.author_id === viewer)) return { data: null, error: { code: '23505', message: 'duplicate' } };
        }
        if (table === 'replies') Object.assign(row, { author_id: viewer, take_id: payload.take_id ?? null, moment_id: payload.moment_id ?? null });
        if (table === 'reactions') {
          row.user_id = viewer;
          if (rows.some((r) => r.target_id === row.target_id && r.emoji === row.emoji && r.user_id === viewer)) return { data: null, error: { code: '23505', message: 'duplicate' } };
        }
        rows.push(row);
        out = [row];
      }
      if (op === 'update') {
        out = rows.filter(match);
        out.forEach((r) => Object.assign(r, payload, table === 'takes' ? { updated_at: now() } : {}));
      }
      if (op === 'delete') {
        out = rows.filter(match);
        tables[table] = rows.filter((r) => !match(r));
      }
      if (mode === 'many') return { data: out.map((r) => ({ ...r })), error: null };
      if (mode === 'maybe') return { data: out[0] ? { ...out[0] } : null, error: null };
      return out.length === 1 ? { data: { ...out[0] }, error: null } : { data: null, error: { code: 'PGRST116', message: 'not one row' } };
    }
    return b;
  }
  return { sb: { from } as unknown as SupabaseClient, tables, calls };
}

const ME = 'user_me';
const IDEA = '172c18d5-2f8d-410e-ad23-5138ad4dde53';

describe('castVote', () => {
  it('first vote inserts a private take; switching updates it; counts come from the "trigger"', async () => {
    const db = fakeDb(ME);
    expect(await castVote(db.sb, ME, IDEA, 'tail')).toEqual({ error: null, counts: { tails: 1, fades: 0, comments: 0 } });
    expect(db.tables.takes).toHaveLength(1);
    expect(db.tables.takes[0]).toMatchObject({ idea_id: IDEA, author_id: ME, action: 'tail', is_private: true });
    // The insert never sends author_id (the column default does) and never upserts.
    expect(await castVote(db.sb, ME, IDEA, 'fade')).toEqual({ error: null, counts: { tails: 0, fades: 1, comments: 0 } });
    expect(db.tables.takes).toHaveLength(1);
  });

  it('clearing a vote deletes a bare take but keeps one with a note', async () => {
    const db = fakeDb(ME);
    await castVote(db.sb, ME, IDEA, 'tail');
    await castVote(db.sb, ME, IDEA, null);
    expect(db.tables.takes).toHaveLength(0);

    await castVote(db.sb, ME, IDEA, 'tail');
    await postTake(db.sb, ME, IDEA, 'Hook matters.');
    const r = await castVote(db.sb, ME, IDEA, null);
    expect(r.counts).toEqual({ tails: 0, fades: 0, comments: 1 });
    expect(db.tables.takes[0]).toMatchObject({ action: null, text: 'Hook matters.', is_private: false });
  });

  it('same vote twice is a no-op write', async () => {
    const db = fakeDb(ME);
    await castVote(db.sb, ME, IDEA, 'tail');
    const before = db.calls.length;
    await castVote(db.sb, ME, IDEA, 'tail');
    expect(db.calls.slice(before)).toEqual(['select takes', 'select bet_ideas']);
  });
});

describe('postTake / replies / reactions', () => {
  it('posting a note makes the take public and counts as a comment', async () => {
    const db = fakeDb(ME);
    await castVote(db.sb, ME, IDEA, 'fade');
    const r = await postTake(db.sb, ME, IDEA, '  Backup QB on the road.  ');
    expect(r.error).toBeNull();
    expect(r.take).toMatchObject({ ideaId: IDEA, authorId: ME, action: 'fade', text: 'Backup QB on the road.' });
    expect(r.take!.private).toBeUndefined();
    expect(r.counts).toEqual({ tails: 0, fades: 1, comments: 1 });
  });

  it('rejects empty and too-long notes without writing', async () => {
    const db = fakeDb(ME);
    expect((await postTake(db.sb, ME, IDEA, '   ')).error).toMatch(/Write something/);
    expect((await postTake(db.sb, ME, IDEA, 'x'.repeat(1001))).error).toMatch(/1,000/);
    expect(db.calls).toEqual([]);
  });

  it('replies on a take bump the idea’s comments; thread loads them', async () => {
    const db = fakeDb(ME);
    const { take } = await postTake(db.sb, ME, IDEA, 'Tailing.');
    const rep = await postReply(db.sb, { kind: 'take', id: take!.id }, 'Same.');
    expect(rep.reply).toMatchObject({ parent: { kind: 'take', id: take!.id }, authorId: ME, text: 'Same.' });
    const thread = await loadIdeaThread(db.sb, IDEA);
    expect(thread.error).toBeNull();
    expect(thread.takes.map((t) => t.text)).toEqual(['Tailing.']);
    expect(thread.replies.map((r) => r.text)).toEqual(['Same.']);
    expect(thread.people).toEqual([{ id: ME, kind: 'user', name: 'Me', handle: 'me', hue: '#000000' }]);
    expect((await deleteTake(db.sb, take!.id)).counts).toEqual({ tails: 0, fades: 0, comments: 0 });
  });

  it('reactions: only the allowed emoji; adding twice is fine; removing deletes yours', async () => {
    const db = fakeDb(ME);
    const target = { kind: 'moment' as const, id: 'b6950061-982a-432a-a432-daa88033595b' };
    expect((await setReaction(db.sb, ME, target, '🍕', true)).error).toMatch(/isn’t available/);
    expect(await setReaction(db.sb, ME, target, '🔥', true)).toEqual({ error: null });
    expect(await setReaction(db.sb, ME, target, '🔥', true)).toEqual({ error: null });
    expect(db.tables.reactions).toHaveLength(1);
    await setReaction(db.sb, ME, target, '🔥', false);
    expect(db.tables.reactions).toHaveLength(0);
    expect(isReactionEmoji('🤡')).toBe(true);
  });
});

describe('row mappers', () => {
  const take: TakeRow = { id: 't1', idea_id: IDEA, author_id: ME, action: 'tail', text: null, is_private: true, created_at: '2026-10-09T12:00:00Z', updated_at: '2026-10-09T12:05:00Z' };
  it('a bare private vote', () => {
    expect(rowToTake(take)).toEqual({ id: 't1', ideaId: IDEA, authorId: ME, action: 'tail', postedAt: '2026-10-09T12:05:00Z', reactions: {}, private: true });
  });
  it('reaction counts attach by target', () => {
    const counts = reactionMap([
      { target_kind: 'take', target_id: 't1', emoji: '🔥', n: 3 },
      { target_kind: 'take', target_id: 't1', emoji: '💰', n: 1 },
      { target_kind: 'reply', target_id: 'r1', emoji: '🧠', n: 2 },
    ]);
    expect(rowToTake(take, counts).reactions).toEqual({ '🔥': 3, '💰': 1 });
    expect(rowToReply({ id: 'r1', parent_kind: 'moment', take_id: null, moment_id: 'm1', author_id: ME, text: 'hi', created_at: 'x' }, counts)).toEqual({
      id: 'r1',
      parent: { kind: 'moment', id: 'm1' },
      authorId: ME,
      text: 'hi',
      postedAt: 'x',
      reactions: { '🧠': 2 },
    });
  });
});
