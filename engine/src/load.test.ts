/**
 * Re-loading an episode: an upsert that keeps ids, reviews and grades.
 * The fixture is a small bets.json + matched.json pair; "stored" state is what a first
 * load of it writes (applyInMemory), so the tests never touch Supabase.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyInMemory, buildDesired, CHANNELS, emptyExisting, ENGINE_ACTOR, planChanges, planLoad,
  type BetsFile, type Existing, type MatchedFile,
} from './load.ts';

const LOADED_AT = '2026-10-09T17:00:00Z';
const ctx = { handicapperId: 'h-kostos', hosts: ['Nick Kostos'], byName: new Map([['rob pizzola', 'h-pizzola']]), startedAt: new Date('2026-10-04T14:00:00Z'), now: '2026-10-04T15:00:00Z' };

const books = (line: number | null, price: number, at = '2026-10-04T15:00:00Z') => ({
  draftkings: { line, price, updated_at: at, link: { depth: 'event', url: 'https://dk/e' } },
  fanduel: { line, price: price - 5, updated_at: at, link: { depth: 'none', url: null } },
  betmgm: null,
  caesars: null,
});

function fixture() {
  const bets = [
    {
      who: 'Nick Kostos', attribution: 'own', bet_type: 'spread', teaser_points: null, stated_price: null, t: 600, confidence: 0.9,
      quote: 'Give me the Eagles minus three.', reasons: [{ text: 'Rams secondary is banged up', t: 610 }],
      legs: [{ sport: 'NFL', away: 'Rams', home: 'Eagles', game_date: '2026-10-11', selection: 'Eagles -3', stated_line: -3 }],
    },
    {
      who: 'Rob Pizzola', attribution: 'guest', bet_type: 'total', teaser_points: null, stated_price: -110, t: 900, confidence: 0.8,
      quote: 'Under 44.5 in Vegas.', reasons: [{ text: 'Two bad offenses', t: null }],
      legs: [{ sport: 'NFL', away: 'Chiefs', home: 'Raiders', game_date: '2026-10-11', selection: 'Under 44.5', stated_line: 44.5 }],
    },
    {
      who: 'Nick Kostos', attribution: 'lean', bet_type: 'moneyline', teaser_points: null, stated_price: null, t: 1200, confidence: 0.6,
      quote: 'White Sox live, maybe.', reasons: [],
      legs: [{ sport: 'MLB', away: 'Chicago White Sox', home: 'Unknown', game_date: '2026-09-29', selection: 'White Sox ML (live)', stated_line: null }],
    },
  ];
  const input: BetsFile = { source: { title: 'Kostos Show', videoUrl: 'https://youtu.be/x', videoId: 'x', aired: '2026-10-04' }, bets };
  const matched: MatchedFile = {
    bets: [
      { ...bets[0], legs: [{ ...bets[0].legs[0], away: 'Los Angeles Rams', home: 'Philadelphia Eagles', away_abbr: 'LAR', home_abbr: 'PHI', starts_at: '2026-10-11T17:00:00Z', match: 'matched', rundown: { event_id: 'ev1', market_id: 2, market: 'Point Spread' }, priced: { participant: 'Philadelphia Eagles', participant_id: 79, books: books(-3, -110) } }] },
      { ...bets[1], legs: [{ ...bets[1].legs[0], away: 'Kansas City Chiefs', home: 'Las Vegas Raiders', away_abbr: 'KC', home_abbr: 'LAS', starts_at: '2026-10-11T20:25:00Z', match: 'matched', rundown: { event_id: 'ev2', market_id: 3, market: 'Total' }, priced: { participant: 'Under', participant_id: 2, books: books(44.5, -108) } }] },
      { ...bets[2], legs: [{ ...bets[2].legs[0], match: 'unmatched' }] },
    ],
  };
  return { input, matched };
}

let n = 0;
const newId = () => `id-${++n}`;
const opts = (over: Partial<Parameters<typeof planLoad>[2]> = {}) => ({ episodeId: 'ep', newId, ...over });

/** What a first load of the fixture stores (ideas created at LOADED_AT). */
function firstLoad(): Existing {
  const { input, matched } = fixture();
  const plan = planLoad(emptyExisting(), buildDesired(input, matched, ctx), opts());
  return applyInMemory(emptyExisting(), plan, LOADED_AT);
}
const ideaAt = (e: Existing, t: number) => e.ideas.find((i) => e.moments.find((m) => m.id === i.moment_id)?.t_seconds === t)!;
const legOf = (e: Existing, ideaId: string) => e.legs.find((l) => l.idea_id === ideaId)!;

