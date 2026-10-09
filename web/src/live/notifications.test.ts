/**
 * The Inbox's data path: rows → Notices, the store's live arrival / mark-all-read,
 * and day grouping — with no network.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { markAllNoticesRead, markNoticeRead, rowToNotice, type NotificationRow } from './notifications';
import { initialState, reducer } from '../prototype/store';
import { noticesByDay } from '../domain/derive';
import { fmtDay } from '../domain/format';
import type { Notice } from '../domain/types';

const row = (over: Partial<NotificationRow> = {}): NotificationRow => ({
  id: 'n1', kind: 'new_call', title: 'Kostos called Ravens +3.5.', body: 'See the reasoning and current line.',
  idea_id: 'idea-1', handicapper_id: 'uuid-kostos', read_at: null, created_at: '2026-10-08T14:00:00Z', ...over,
});
const slugOf = (id: string) => (id === 'uuid-kostos' ? 'kostos' : id);

describe('rowToNotice', () => {
  it('maps a row, with the handicapper as its slug', () => {
    expect(rowToNotice(row(), slugOf)).toEqual({
      id: 'n1', kind: 'new_call', title: 'Kostos called Ravens +3.5.', body: 'See the reasoning and current line.',
      postedAt: '2026-10-08T14:00:00Z', ideaId: 'idea-1', handicapperId: 'kostos',
    });
  });
  it('read_at means read; missing targets stay off', () => {
    const n = rowToNotice(row({ kind: 'daily', idea_id: null, handicapper_id: null, read_at: '2026-10-08T15:00:00Z' }), slugOf)!;
    expect(n.read).toBe(true);
    expect('ideaId' in n || 'handicapperId' in n).toBe(false);
  });
  it('drops kinds this app doesn’t know (the enum keeps old values)', () => {
    expect(rowToNotice(row({ kind: 'reply' }), slugOf)).toBeNull();
    for (const k of ['new_call', 'line_moved', 'result', 'daily']) expect(rowToNotice(row({ kind: k }), slugOf)?.kind).toBe(k);
  });
});

describe('mark read', () => {
  function fakeSb() {
    const calls: { table: string; patch: unknown; filters: string[] }[] = [];
    const sb = {
      from: (table: string) => {
        const c = { table, patch: null as unknown, filters: [] as string[] };
        calls.push(c);
        const b = {
          update: (p: unknown) => ((c.patch = p), b),
          eq: (k: string, v: string) => (c.filters.push(`${k}=eq.${v}`), b),
          is: (k: string, v: null) => (c.filters.push(`${k}=is.${v}`), b),
          then: (res: (v: { error: null }) => void) => res({ error: null }),
        };
        return b;
      },
    } as unknown as SupabaseClient;
    return { sb, calls };
  }

  it('one: only that row, only if still unread, only read_at', async () => {
    const { sb, calls } = fakeSb();
    expect(await markNoticeRead(sb, 'n1')).toEqual({ error: null });
    expect(calls[0].table).toBe('notifications');
    expect(Object.keys(calls[0].patch as object)).toEqual(['read_at']);
    expect(calls[0].filters).toEqual(['id=eq.n1', 'read_at=is.null']);
  });
  it('all: your unread rows', async () => {
    const { sb, calls } = fakeSb();
    await markAllNoticesRead(sb, 'user_1');
    expect(calls[0].filters).toEqual(['user_id=eq.user_1', 'read_at=is.null']);
  });
});

describe('store', () => {
  const n = (id: string, postedAt: string, read = false): Notice => ({ id, kind: 'result', title: `t-${id}`, body: 'b', postedAt, read });
  const live = () => reducer(reducer(initialState(), { type: 'seed', me: 'user_1', episodes: [], moments: [], ideas: [] }), { type: 'notices', notices: [n('a', '2026-10-08T10:00:00Z', true)] });

  it('a new alert lands on top, with its own toast, once', () => {
    let s = reducer(live(), { type: 'noticesArrived', notices: [{ ...n('b', '2026-10-08T12:00:00Z'), ideaId: 'i-1' }] });
    expect(s.notices.map((x) => x.id)).toEqual(['b', 'a']);
    expect(s.toast).toMatchObject({ title: 't-b', body: 'b', ideaId: 'i-1' });
    const again = reducer(s, { type: 'noticesArrived', notices: [n('b', '2026-10-08T12:00:00Z')] });
    expect(again).toBe(s);
  });
  it('a burst is one toast that counts them, final whistles named first', () => {
    const burst: Notice[] = [
      { id: 'c1', kind: 'new_call', title: 'Kostos called Ravens +3.5.', body: '', postedAt: '2026-10-08T12:00:00Z' },
      { id: 'd1', kind: 'daily', title: 'The Daily ROAR', body: '', postedAt: '2026-10-08T12:00:00Z' },
      { id: 'r1', kind: 'result', title: 'Final whistle: White Sox ML won.', body: '', postedAt: '2026-10-08T12:00:00Z' },
    ];
    const s = reducer(live(), { type: 'noticesArrived', notices: burst });
    expect(s.notices.length).toBe(4);
    expect(s.toast).toMatchObject({ title: '3 new alerts', body: 'Final whistle: White Sox ML won. Kostos called Ravens +3.5. And 1 more in your Inbox.' });
    expect(s.toast?.ideaId).toBeUndefined();
  });
  it('mark all read clears the unread count', () => {
    let s = reducer(live(), { type: 'noticesArrived', notices: [n('b', '2026-10-08T12:00:00Z')] });
    expect(s.notices.filter((x) => !x.read).length).toBe(1);
    s = reducer(s, { type: 'readAllNotices' });
    expect(s.notices.filter((x) => !x.read).length).toBe(0);
    expect(reducer(s, { type: 'readAllNotices' })).toBe(s);
  });
});

describe('by day (US Eastern)', () => {
  const NOW = Date.parse('2026-10-08T14:10:00Z'); // Thu Oct 8, 10:10 ET
  it('labels Today, Yesterday, then the date', () => {
    expect(fmtDay('2026-10-08T05:00:00Z', NOW)).toBe('Today');
    expect(fmtDay('2026-10-08T02:30:00Z', NOW)).toBe('Yesterday'); // 10:30pm ET on the 7th
    expect(fmtDay('2026-10-05T03:10:00Z', NOW)).toBe('Sun, Oct 4');
  });
  it('groups newest first', () => {
    const ns: Notice[] = [
      { id: 'y', kind: 'daily', title: '', body: '', postedAt: '2026-10-07T20:00:00Z' },
      { id: 't2', kind: 'new_call', title: '', body: '', postedAt: '2026-10-08T13:00:00Z' },
      { id: 't1', kind: 'new_call', title: '', body: '', postedAt: '2026-10-08T14:00:00Z' },
    ];
    expect(noticesByDay(ns, NOW).map((d) => [d.label, d.notices.map((x) => x.id)])).toEqual([
      ['Today', ['t1', 't2']],
      ['Yesterday', ['y']],
    ]);
  });
});
