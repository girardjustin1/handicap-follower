/**
 * Pure mapper tests on a recorded snapshot of real rows (live/__fixtures__/bets.sample.json:
 * 9 moments / 10 bet ideas from Supabase, Oct 9 2026 — public sports data, no user rows).
 * The snapshot has the shape fetchRawBets returns (RawBets).
 */
import { describe, expect, it } from 'vitest';
import sample from './__fixtures__/bets.sample.json';
import { assemble, detailFrom, marketName, num, rowToGame, rowToLine, rowToMoment, slugLookup, UNNAMED_TEAM, videoAt } from './bets';
import type { LineRow, MomentRow, RawBets } from './rows';
import { ideaTitle, bestLine } from '../domain/derive';

const raw = sample as unknown as RawBets;
const live = assemble(raw);
const idea = (id: string) => live.ideas.find((i) => i.id === id)!;

const RAVENS = '172c18d5-2f8d-410e-ad23-5138ad4dde53'; // Pizzola, guest, Ravens +3.5
const TEASER = '6c4ad2f2-bfed-4e39-afbf-bee927c7e327'; // Kostos 6-pt teaser
const PARLAY = 'ec26289a-58b9-426b-871c-cfcebd07a1b8'; // Kostos NHL parlay
const UNMATCHED = '9c043a93-5cce-49fe-82c6-3ea8af68ae29'; // All In: White Sox live ML
const AMBIGUOUS = '9924069f-a5f8-4f71-b757-4d302ca72b7f'; // All In: Will Anderson sacks
const BUCS = 'fc6458ab-7956-49c0-9c71-ba0dfc644669'; // All In: Bucs +10 at -130

