/**
 * Appearances: alias search over captions, clip merging, quotes, on-air vs mentioned, and the
 * write plan. Also the guest attribution aliases (load-core's guestIndex) and the prompt note.
 * Pure: no Supabase, no Claude.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  aliasPattern, buildStream, captionSources, cleanCaption, desiredRows, findHits, fmtT, json3Pieces, planAppearances, quoteAround, toClips,
  type Alias, type AppearanceRow, type Piece,
} from './appearances.ts';
import { aliasNote } from './extract.ts';
import { buildDesired, guestIndex, nameKey, planLoad, emptyExisting, applyInMemory, type BetsFile, type MatchedFile } from './load.ts';

const KEN = 'h-ken';
const MENTION: Alias[] = ['Ken Barkley', 'Locky', 'Lockerson', 'Locky Lockerson', 'LockyLockerson'].map((alias) => ({ handicapper_id: KEN, alias }));

/** Words spoken one per second from `t0`. */
const words = (t0: number, text: string): Piece[] => text.split(' ').map((w, i) => ({ t: t0 + i, text: i ? ` ${w}` : w }));

describe('alias matching', () => {
  it('matches whole names, any case and spacing, never bare first or last names', () => {
    const re = aliasPattern('Ken Barkley');
    assert.equal('our friend KEN   barkley said'.match(re)?.[0], 'KEN   barkley');
    assert.equal("Ken Barkley's view".match(re)?.[0], 'Ken Barkley');
    assert.equal('Kenny Barkley'.match(re), null);
    assert.equal('Saquon Barkley ran for 100'.match(re), null);
    assert.equal('Matt Barkley'.match(re), null);
    assert.equal('Kenny Henderson'.match(re), null);
  });

  it('finds hits across caption lines, at the second each was said', () => {
    const s = buildStream([...words(8880, 'I was talking with our friend Ken'), { t: 8886.4, text: 'Barkley' }, ...words(8887, ' yes last night')]);
    const hits = findHits(s, MENTION);
    assert.equal(hits.length, 1);
    assert.equal(Math.floor(hits[0].t), 8886); // "Ken" is the 7th word, said at 8886
  });

  it('counts "Locky Lockerson" once, not three times', () => {
    const s = buildStream(words(10, 'shout out to Locky Lockerson today'));
    assert.deepEqual(findHits(s, MENTION).map((h) => h.alias), ['Locky Lockerson']);
  });

  it('no Saquon: a stream full of other Barkleys and Kens has no hits', () => {
    const s = buildStream(words(0, 'Saquon Barkley over 80 rushing yards and Kenny Henderson likes the Eagles and Matt Barkley is retired'));
    assert.deepEqual(findHits(s, MENTION), []);
  });
});

describe('clips', () => {
  it('merges hits within 60 s into one clip at the first hit', () => {
    const s = buildStream([...words(100, 'Ken Barkley texted me'), ...words(150, 'Locky says hi'), ...words(400, 'Ken Barkley again')]);
    const clips = toClips(s, findHits(s, MENTION));
    assert.deepEqual(clips.map((c) => c.t), [100, 400]);
    assert.deepEqual(clips[0].aliases, ['Ken Barkley', 'Locky']);
  });

  it('quotes ~240–270 characters from just before the hit, cut at words, without caption marks', () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
    const s = buildStream([{ t: 0, text: long }, { t: 500, text: ' >> our friend Ken Barkley [music] former co-host' }, { t: 520, text: ` ${long}` }]);
    const [hit] = findHits(s, MENTION);
    const q = quoteAround(s, hit.index);
    assert.ok(q.startsWith('…') && q.endsWith('…'));
    assert.ok(q.length <= 272, `${q.length}`);
    assert.match(q, /our friend Ken Barkley former co-host/);
    assert.doesNotMatch(q, />>|\[music\]/);
    assert.doesNotMatch(q, /…word\d*[^\d\s]|wor…/);
  });

  it('cleanCaption drops speaker marks and tags', () => {
    assert.equal(cleanCaption('>> Yeah. [Music]  and  that'), 'Yeah. and that');
  });

  it('json3 events → word pieces at event start + offset', () => {
    const p = json3Pieces({ events: [{ tStartMs: 1000, segs: [{ utf8: 'our' }, { utf8: ' friend', tOffsetMs: 500 }] }, { tStartMs: 2000, segs: [{ utf8: '\n' }] }] });
    assert.deepEqual(p, [{ t: 1, text: 'our' }, { t: 1.5, text: ' friend' }, { t: 2, text: ' ' }]);
  });

  it('fmtT', () => {
    assert.equal(fmtT(8885), '2:28:05');
    assert.equal(fmtT(95), '1:35');
  });
});

