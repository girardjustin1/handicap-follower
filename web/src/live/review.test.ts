/**
 * Review queue: mapping a recorded review_queue response (live/__fixtures__/review.sample.json:
 * 5 of the 109 needs_review ideas, Oct 9 2026 — public sports data, no user rows), the
 * patch / draft helpers, and the demo API's confirm / fix / reject / undo rules.
 */
import { describe, expect, it } from 'vitest';
import sample from './__fixtures__/review.sample.json';
import {
  applyPatch,
  demoItem,
  demoReviewApi,
  draftOf,
  filterOptions,
  isEmptyPatch,
  itemFromRow,
  matchesFilters,
  parseNumber,
  patchFromDraft,
  patchToRpc,
  reviewErrorText,
  validateDraft,
  whyFlagged,
  type ReviewQueueRow,
} from './review';
import { handicappers } from '../fixtures';
import { ideaTitle } from '../domain/derive';

const page = sample as unknown as ReviewQueueRow;
const items = page.items.map(itemFromRow);
const byId = (id: string) => items.find((x) => x.idea.id === id)!;

const NEBRASKA = 'b9363897-d227-4c27-a551-6a12287c2a6e'; // Kanell lean on Kostos's show, Nebraska +7.5
const SACKS = '9924069f-a5f8-4f71-b757-4d302ca72b7f'; // All In: Will Anderson sacks, ambiguous
const OVER = 'd35c2aeb-fdd6-45f6-a490-da00e669a558'; // Jim Bowden (guest, no profile), over, no stated line
const SOX = '9c043a93-5cce-49fe-82c6-3ea8af68ae29'; // All In: White Sox live ML, unmatched

describe('itemFromRow', () => {
  it('maps every row to a needs_review item with its moment, episode and author', () => {
    expect(items).toHaveLength(5);
    for (const it of items) {
      expect(it.status).toBe('needs_review');
      expect(it.moment.id).toBe(it.idea.momentId);
      expect(it.moment.ideaIds).toEqual([it.idea.id]);
      expect(it.episode?.id).toBe((it.moment.source as { episodeId: string }).episodeId);
      expect(['kostos', 'allin']).toContain(it.handicapper.id);
      expect(it.sample).toBe(false);
      expect(it.legIds).toHaveLength(it.idea.legs.length);
    }
  });

  it('links the ▶ to the video at the moment', () => {
    expect(byId(NEBRASKA).momentUrl).toBe('https://www.youtube.com/watch?v=50fRfu9KmRE&t=6879s');
  });

  it('keeps the guest handicapper (slug) and the name said on air', () => {
    const n = byId(NEBRASKA);
    expect(n.guest).toEqual({ id: 'kanell', name: 'Danny Kanell' });
    expect(n.idea).toMatchObject({ attribution: 'lean', guestName: 'Danny Kanell', guestId: 'kanell' });
    expect(byId(OVER).guest).toBeNull();
    expect(byId(OVER).idea.guestName).toBe('Jim Bowden');
  });

  it('prices per book (latest), and none for an ambiguous or unmatched idea', () => {
    expect(byId(NEBRASKA).idea.lines.map((l) => [l.book, l.line, l.price])).toEqual([
      ['draftkings', 7.5, -115],
      ['fanduel', 7.5, -110],
      ['betmgm', 7.5, -110],
      ['caesars', 7.5, -113],
    ]);
    expect(byId(SACKS).idea.lines).toEqual([]);
    expect(byId(SACKS).idea.match).toEqual({ status: 'ambiguous' });
    expect(byId(SOX).idea.match).toEqual({ status: 'unmatched' });
    expect(byId(NEBRASKA).idea.match).toEqual({ status: 'matched', market: 'Spread' });
  });

  it('reads confidence and the graded result; missing stays missing', () => {
    expect(byId(SOX).confidence).toBe(0.35);
    expect(byId(OVER).result).toBe('lost');
    expect(byId(OVER).idea.legs[0].statedLine).toBeNull();
    expect(byId(SOX).idea.reasons).toEqual([]);
  });

  it('a reason at the moment’s own second gets no extra timestamp', () => {
    const sacks = byId(SACKS);
    expect(sacks.idea.reasons.every((r) => r.t === undefined)).toBe(true);
    expect(byId(NEBRASKA).idea.reasons[0].t).toBe(6844);
  });
});

describe('whyFlagged', () => {
  it('says why each one is waiting', () => {
    expect(whyFlagged(byId(NEBRASKA))).toEqual(['A lean, not a bet', 'Engine 50% sure']);
    expect(whyFlagged(byId(SACKS))).toEqual(['Engine 50% sure', 'Market unclear']);
    expect(whyFlagged(byId(SOX))).toEqual(['Engine 35% sure', 'No game found']);
    expect(whyFlagged(byId(OVER))).toEqual(['Engine 70% sure']);
  });
});