describe('load — a co-host called "own"', () => {
  it('is their pick (guest), so it never counts on the host\'s record', () => {
    const { input, matched } = fixture();
    const own = { ...input.bets[1], who: 'Rob Pizzola', attribution: 'own' };
    const d = buildDesired({ ...input, bets: [own] }, { bets: [{ ...matched.bets[1], who: 'Rob Pizzola', attribution: 'own' }] }, ctx);
    assert.equal(d.ideas[0].idea.attribution, 'guest');
    assert.equal(d.ideas[0].idea.guest_handicapper_id, 'h-pizzola');
    assert.equal(d.ideas[0].idea.guest_name, 'Rob Pizzola');
    // Someone we don't follow keeps what the extractor said (and their name).
    const stranger = buildDesired({ ...input, bets: [{ ...own, who: 'Some Caller' }] }, { bets: [{ ...matched.bets[1], who: 'Some Caller', attribution: 'own' }] }, ctx);
    assert.equal(stranger.ideas[0].idea.attribution, 'own');
  });
});

describe('load — first load', () => {
  it('writes every bet, with display abbreviations and no placeholder teams', () => {
    const e = firstLoad();
    assert.equal(e.ideas.length, 3);
    assert.equal(e.moments.length, 3);
    assert.equal(e.snapshots.length, 4);
    const total = legOf(e, ideaAt(e, 900).id);
    assert.equal(total.home_abbr, 'LV', 'Raiders are LV, not LAS');
    const sox = legOf(e, ideaAt(e, 1200).id);
    assert.equal(sox.home, null, '"Unknown" is stored as null');
    assert.equal(sox.home_abbr, null, 'not "UNK"');
    assert.equal(sox.away_abbr, 'CWS');
    assert.equal(ideaAt(e, 900).guest_handicapper_id, 'h-pizzola');
  });
});