describe('on air vs mentioned', () => {
  const ep = { id: 'ep-1', handicapper_id: 'h-kostos' };
  const mention = buildStream(words(100, 'our mutual friend Ken Barkley former co-host'));
  const intro = buildStream(words(100, 'joining us now the great Ken Barkley good morning'));

  it('a mention is "mentioned"', () => {
    assert.equal(desiredRows(ep, toClips(mention, findHits(mention, MENTION)), new Set())[0].kind, 'mentioned');
  });

  it('an intro line makes the episode "on_air"', () => {
    assert.equal(desiredRows(ep, toClips(intro, findHits(intro, MENTION)), new Set())[0].kind, 'on_air');
  });

  it('a bet credited to him on the episode makes it "on_air"', () => {
    assert.equal(desiredRows(ep, toClips(mention, findHits(mention, MENTION)), new Set([KEN]))[0].kind, 'on_air');
  });

  it('a host never appears on their own show', () => {
    const own = [{ handicapper_id: 'h-kostos', alias: 'Nick Kostos' }];
    const s = buildStream(words(0, 'this is Nick Kostos'));
    assert.deepEqual(desiredRows(ep, toClips(s, findHits(s, own)), new Set()), []);
  });
});

describe('write plan', () => {
  const row = (t: number, extra: Partial<AppearanceRow> = {}): AppearanceRow => ({ handicapper_id: KEN, episode_id: 'ep-1', t_seconds: t, kind: 'mentioned', quote: `q${t}`, source: 'captions', ...extra });

  it('new clips are upserted; unchanged ones are left; stale caption clips are removed', () => {
    const have = [row(100, { id: 'a' }), row(200, { id: 'b' }), row(300, { id: 'c', source: 'manual' })];
    const want = [row(100), row(250)];
    const p = planAppearances(have, want);
    assert.deepEqual(p.upserts.map((r) => r.t_seconds), [250]);
    assert.deepEqual(p.deletes, ['b']);
    assert.equal(p.unchanged, 1);
  });

  it('a changed kind or quote is rewritten; a rescan of the same file writes nothing', () => {
    const have = [row(100, { id: 'a' })];
    assert.equal(planAppearances(have, [row(100, { kind: 'on_air' })]).upserts.length, 1);
    assert.deepEqual(planAppearances(have, [row(100)]), { upserts: [], deletes: [], unchanged: 1 });
  });
});