describe('assemble', () => {
  it('keeps every moment and idea, newest first', () => {
    expect(live.moments).toHaveLength(9);
    expect(live.ideas).toHaveLength(10);
    const times = live.moments.map((m) => new Date(m.postedAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    // Ideas follow their moments' order.
    const momentIndex = new Map(live.moments.map((m, i) => [m.id, i]));
    const idx = live.ideas.map((i) => momentIndex.get(i.momentId)!);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it('every moment lists exactly its ideas', () => {
    for (const m of live.moments) {
      expect(m.ideaIds.sort()).toEqual(live.ideas.filter((i) => i.momentId === m.id).map((i) => i.id).sort());
    }
  });

  it('episodes: newest broadcast first; unknown duration stays null', () => {
    expect(live.episodes.map((e) => e.startedAt)).toEqual([...live.episodes.map((e) => e.startedAt)].sort((a, b) => Date.parse(b) - Date.parse(a)));
    const oct8 = live.episodes.find((e) => e.id === 'a757f7d5-79cf-4df3-a9b7-1b15bb911b55')!;
    expect(oct8).toMatchObject({ handicapperId: 'kostos', videoUrl: 'https://www.youtube.com/watch?v=50fRfu9KmRE', durationSec: null });
  });
});

describe('ids the router can carry', () => {
  it('ideas, moments and episodes keep their UUIDs; handicappers become slugs', () => {
    const uuid = /^[0-9a-f-]{36}$/;
    for (const i of live.ideas) {
      expect(i.id).toMatch(uuid);
      expect(i.momentId).toMatch(uuid);
      expect(['kostos', 'allin']).toContain(i.handicapperId);
    }
    for (const m of live.moments) expect(m.source.kind === 'youtube' && m.source.episodeId).toMatch(uuid);
    expect(idea(RAVENS).guestId).toBe('pizzola');
  });

  it('an unknown handicapper UUID is left as-is, not guessed', () => {
    expect(slugLookup([])('5b572f55-ce92-4757-b843-62a7d3cf01a8')).toBe('5b572f55-ce92-4757-b843-62a7d3cf01a8');
  });
});

describe('rowToIdea', () => {
  it('maps a single-leg spread with real lines', () => {
    const i = idea(RAVENS);
    expect(i).toMatchObject({
      handicapperId: 'kostos',
      attribution: 'guest',
      guestName: 'Rob Pizzola',
      betType: 'spread',
      statedPrice: null,
      match: { status: 'matched', market: 'Spread' },
      marketKey: 'handicap',
      linesAreSample: false,
      reviewStatus: 'needs_review',
      extractionConfidence: 0.7,
      result: 'pending',
      voided: false,
      tails: 0,
      fades: 0,
      comments: 0,
    });
    expect(i.legs).toEqual([
      {
        game: { sport: 'NFL', away: 'Baltimore Ravens', home: 'Atlanta Falcons', awayAbbr: 'BAL', homeAbbr: 'ATL', startsAt: '2026-10-12T00:20:00+00:00' },
        selection: 'Ravens +3.5',
        statedLine: 3.5,
        result: 'pending',
      },
    ]);
    // Books in display order; a `none` link carries no URL.
    expect(i.lines).toEqual([
      { book: 'draftkings', line: 3, price: 100, link: { depth: 'slip', url: 'https://sportsbook.draftkings.com/event/34118099?outcomes=0HC84695532P300_3' } },
      { book: 'fanduel', line: 3.5, price: -122, link: { depth: 'event', url: 'https://sportsbook.fanduel.com/football/nfl/baltimore-ravens-@-atlanta-falcons-36132648' } },
      { book: 'betmgm', line: 3, price: -102, link: { depth: 'event', url: 'https://sports.nj.betmgm.com/en/sports/events/6:43595' } },
      { book: 'caesars', line: 3.5, price: -121, link: { depth: 'none' } },
    ]);
    expect(i.linesAsOf).toBe('2026-10-09T13:19:14+00:00');
    expect(i.legLines).toBeUndefined();
    // Works with the app's own helpers.
    expect(ideaTitle(i)).toBe('Ravens +3.5');
    expect(bestLine(i)?.book).toBe('caesars'); // +3.5 beats +3; of the two +3.5s, -121 beats -122
  });

  it('reasons: timestamps only when they point somewhere other than the moment', () => {
    // Moment at 5721; reasons at 5678 and 5703.
    expect(idea(RAVENS).reasons).toEqual([
      { text: '3.5 is a big number with Tyler Huntley as a capable backup', t: 5678 },
      { text: "Baltimore's front seven can contain the run", t: 5703 },
    ]);
    // Bucs reason is at the moment's own second → no link.
    expect(idea(BUCS).reasons).toEqual([{ text: 'Bought points off the posted Dallas -8.5 line to get Tampa +10' }]);
    expect(idea(BUCS).statedPrice).toBe(-130);
  });

  it('teaser: legs in order, no combined price invented, per-leg prices kept', () => {
    const t = idea(TEASER);
    expect(t.betType).toBe('teaser');
    expect(t.teaserPoints).toBe(6);
    expect(t.legs.map((l) => l.selection)).toEqual(['Cowboys -2.5', 'Texans -1.5']);
    expect(t.lines).toEqual([]);
    expect(t.legLines).toHaveLength(2);
    expect(t.legLines![0].map((l) => l.book)).toEqual(['draftkings', 'fanduel', 'betmgm', 'caesars']);
    expect(t.legLines![1].find((l) => l.book === 'draftkings')).toEqual({
      book: 'draftkings',
      line: -7.5,
      price: -105,
      link: { depth: 'slip', url: 'https://sportsbook.draftkings.com/event/34118229?outcomes=0HC84695672N750_3' },
    });
    expect(t.linesAsOf).toBe('2026-10-09T00:14:26+00:00');
    expect(ideaTitle(t)).toBe('6-pt teaser: Cowboys -2.5 + Texans -1.5');
  });

  it('parlay: moneyline legs have null lines, prices per leg', () => {
    const p = idea(PARLAY);
    expect(p.lines).toEqual([]);
    expect(p.legs.map((l) => [l.game.sport, l.selection, l.statedLine])).toEqual([
      ['NHL', 'Rangers ML', null],
      ['NHL', 'Canucks ML', null],
    ]);
    expect(p.legLines![1].map((l) => [l.book, l.line, l.price])).toEqual([
      ['draftkings', null, 245],
      ['fanduel', null, 245],
      ['betmgm', null, 240],
      ['caesars', null, 245],
    ]);
    expect(p.match).toEqual({ status: 'matched', market: 'Moneyline' });
  });

  it('unmatched and ambiguous: status kept, no market, no lines, nothing filled in', () => {
    const u = idea(UNMATCHED);
    expect(u.match).toEqual({ status: 'unmatched' });
    expect(u.lines).toEqual([]);
    expect(u.reasons).toEqual([]);
    expect(u.linesAsOf).toBeNull();
    const a = idea(AMBIGUOUS);
    expect(a.match).toEqual({ status: 'ambiguous' });
    expect(a.lines).toEqual([]);
    expect(a.legs[0].statedLine).toBeNull();
  });

  it('myVote comes from the viewer’s own take', () => {
    const withVote = assemble({ ...raw, myTakes: [{ idea_id: RAVENS, action: 'fade' }, { idea_id: BUCS, action: null }] });
    expect(withVote.ideas.find((i) => i.id === RAVENS)!.myVote).toBe('fade');
    expect('myVote' in withVote.ideas.find((i) => i.id === BUCS)!).toBe(false);
  });

  it('legs carry their own grade; a void leg shows as push', () => {
    const m = raw.moments.find((x) => (x.bet_ideas ?? []).some((i) => (i.bet_legs?.length ?? 0) > 1))!;
    const legs = m.bet_ideas!.find((i) => (i.bet_legs?.length ?? 0) > 1)!.bet_legs!;
    const graded = assemble({ ...raw, moments: [{ ...m, bet_ideas: m.bet_ideas!.map((i) => ({ ...i, bet_legs: (i.bet_legs ?? []).map((l, k) => ({ ...l, result: k === 0 ? ('won' as const) : ('void' as const) })) })) }] });
    const idea = graded.ideas.find((i) => i.legs.length === legs.length)!;
    expect(idea.legs.map((l) => l.result)).toEqual(legs.map((_, k) => (k === 0 ? 'won' : 'push')));
  });

  it('void results show as push and are flagged', () => {
    const m = raw.moments.find((x) => x.bet_ideas?.some((i) => i.id === BUCS))!;
    const voided = assemble({ ...raw, moments: [{ ...m, bet_ideas: m.bet_ideas!.map((i) => ({ ...i, result: 'void' as const })) }] });
    expect(voided.ideas[0]).toMatchObject({ result: 'push', voided: true });
  });
});

describe('rowToLine', () => {
  const base: LineRow = { idea_id: RAVENS, leg_id: null, book: 'draftkings', line: '3.5', price: -110, link_depth: 'event', link_url: null, captured_at: '2026-10-09T00:00:00+00:00' };
  it('parses numeric strings, drops unknown books, keeps a deep link without URL linkless', () => {
    expect(rowToLine(base)).toEqual({ book: 'draftkings', line: 3.5, price: -110, link: { depth: 'event' } });
    expect(rowToLine({ ...base, book: 'bet365' })).toBeNull();
  });
  it('keeps the newest snapshot per book when given history', () => {
    const m = raw.moments.find((x) => x.bet_ideas?.some((i) => i.id === RAVENS))!;
    const old: LineRow = { ...base, book: 'draftkings', line: 7, price: -999, link_depth: 'none', captured_at: '2026-01-01T00:00:00+00:00' };
    const out = assemble({ ...raw, moments: [m], currentLines: [...raw.currentLines, old] });
    expect(out.ideas[0].lines.find((l) => l.book === 'draftkings')!.price).toBe(100);
  });
});

describe('rowToGame', () => {
  it('shows a team the show did not name (stored as null) as TBD instead of crashing', () => {
    const g = rowToGame({ id: 'l', position: 0, sport: 'MLB', away: 'Chicago White Sox', home: null, away_abbr: 'CWS', home_abbr: null, starts_at: '2026-09-29T17:00:00+00:00', selection: 'White Sox ML (live)', stated_line: null, result: 'pending' });
    expect(g).toMatchObject({ away: 'Chicago White Sox', home: UNNAMED_TEAM, awayAbbr: 'CWS', homeAbbr: UNNAMED_TEAM });
  });
});

describe('rowToMoment', () => {
  const slugOf = slugLookup(raw.handicappers);
  it('youtube moments carry episode + offset', () => {
    const m = rowToMoment(raw.moments[0], slugOf)!;
    expect(m.source).toEqual({ kind: 'youtube', episodeId: 'a757f7d5-79cf-4df3-a9b7-1b15bb911b55', t: 10658 });
    expect(m.handicapperId).toBe('kostos');
    expect(m.isSample).toBeUndefined();
  });
  it('X posts use the post URL; malformed rows are skipped, not patched', () => {
    const x: MomentRow = { ...raw.moments[0], source_kind: 'x', episode_id: null, t_seconds: null, post_url: 'https://x.com/TheKostos/status/1' };
    expect(rowToMoment(x, slugOf)!.source).toEqual({ kind: 'x', url: 'https://x.com/TheKostos/status/1' });
    const d: MomentRow = { ...raw.moments[0], source_kind: 'discord', episode_id: null, t_seconds: null, post_url: null, source_label: '#🏈-nfl-picks' };
    expect(rowToMoment(d, slugOf)!.source).toEqual({ kind: 'discord', channel: 'nfl-picks' });
    expect(rowToMoment({ ...d, source_label: null }, slugOf)!.source).toEqual({ kind: 'discord', channel: null });
    expect(rowToMoment({ ...x, post_url: null }, slugOf)).toBeNull();
  });
});

describe('helpers', () => {
  it('num', () => {
    expect(num('-12.0')).toBe(-12);
    expect(num(null)).toBeNull();
    expect(num('abc')).toBeNull();
  });
  it('marketName', () => {
    expect(marketName('handicap')).toBe('Spread');
    expect(marketName('totals')).toBe('Total');
    expect(marketName('alt_spreads')).toBe('Alt spreads');
    expect(marketName(null)).toBeUndefined();
  });
  it('videoAt sets t on the YouTube URL', () => {
    expect(videoAt({ videoUrl: 'https://www.youtube.com/watch?v=50fRfu9KmRE' }, 5721)).toBe('https://www.youtube.com/watch?v=50fRfu9KmRE&t=5721s');
  });
  it('detailFrom returns the idea with its moment, episode and siblings', () => {
    const d = detailFrom(raw, TEASER)!;
    expect(d.moment.id).toBe('b6950061-982a-432a-a432-daa88033595b');
    expect(d.episode?.title).toBe('You Better You Bet with Nick Kostos LIVE | October 8, 2026');
    expect(d.siblings.map((s) => s.id).sort()).toEqual(['46f27051-1918-473d-90f1-773b13436010', TEASER].sort());
    expect(detailFrom(raw, 'i-ravens')).toBeNull();
  });
});