describe('load — reload', () => {
  it('an identical reload changes nothing and keeps every id', () => {
    const e = firstLoad();
    const { input, matched } = fixture();
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    assert.equal(planChanges(plan), 0);
    assert.equal(plan.report.unchanged, 3);
    const after = applyInMemory(e, plan);
    assert.deepEqual(after.ideas.map((i) => i.id).sort(), e.ideas.map((i) => i.id).sort());
    assert.deepEqual(after.legs.map((l) => l.id).sort(), e.legs.map((l) => l.id).sort());
    assert.deepEqual(after.moments.map((m) => m.id).sort(), e.moments.map((m) => m.id).sort());
  });

  it('keeps review decisions, reviewer edits and grades when the extraction did not change', () => {
    let e = firstLoad();
    const spread = ideaAt(e, 600);
    const leg = legOf(e, spread.id);
    // The owner fixed the line to -3.5 and confirmed; the game was graded.
    const before = { review_status: 'needs_review', bet_type: 'spread', attribution: 'own', guest_name: null, guest_handicapper_id: null, stated_price: null, legs: [{ id: leg.id, selection: 'Eagles -3', stated_line: -3 }] };
    const after = { ...before, review_status: 'confirmed', legs: [{ id: leg.id, selection: 'Eagles -3.5', stated_line: -3.5 }] };
    e = {
      ...e,
      ideas: e.ideas.map((i) => (i.id === spread.id ? { ...i, review_status: 'confirmed', result: 'won', graded_at: '2026-10-11T20:30:00Z' } : i)),
      legs: e.legs.map((l) => (l.id === leg.id ? { ...l, selection: 'Eagles -3.5', stated_line: -3.5, result: 'won' } : l)),
      log: [{ id: 1, idea_id: spread.id, actor_id: 'user_owner', action: 'edit', note: null, before, after }],
      takes: { [spread.id]: 2 },
    };
    const { input, matched } = fixture();
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    assert.equal(planChanges(plan), 0, 'the file still says -3, which is what was loaded — not a change');
    const kept = applyInMemory(e, plan);
    const i = kept.ideas.find((x) => x.id === spread.id)!;
    assert.equal(i.review_status, 'confirmed');
    assert.equal(i.result, 'won');
    assert.equal(kept.legs.find((l) => l.id === leg.id)!.stated_line, -3.5);
  });

  it('one changed bet: same id, back to needs_review, grade reset, and a review_log row says why', () => {
    let e = firstLoad();
    const total = ideaAt(e, 900);
    e = { ...e, ideas: e.ideas.map((i) => (i.id === total.id ? { ...i, review_status: 'confirmed', result: 'lost', graded_at: '2026-10-12T00:00:00Z' } : i)), takes: { [total.id]: 1 } };
    const { input, matched } = fixture();
    input.bets[1].legs[0] = { ...input.bets[1].legs[0], selection: 'Under 45.5', stated_line: 45.5 };
    matched.bets[1].legs[0] = { ...matched.bets[1].legs[0], selection: 'Under 45.5', stated_line: 45.5, priced: { participant: 'Under', participant_id: 2, books: books(45.5, -120) } };
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());

    assert.equal(plan.report.changed.length, 1);
    assert.equal(plan.report.changed[0].id, total.id);
    assert.match(plan.report.changed[0].why.join(), /stated line 44.5 → 45.5/);
    assert.deepEqual(plan.ideaDeletes, []);
    assert.deepEqual(plan.ideaInserts, []);
    assert.equal(plan.logInserts.length, 1);
    assert.equal(plan.logInserts[0].actor_id, ENGINE_ACTOR);
    assert.match(plan.logInserts[0].note!, /reload changed the extraction/);

    const after = applyInMemory(e, plan);
    const i = after.ideas.find((x) => x.id === total.id)!;
    assert.equal(i.review_status, 'needs_review');
    assert.equal(i.result, 'pending');
    assert.equal(i.graded_at, null);
    const leg = after.legs.find((l) => l.idea_id === total.id)!;
    assert.equal(leg.id, legOf(e, total.id).id, 'leg id kept');
    assert.equal(leg.stated_line, 45.5);
    const prices = after.snapshots.filter((s) => s.leg_id === leg.id);
    assert.deepEqual(prices.map((s) => s.line), [45.5, 45.5], 'old prices for 44.5 dropped');

    // And loading the same changed file again is a no-op (the engine's log row is the new baseline).
    assert.equal(planChanges(planLoad(after, buildDesired(input, matched, ctx), opts())), 0);
  });

  it('one removed bet: deleted (with its now-empty moment), and refused if it has takes', () => {
    const e = firstLoad();
    const sox = ideaAt(e, 1200);
    const { input, matched } = fixture();
    input.bets.pop();
    matched.bets.pop();
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    assert.deepEqual(plan.ideaDeletes, [sox.id]);
    assert.equal(plan.momentDeletes.length, 1);
    assert.deepEqual(plan.report.removed.map((r) => [r.takes, r.notifications, r.saves]), [[0, 0, 0]]);
    assert.deepEqual(plan.blocked, []);
    assert.equal(plan.report.unchanged, 2);

    const withTakes = { ...e, takes: { [sox.id]: 3 } };
    const refused = planLoad(withTakes, buildDesired(input, matched, ctx), opts());
    assert.equal(refused.blocked.length, 1);
    assert.match(refused.blocked[0], /3 take/);
    assert.deepEqual(planLoad(withTakes, buildDesired(input, matched, ctx), opts({ force: true })).blocked, []);
  });

  it('one new bet: inserted; the others untouched', () => {
    const e = firstLoad();
    const { input, matched } = fixture();
    const extra = {
      who: 'Nick Kostos', attribution: 'own', bet_type: 'moneyline', teaser_points: null, stated_price: 120, t: 600, confidence: 0.8,
      quote: 'Give me the Eagles minus three.', reasons: [],
      legs: [{ sport: 'NFL', away: 'Rams', home: 'Eagles', game_date: '2026-10-11', selection: 'Rams ML', stated_line: null }],
    };
    input.bets.push(extra);
    matched.bets.push({ ...extra, legs: [{ ...extra.legs[0], match: 'ambiguous', away: 'Los Angeles Rams', home: 'Philadelphia Eagles', away_abbr: 'LAR', home_abbr: 'PHI', starts_at: '2026-10-11T17:00:00Z', rundown: { event_id: 'ev1', market_id: 1, market: 'Moneyline' }, priced: null }] });
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    assert.equal(plan.report.added, 1);
    assert.equal(plan.ideaInserts.length, 1);
    assert.equal(plan.ideaInserts[0].moment_id, ideaAt(e, 600).moment_id, 'same moment (same t) reused');
    assert.equal(plan.report.unchanged, 3);
    assert.deepEqual([plan.ideaUpdates, plan.ideaDeletes, plan.momentInserts, plan.momentDeletes].map((a) => a.length), [0, 0, 0, 0]);
  });

  it('a re-matched file never re-adds prices to a priced leg (rematch / refresh-lines own them), and fixes old abbreviations', () => {
    let e = firstLoad();
    // Rows stored by the old load: LAS, and a placeholder "Unknown" / UNK team.
    e = { ...e, legs: e.legs.map((l) => (l.home_abbr === 'LV' ? { ...l, home_abbr: 'LAS' } : l.away_abbr === 'CWS' ? { ...l, home: 'Unknown', home_abbr: 'UNK' } : l)) };
    const { input, matched } = fixture();
    // A newer file whose DraftKings price is on the wrong side (what the old matcher wrote).
    matched.bets[0].legs[0].priced = { participant: 'Philadelphia Eagles', participant_id: 79, books: { ...books(-3, -110), draftkings: { line: 3, price: -251, updated_at: '2026-10-09T18:00:00Z', link: { depth: 'event', url: 'https://dk/e' } } } };
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    assert.deepEqual(plan.snapInserts, []);
    const patches = plan.legUpdates.map((u) => u.patch);
    assert.deepEqual(patches, [{ home_abbr: 'LV' }, { home: null, home_abbr: null }]);
    assert.equal(plan.report.changed.length, 0, 'display fixes are not a change to the bet');
  });

  it('a leg that was never priced takes the prices of a file that found its game', () => {
    const e = firstLoad();
    const { input, matched } = fixture();
    matched.bets[2].legs[0] = {
      ...matched.bets[2].legs[0], match: 'matched', home: 'Detroit Tigers', away_abbr: 'CWS', home_abbr: 'DET', starts_at: '2026-09-29T23:10:00Z',
      rundown: { event_id: 'ev3', market_id: 1, market: 'Moneyline' }, priced: { participant: 'Chicago White Sox', participant_id: 4, books: books(null, 150) },
    };
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    assert.equal(plan.snapInserts.length, 2);
    assert.deepEqual(plan.ideaUpdates.map((u) => u.patch.match_status), ['matched']);
    assert.equal(plan.report.changed.length, 0, 'finding the game is not a change to the bet');
  });

  it('a leg whose game is undone (a wrong link): back to review, grade and prices reset', () => {
    let e = firstLoad();
    const spread = ideaAt(e, 600);
    const leg = legOf(e, spread.id);
    e = {
      ...e,
      ideas: e.ideas.map((i) => (i.id === spread.id ? { ...i, review_status: 'confirmed', result: 'won', graded_at: '2026-10-11T20:30:00Z' } : i)),
      legs: e.legs.map((l) => (l.id === leg.id ? { ...l, result: 'won' } : l)),
    };
    const { input, matched } = fixture();
    const { rundown: _r, priced: _p, ...bare } = matched.bets[0].legs[0];
    matched.bets[0].legs[0] = { ...bare, away: 'Rams', home: 'Eagles', match: 'unmatched' };
    const plan = planLoad(e, buildDesired(input, matched, ctx), opts());
    const after = applyInMemory(e, plan);
    const i = after.ideas.find((x) => x.id === spread.id)!;
    assert.equal(i.review_status, 'needs_review');
    assert.equal(i.result, 'pending');
    assert.equal(after.legs.find((x) => x.id === leg.id)!.rundown_event_id, null);
    assert.equal(after.legs.find((x) => x.id === leg.id)!.result, 'pending');
    assert.deepEqual(plan.snapDeletesForLegs, [leg.id]);
  });
});

describe('CHANNELS', () => {
  it('maps each followed YouTube channel name to its handicapper', () => {
    const slug = (name: string) => CHANNELS.find((c) => c.match.test(name))?.slug;
    assert.equal(slug('You Better You Bet with Nick Kostos'), 'kostos');
    assert.equal(slug('All In Sports'), 'allin');
    assert.equal(slug('The Herd with Colin Cowherd'), 'cowherd');
    assert.equal(slug('Deep Dive Podcast'), 'drewdinsick');
    assert.equal(slug('The GM Shuffle'), 'abebefe');
    assert.equal(slug('Hold The Phone'), 'holdthephone');
    assert.equal(slug('SportsLine'), 'sportsline');
    assert.equal(slug('DK DFS'), 'dkdfs');
    assert.equal(slug("Slop's Locks"), 'sloprules');
    assert.equal(slug('Daft Previews'), 'daftpreviews');
    assert.equal(slug('Just Gridiron '), 'justgridiron');
    assert.equal(slug('Calling Our Shot'), 'callingourshot');
    assert.equal(slug('Some Other Show'), undefined);
  });
});