describe('guest attribution aliases', () => {
  const handicappers = [{ id: 'h-kostos', name: 'Nick Kostos' }, { id: 'h-pizzola', name: 'Rob Pizzola' }, { id: KEN, name: 'Ken Barkley' }];
  const aliases = [
    ...['Ken Barkley', 'Locky', 'Lockerson', 'Locky Lockerson', 'LockyLockerson', 'Football Seasonson'].map((alias) => ({ handicapper_id: KEN, alias, match: 'attribution' })),
    { handicapper_id: KEN, alias: 'Barkley Mention Only', match: 'mention' },
  ];
  const idx = guestIndex(handicappers, aliases, 'h-kostos');

  it('maps every attribution alias, case-insensitive, whole name only', () => {
    for (const n of ['Ken Barkley', 'ken barkley', 'Locky', 'LOCKY', ' Lockerson ', 'Locky  Lockerson', 'LockyLockerson', 'Football Seasonson']) assert.equal(idx.get(nameKey(n)), KEN, n);
    for (const n of ['Ken', 'Barkley', 'Kenny Henderson', 'Saquon Barkley', 'Barkley Mention Only']) assert.equal(idx.get(nameKey(n)), undefined, n);
  });

  it('other guests are linked by their name as before; the host is not their own guest', () => {
    assert.equal(idx.get('rob pizzola'), 'h-pizzola');
    assert.equal(idx.get('nick kostos'), undefined);
  });

  it('a Kostos-episode bet said by "Locky" is credited to Ken, and stays on the Kostos moment', () => {
    const leg = { sport: 'NFL', away: 'Rams', home: 'Eagles', game_date: '2026-10-11', selection: 'Rams +3', stated_line: 3 };
    const input = {
      source: { title: 'YBYB', videoUrl: 'https://www.youtube.com/watch?v=x', videoId: 'x', aired: '2026-10-05' },
      bets: [
        { who: 'Locky', attribution: 'guest', bet_type: 'spread', teaser_points: null, stated_price: null, t: 900, confidence: 0.9, quote: 'Rams plus three.', reasons: [], legs: [leg] },
        { who: 'Kenny Henderson', attribution: 'guest', bet_type: 'spread', teaser_points: null, stated_price: null, t: 950, confidence: 0.9, quote: 'Rams plus three.', reasons: [], legs: [leg] },
      ],
    } as unknown as BetsFile;
    const mleg = { ...leg, away: 'Los Angeles Rams', home: 'Philadelphia Eagles', away_abbr: 'LAR', home_abbr: 'PHI', starts_at: '2026-10-11T17:00:00Z', match: 'unmatched' };
    const matched = { bets: [{ legs: [mleg] }, { legs: [mleg] }] } as unknown as MatchedFile;
    const d = buildDesired(input, matched, { handicapperId: 'h-kostos', hosts: ['Nick Kostos'], byName: idx, startedAt: new Date('2026-10-05T13:00:00Z'), now: '2026-10-05T14:00:00Z' });
    assert.equal(d.ideas[0].idea.handicapper_id, 'h-kostos');
    assert.equal(d.ideas[0].idea.guest_name, 'Locky');
    assert.equal(d.ideas[0].idea.guest_handicapper_id, KEN);
    assert.equal(d.ideas[1].idea.guest_handicapper_id, null);

    // Loaded before the alias existed (no link): a reload adds the link without a re-review.
    let n = 0;
    const opts = { episodeId: 'ep-1', newId: () => `id-${++n}` };
    const unlinked = buildDesired(input, matched, { handicapperId: 'h-kostos', hosts: ['Nick Kostos'], byName: new Map(), startedAt: new Date('2026-10-05T13:00:00Z'), now: '2026-10-05T14:00:00Z' });
    const stored = applyInMemory(emptyExisting(), planLoad(emptyExisting(), unlinked, opts), '2026-10-05T14:00:00Z');
    const reload = planLoad(stored, d, opts);
    assert.equal(reload.ideaUpdates.length, 1);
    assert.deepEqual(reload.ideaUpdates[0].patch, { guest_handicapper_id: KEN });
    assert.equal(reload.logInserts.length, 0);
  });
});

describe('extractor prompt', () => {
  it('lists the other names, or nothing when there are none', () => {
    assert.equal(aliasNote([]), '');
    const note = aliasNote([{ name: 'Ken Barkley', aliases: ['Ken Barkley', 'Locky', 'Football Seasonson'] }]);
    assert.match(note, /- Ken Barkley: also "Locky", "Football Seasonson"/);
    assert.doesNotMatch(note, /"Ken Barkley"/);
  });
});

describe('captionSources', () => {
  it('skips a stray file (.DS_Store) beside the show folders', () => {
    const root = mkdtempSync(join(tmpdir(), 'appearances-'));
    mkdirSync(join(root, 'captions'));
    writeFileSync(join(root, 'captions', 'abc123.en-orig.json3'), '{}');
    writeFileSync(join(root, '.DS_Store'), '');
    const src = captionSources([pathToFileURL(join(root, 'captions') + '/')], pathToFileURL(root + '/'));
    assert.deepEqual([...src.keys()], ['abc123']);
  });
});
