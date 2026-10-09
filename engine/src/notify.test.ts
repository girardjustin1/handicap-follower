/**
 * notify's planning: who gets what, the copy, grouping, and that what's already been
 * sent (by dedupe key or inside a grouped row's `covers`) is never planned again.
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  callerName, coveredFrom, etDate, etDayRange, fmtNumber, groupKey, ideaTitle, parseArgs, parseSince, planDaily, planLineMoves,
  planNewCalls, planResults, prevDate, readLineMoves, tally, type Draft, type Handicapper, type Idea,
} from './notify.ts';

const KOSTOS = 'h-kostos';
const ALLIN = 'h-allin';
const FEMI = 'h-femi';
const cappers = new Map<string, Handicapper>([
  [KOSTOS, { id: KOSTOS, name: 'Nick Kostos' }],
  [ALLIN, { id: ALLIN, name: 'All In Sports' }],
  [FEMI, { id: FEMI, name: 'Femi Abebefe' }],
]);

const idea = (id: string, selection: string, extra: Partial<Idea> = {}): Idea => ({
  id, handicapper_id: KOSTOS, guest_handicapper_id: null, attribution: 'own', guest_name: null, teaser_points: null, result: 'pending',
  legs: [{ selection, position: 0 }], ...extra,
});

const none = coveredFrom([]);
const asCovered = (drafts: Draft[]) => coveredFrom(drafts.map((d) => ({ user_id: d.user_id, kind: d.kind, covers: d.covers, dedupe_key: d.dedupe_key })));

describe('words', () => {
  it('names callers like a broadcast', () => {
    assert.equal(callerName('Nick Kostos'), 'Kostos');
    assert.equal(callerName('All In Sports'), 'All In Sports');
  });
  it('titles ideas like the app', () => {
    assert.equal(ideaTitle(idea('a', 'Ravens +3.5')), 'Ravens +3.5');
    assert.equal(ideaTitle({ teaser_points: 6, legs: [{ selection: 'Texans +8.5', position: 1 }, { selection: 'Cowboys -2.5', position: 0 }] }), '6-pt teaser: Cowboys -2.5 + Texans +8.5');
    assert.equal(ideaTitle({ teaser_points: null, legs: [{ selection: 'A ML', position: 0 }, { selection: 'B ML', position: 1 }] }), 'Parlay: A ML + B ML');
  });
  it('tallies only what happened', () => {
    assert.equal(tally(['won', 'won', 'lost', 'push']), '2 won, 1 lost, 1 push');
    assert.equal(tally(['lost', 'push', 'push', 'void']), '1 lost, 2 pushes, 1 void');
  });
  it('formats lines and prices', () => {
    assert.equal(fmtNumber({ line: 3, price: -115 }), '+3 (-115)');
    assert.equal(fmtNumber({ line: null, price: 105 }), '+105');
    assert.equal(fmtNumber({ line: 47.5, price: -110 }, true), '47.5 (-110)');
  });
  it('group keys ignore order', () => {
    assert.equal(groupKey(['b', 'a']), groupKey(['a', 'b']));
    assert.notEqual(groupKey(['a', 'b']), groupKey(['a', 'c']));
  });
});

describe('new_call', () => {
  const follows = [{ user_id: 'u1', target_id: KOSTOS }, { user_id: 'u2', target_id: FEMI }];

  it('sends the brand line to each follower', () => {
    const d = planNewCalls([idea('i1', 'Ravens +3.5')], follows, cappers, none);
    assert.equal(d.length, 1);
    assert.deepEqual(
      { user: d[0].user_id, title: d[0].title, body: d[0].body, idea: d[0].idea_id, key: d[0].dedupe_key },
      { user: 'u1', title: 'Kostos called Ravens +3.5.', body: 'See the reasoning and current line.', idea: 'i1', key: 'i1' },
    );
  });

  it('a seeded guest’s pick reaches the guest’s followers and the show’s, under the guest’s name', () => {
    const d = planNewCalls([idea('i2', 'Packers -4.5', { attribution: 'guest', guest_name: 'Femi Abebefe', guest_handicapper_id: FEMI })], follows, cappers, none);
    assert.deepEqual(d.map((x) => [x.user_id, x.title, x.handicapper_id]).sort(), [
      ['u1', 'Abebefe called Packers -4.5.', FEMI],
      ['u2', 'Abebefe called Packers -4.5.', FEMI],
    ]);
  });

  it('skips calls whose games have all started', () => {
    const now = Date.parse('2026-10-09T20:00:00Z');
    const started = idea('s', 'Padres ML', { legs: [{ selection: 'Padres ML', position: 0, starts_at: '2026-10-09T18:00:00Z' }] });
    const later = idea('l', 'Ravens +3.5', { legs: [{ selection: 'Ravens +3.5', position: 0, starts_at: '2026-10-12T17:00:00Z' }] });
    assert.deepEqual(planNewCalls([started, later], follows, cappers, none, now).map((d) => d.idea_id), ['l']);
    // A teaser with one leg still to play but already lost is not a call to tail.
    const lost = idea('x', 'Cowboys -2.5 + Texans -1.5', { result: 'lost', legs: [{ selection: 'Texans -1.5', position: 0, starts_at: '2026-10-12T17:00:00Z' }] });
    assert.equal(planNewCalls([lost], follows, cappers, none, now).length, 0);
  });

  it('never announces a lean', () => {
    assert.equal(planNewCalls([idea('i3', 'Saints ML', { attribution: 'lean' })], follows, cappers, none).length, 0);
  });

  it('groups several calls from one caller', () => {
    const d = planNewCalls([idea('a', 'Padres ML'), idea('b', 'Phillies ML'), idea('c', 'Yankees ML'), idea('d', 'Mets ML')], follows, cappers, none);
    assert.equal(d.length, 1);
    assert.equal(d[0].title, 'Kostos called 4 bets.');
    assert.equal(d[0].body, 'Padres ML · Phillies ML · Yankees ML and 1 more. See the reasoning and current lines.');
    assert.deepEqual(d[0].covers, ['a', 'b', 'c', 'd']);
    assert.equal(d[0].idea_id, null);
    assert.equal(d[0].handicapper_id, KOSTOS);
  });

  it('is idempotent: what a row already covers is not planned again', () => {
    const ideas = [idea('a', 'Padres ML'), idea('b', 'Phillies ML')];
    const first = planNewCalls(ideas, follows, cappers, none);
    assert.equal(planNewCalls(ideas, follows, cappers, asCovered(first)).length, 0);
    // A new one later only brings itself.
    const later = planNewCalls([...ideas, idea('c', 'Yankees ML')], follows, cappers, asCovered(first));
    assert.deepEqual(later.map((x) => x.title), ['Kostos called Yankees ML.']);
  });
});

describe('result', () => {
  const graded = [idea('r1', 'Ravens +3.5', { result: 'won' }), idea('r2', 'Steelers -2.5', { result: 'lost' }), idea('r3', 'Bills -3', { result: 'push' })];

  it('one graded tail → "Final whistle: … won."', () => {
    const d = planResults(graded, [{ author_id: 'u1', idea_id: 'r1' }], cappers, none);
    assert.equal(d.length, 1);
    assert.equal(d[0].title, 'Final whistle: Ravens +3.5 won.');
    assert.equal(d[0].body, 'You tailed Kostos. See how the call finished.');
    assert.equal(d[0].idea_id, 'r1');
  });

  it('pushes read naturally', () => {
    assert.equal(planResults(graded, [{ author_id: 'u1', idea_id: 'r3' }], cappers, none)[0].title, 'Final whistle: Bills -3 pushed.');
  });

  it('several at once → one grouped row with real counts', () => {
    const tails = graded.map((i) => ({ author_id: 'u1', idea_id: i.id }));
    const d = planResults(graded, tails, cappers, none);
    assert.equal(d.length, 1);
    assert.equal(d[0].title, 'Final whistle. Here’s how your calls finished.');
    assert.equal(d[0].body, '3 calls you tailed: 1 won, 1 lost, 1 push.');
    assert.deepEqual(d[0].covers.sort(), ['r1', 'r2', 'r3']);
    assert.equal(planResults(graded, tails, cappers, asCovered(d)).length, 0);
  });

  it('pending ideas and other people’s tails are ignored', () => {
    const d = planResults([idea('p', 'X', { result: 'pending' })], [{ author_id: 'u1', idea_id: 'p' }], cappers, none);
    assert.equal(d.length, 0);
  });
});

describe('line_moved (fixture file)', () => {
  const dir = fileURLToPath(new URL('./fixtures/', import.meta.url));
  const ideas = new Map([
    ['i-ravens', { ...idea('i-ravens', 'Ravens +3.5'), bet_type: 'spread' }],
    ['i-padres', { ...idea('i-padres', 'Padres ML'), bet_type: 'moneyline' }],
  ]);

  it('reads only files written since the window start', () => {
    assert.equal(readLineMoves(dir, new Date('2026-10-09T19:00:00Z')).moves.length, 4);
    assert.equal(readLineMoves(dir, new Date('2026-10-09T21:00:00Z')).moves.length, 0);
    assert.equal(readLineMoves('/nonexistent/line-moves', new Date(0)).files, 0);
  });

  it('tells tailers what moved, books together, and dedupes on re-read', () => {
    const { moves } = readLineMoves(dir, new Date(0));
    const tails = [{ author_id: 'u1', idea_id: 'i-ravens' }, { author_id: 'u1', idea_id: 'i-padres' }, { author_id: 'u2', idea_id: 'i-padres' }];
    const d = planLineMoves(moves, ideas, tails, none);
    const ravens = d.find((x) => x.idea_id === 'i-ravens')!;
    assert.equal(ravens.title, 'Line moved on Ravens +3.5.');
    assert.equal(ravens.body, 'BetMGM +3 (-115) · Caesars +3 (-110). See the current line.');
    const padres = d.filter((x) => x.idea_id === 'i-padres');
    assert.equal(padres.length, 2);
    assert.equal(padres[0].title, 'Line moved: Padres ML is +105 at DraftKings.');
    assert.equal(padres[0].body, 'It was +120. See the current line.');
    // The unknown idea and nobody-tailed ideas send nothing; a re-read sends nothing.
    assert.equal(d.length, 3);
    assert.equal(planLineMoves(moves, ideas, tails, asCovered(d)).length, 0);
  });
});

describe('line_moved on a parlay', () => {
  it('two legs at one book are two moves, named by leg', () => {
    const parlay = { ...idea('p', '', { legs: [{ selection: 'Saints +3', position: 0 }, { selection: 'Packers +3', position: 1 }] }), bet_type: 'parlay' };
    const moves = [
      { idea_id: 'p', book: 'draftkings', leg_id: 'l1', selection: 'Saints +3', from: { line: 3, price: -110 }, to: { line: 2.5, price: -110 } },
      { idea_id: 'p', book: 'draftkings', leg_id: 'l2', selection: 'Packers +3', from: { line: 3, price: -110 }, to: { line: 3.5, price: -115 } },
    ];
    const d = planLineMoves(moves, new Map([['p', parlay]]), [{ author_id: 'u1', idea_id: 'p' }], none);
    assert.equal(d.length, 1);
    assert.equal(d[0].title, 'Line moved on Parlay: Saints +3 + Packers +3.');
    assert.equal(d[0].body, 'DraftKings Saints +3 +2.5 (-110) · DraftKings Packers +3 +3.5 (-115). See the current line.');
    assert.equal(d[0].covers.length, 2);
  });
});

describe('daily', () => {
  const follows = [{ user_id: 'u1', target_id: KOSTOS }, { user_id: 'u2', target_id: ALLIN }, { user_id: 'u3', target_id: FEMI }];
  const input = {
    date: '2026-10-08',
    calls: [{ idea_id: 'a', handicapper_ids: [KOSTOS] }, { idea_id: 'b', handicapper_ids: [KOSTOS, FEMI] }, { idea_id: 'c', handicapper_ids: [ALLIN] }],
    results: [
      { idea_id: 'a', handicapper_ids: [KOSTOS], result: 'won' as const },
      { idea_id: 'b', handicapper_ids: [KOSTOS, FEMI], result: 'lost' as const },
    ],
  };

  it('counts only the handicappers each user follows', () => {
    const d = planDaily(input, follows, none);
    const by = Object.fromEntries(d.map((x) => [x.user_id, x.body]));
    assert.equal(by.u1, 'Yesterday: 2 calls from the handicappers you follow. 2 calls finished — 1 won, 1 lost.');
    assert.equal(by.u2, 'Yesterday: 1 call from the handicappers you follow.');
    assert.equal(by.u3, 'Yesterday: 1 call from the handicappers you follow. 1 call finished — 1 lost.');
    assert.ok(d.every((x) => x.title === 'The Daily ROAR' && x.dedupe_key === '2026-10-08'));
  });

  it('sends nothing when there is nothing to count, and once per day', () => {
    assert.equal(planDaily({ date: '2026-10-08', calls: [], results: [] }, follows, none).length, 0);
    assert.equal(planDaily(input, follows, asCovered(planDaily(input, follows, none))).length, 0);
  });
});

describe('time and arguments', () => {
  it('parses --since', () => {
    const now = Date.parse('2026-10-09T12:00:00Z');
    assert.equal(parseSince('24h', now).toISOString(), '2026-10-08T12:00:00.000Z');
    assert.equal(parseSince('90m', now).toISOString(), '2026-10-09T10:30:00.000Z');
    assert.equal(parseSince('2026-10-01T00:00:00Z', now).toISOString(), '2026-10-01T00:00:00.000Z');
    assert.throws(() => parseSince('yesterday', now));
  });
  it('uses US Eastern days', () => {
    assert.equal(etDate(Date.parse('2026-10-09T03:00:00Z')), '2026-10-08');
    assert.equal(prevDate('2026-11-01'), '2026-10-31');
    const r = etDayRange('2026-10-08');
    assert.equal(r.start.toISOString(), '2026-10-08T04:00:00.000Z');
    assert.equal(r.end.toISOString(), '2026-10-09T04:00:00.000Z');
    // Across the fall-back change: a 25-hour day.
    const fb = etDayRange('2026-11-01');
    assert.equal(fb.start.toISOString(), '2026-11-01T04:00:00.000Z');
    assert.equal(fb.end.toISOString(), '2026-11-02T05:00:00.000Z');
  });
  it('parses flags and refuses bad ones', () => {
    assert.deepEqual(parseArgs(['--dry-run', '--since', '24h', '--only-user', 'user_abc123', '--no-daily']), {
      dryRun: true, since: '24h', onlyUser: 'user_abc123', daily: false, lineMoves: null,
    });
    assert.throws(() => parseArgs(['--only-user', 'someone@example.com']));
    assert.throws(() => parseArgs(['--since']));
    assert.throws(() => parseArgs(['--loud']));
  });
});
