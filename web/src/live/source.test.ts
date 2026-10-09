/** The DataSource contract, checked on the fixtures adapter, plus the router carrying live ids. */
import { describe, expect, it } from 'vitest';
import * as fx from '../fixtures';
import { parse } from '../prototype/router';
import { fixturesSource } from './source';

describe('fixturesSource', () => {
  it('lists every fixture moment and idea, newest first', async () => {
    const page = await fixturesSource.listBets();
    expect(page.moments).toHaveLength(fx.moments.length);
    expect(new Set(page.ideas.map((i) => i.id))).toEqual(new Set(fx.ideas.map((i) => i.id)));
    const t = page.moments.map((m) => Date.parse(m.postedAt));
    expect([...t].sort((a, b) => b - a)).toEqual(t);
    expect(page.episodes).toEqual([fx.episode]);
    expect(page.nextCursor).toBeNull();
    expect(fixturesSource.linesAreSample).toBe(true);
    expect(fixturesSource.social).toBeNull();
  });

  it('filters by handicapper slug and since; pages by cursor', async () => {
    const femi = await fixturesSource.listBets({ handicapperIds: ['abebefe'] });
    expect(femi.moments.map((m) => m.id)).toEqual(['m-femi']);
    expect(femi.ideas.map((i) => i.id)).toEqual(['i-femi']);
    expect(femi.episodes).toEqual([]);

    const late = await fixturesSource.listBets({ since: '2026-10-08T13:55:00Z' });
    expect(late.moments.every((m) => Date.parse(m.postedAt) >= Date.parse('2026-10-08T13:55:00Z'))).toBe(true);

    const p1 = await fixturesSource.listBets({ limit: 4 });
    const p2 = await fixturesSource.listBets({ limit: 4, cursor: p1.nextCursor });
    expect(p1.moments).toHaveLength(4);
    expect(p2.moments.map((m) => m.id).some((id) => p1.moments.some((m) => m.id === id))).toBe(false);
  });

  it('getIdea returns the idea with its moment, episode and siblings', async () => {
    const d = (await fixturesSource.getIdea('i-teaser'))!;
    expect(d.moment.id).toBe('m-teaser');
    expect(d.episode).toBe(fx.episode);
    expect(d.siblings.map((s) => s.id).sort()).toEqual(['i-dallas-lean', 'i-teaser']);
    expect(await fixturesSource.getIdea('nope')).toBeNull();
    expect(fixturesSource.videoAt(fx.episode, 10658)).toBe(fx.videoAt(10658));
  });
});

describe('router', () => {
  it('carries UUID ids for ideas and moment threads unchanged', () => {
    const id = '6c4ad2f2-bfed-4e39-afbf-bee927c7e327';
    expect(parse(`#/idea/${id}`)).toEqual({ name: 'idea', id });
    expect(parse(`#/thread/moment/${id}`)).toEqual({ name: 'thread', kind: 'moment', id });
  });
});