describe('patches', () => {
  it('patchToRpc uses the RPC’s field names and confirms by default', () => {
    expect(patchToRpc({ statedPrice: -110, legs: [{ id: 'a', statedLine: 47.5 }] })).toEqual({
      stated_price: -110,
      legs: [{ id: 'a', stated_line: 47.5 }],
      review_status: 'confirmed',
    });
    expect(patchToRpc({ attribution: 'guest', guestHandicapper: 'pizzola', guestName: null }, { confirm: false })).toEqual({
      attribution: 'guest',
      guest_handicapper: 'pizzola',
      guest_name: null,
    });
  });

  it('parseNumber reads odds and lines, and flags junk', () => {
    expect(parseNumber('+120')).toBe(120);
    expect(parseNumber(' -3.5 ')).toBe(-3.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('-3.')).toBeNaN();
    expect(parseNumber('abc')).toBeNaN();
  });

  it('an untouched draft makes an empty patch', () => {
    for (const it of items) expect(isEmptyPatch(patchFromDraft(it, draftOf(it)))).toBe(true);
  });

  it('changing the stated line patches just that leg', () => {
    const it = byId(OVER);
    const d = draftOf(it);
    d.legs[0].statedLine = '49.5';
    expect(validateDraft(d)).toEqual({});
    expect(patchFromDraft(it, d)).toEqual({ legs: [{ id: 'fd1fc685-df58-49b4-ba0f-eae011be17dc', statedLine: 49.5 }] });
  });

  it('validateDraft catches bad odds, empty selections, bad lines and a nameless guest', () => {
    const it = byId(SOX);
    const d = { ...draftOf(it), statedPrice: '-50', attribution: 'guest' as const, guestName: '', legs: [{ ...draftOf(it).legs[0], selection: ' ', statedLine: '3.x' }] };
    const e = validateDraft(d);
    expect(Object.keys(e).sort()).toEqual(['guest', `leg:${it.legIds[0]}:line`, `leg:${it.legIds[0]}:selection`, 'price'].sort());
  });

  it('applyPatch shows the fix locally the way the server stores it', () => {
    const it = byId(OVER);
    const after = applyPatch(it, { guestHandicapper: 'pizzola', legs: [{ id: it.legIds[0], selection: 'Over 49', statedLine: 49 }] }, handicappers, 'confirmed');
    expect(after.status).toBe('confirmed');
    expect(after.guest).toEqual({ id: 'pizzola', name: 'Rob Pizzola' });
    expect(after.idea.guestName).toBe('Rob Pizzola');
    expect(after.idea.legs[0]).toMatchObject({ selection: 'Over 49', statedLine: 49 });
    // The original is untouched.
    expect(it.idea.legs[0].selection).toBe('Buccaneers/Cowboys Over');
  });
});

describe('filters', () => {
  it('offers each handicapper, show, bet type and match status with counts', () => {
    const o = filterOptions(items);
    expect(o.handicapper).toEqual([
      { value: 'kostos', label: 'Nick Kostos', n: 3 },
      { value: 'allin', label: 'All In Sports', n: 2 },
    ]);
    expect(o.episode[0].label).toBe('You Better You Bet with Nick Kostos LIVE | October 8, 2026');
    expect(o.match.map((m) => m.value).sort()).toEqual(['ambiguous', 'matched', 'unmatched']);
    expect(items.filter((x) => matchesFilters(x, { handicapper: 'allin', match: 'ambiguous' })).map((x) => x.idea.id)).toEqual([SACKS]);
  });
});

describe('demo API', () => {
  const fresh = (seed = {}) => demoReviewApi({ delayMs: 0, ...seed });

  it('starts with five sample ideas for an admin', async () => {
    const api = fresh();
    expect(await api.isAdmin()).toBe(true);
    const q = await api.queue();
    expect(q.total).toBe(5);
    expect(q.items.map((x) => ideaTitle(x.idea))).toContain('6-pt teaser: Cowboys -2.5 + Texans -1.5');
    expect(q.items.every((x) => x.sample)).toBe(true);
  });

  it('confirm, fix and reject leave the queue; undo puts each back exactly', async () => {
    const api = fresh();
    let pings = 0;
    api.subscribe(() => pings++);
    const [a, b, c] = (await api.queue()).items;
    const r1 = await api.setStatus(a.idea.id, 'confirmed');
    const r2 = await api.edit(b.idea.id, { legs: [{ id: b.legIds[0], statedLine: 4.5 }] });
    const r3 = await api.setStatus(c.idea.id, 'rejected', 'not a bet');
    expect([r1.ok, r2.ok, r3.ok]).toEqual([true, true, true]);
    expect(await api.count()).toBe(2);
    expect(pings).toBe(3);
    for (const r of [r3, r2, r1]) expect((await api.undo((r as { logId: number }).logId)).ok).toBe(true);
    const back = (await api.queue()).items;
    expect(back).toHaveLength(5);
    expect(back.find((x) => x.idea.id === b.idea.id)).toEqual(b);
    expect(await api.undo((r1 as { logId: number }).logId)).toEqual({ ok: false, error: reviewErrorText('already_undone') });
  });

  it('a non-admin gets nothing', async () => {
    const api = fresh({ admin: false });
    expect(await api.isAdmin()).toBe(false);
    await expect(api.queue()).rejects.toThrow('Only admins');
    expect((await api.setStatus('rq-tucker', 'confirmed')).ok).toBe(false);
  });

  it('a guest bet needs a name', async () => {
    const api = fresh({ items: [demoItem('i-tucker')] });
    expect(await api.edit('rq-tucker', { attribution: 'guest' })).toEqual({ ok: false, error: reviewErrorText('guest_needs_name') });
  });
});
