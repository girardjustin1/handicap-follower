import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  betsByMessage, cutoffDate, discordMomentRow, isTest, messagesPrompt, msgId, planMessage, readLocal, selectMessages,
  type Stored,
} from './discord-import.ts';
import { attributionFor, channelFor, normalize } from './discord-sources.ts';
import type { Existing } from './load.ts';

const SQL = readFileSync(new URL('./fixtures/discord/messages.sql', import.meta.url), 'utf8');

function fixtureDb() {
  const path = join(mkdtempSync(join(tmpdir(), 'roar-discord-')), 'messages.sqlite');
  const db = new DatabaseSync(path);
  db.exec(SQL);
  db.close();
  return path;
}

test('normalize matches the app (emoji, case, punctuation)', () => {
  assert.equal(normalize('#🏈-NFL Picks!'), 'nfl-picks');
  assert.equal(normalize('🏀-nba-wnba-picks'), 'nba-wnba-picks');
  assert.equal(normalize(null), '');
});

test('channels: Cody Brown\'s pick channels by name words, first match wins', () => {
  assert.equal(channelFor({ server: 'X', channel: '🏈-nfl-picks' })?.label, 'nfl-picks');
  assert.equal(channelFor({ server: 'X', channel: '🏀-nba-wnba-picks' })?.label, 'nba/wnba-picks');
  assert.equal(channelFor({ server: 'X', channel: 'wnba' })?.sport, 'NBA/WNBA');
  assert.equal(channelFor({ server: 'X', channel: '⚾-mlb-picks' })?.sport, 'MLB');
  assert.equal(channelFor({ server: 'X', channel: '⚽-soccer-picks' })?.label, 'soccer-picks');
  assert.equal(channelFor({ server: 'X', channel: 'props-picks' })?.label, 'other picks channel');
  assert.equal(channelFor({ server: 'X', channel: 'general' }), null);
  assert.equal(channelFor({ server: 'X', channel: 'nflx' }), null);
  assert.equal(channelFor({ server: 'X', channel: null }), null);
  assert.ok(channelFor({ server: null, channel: 'nfl-picks' })?.host === 'codybrown');
});

test('attribution: Cody is own, anyone else a guest of codybrown, --host overrides the host', () => {
  const ch = channelFor({ server: null, channel: 'nfl-picks' })!;
  for (const a of ['Cody', 'cody brown', 'CodyBrownBets']) assert.deepEqual(attributionFor(ch, a), { kind: 'mapped', slug: 'codybrown' });
  assert.deepEqual(attributionFor(ch, 'SharpSam'), { kind: 'guest', hostSlug: 'codybrown', guestName: 'SharpSam' });
  assert.deepEqual(attributionFor(ch, 'SharpSam', 'test-host'), { kind: 'guest', hostSlug: 'test-host', guestName: 'SharpSam' });
  assert.deepEqual(attributionFor(ch, null), { kind: 'unmapped' });
  assert.deepEqual(attributionFor({ ...ch, host: null }, 'SharpSam'), { kind: 'unmapped' });
});

test('cutoff is US-Eastern midnight', () => {
  assert.equal(cutoffDate('2026-09-28').toISOString(), '2026-09-28T04:00:00.000Z');
  assert.equal(cutoffDate('2026-12-01').toISOString(), '2026-12-01T05:00:00.000Z');
  assert.throws(() => cutoffDate('Sep 28'));
});

test('reads the app database read-only and keeps only configured channels', () => {
  const path = fixtureDb();
  const all = readLocal(path, new Date('2026-01-01T00:00:00Z'));
  assert.equal(all.length, 6);
  const recent = readLocal(path, cutoffDate('2026-09-28'));
  assert.equal(recent.length, 5, 'the 2026-09-20 message is before the cutoff');
  const { kept, test: tests, otherChannel } = selectMessages(recent);
  assert.equal(kept.length, 3);
  assert.equal(tests, 1);
  assert.equal(otherChannel, 1);
  assert.ok(isTest(recent.find((m) => m.author === 'TestCapper')!));
  assert.equal(selectMessages(recent, { includeTest: true }).kept.length, 4);
  assert.throws(() => readLocal(join(tmpdir(), 'nope-roar.sqlite'), new Date()), /does not exist/);
});

test('prompt: one <message> per row with author, channel and a short id', () => {
  const { kept } = selectMessages(readLocal(fixtureDb(), cutoffDate('2026-09-28')));
  const p = messagesPrompt(kept, new Date('2026-10-10T00:00:00Z'));
  assert.equal((p.match(/<message /g) ?? []).length, 3);
  assert.match(p, /author="FixtureLou" channel="#🏈-nfl-picks" server="ROAR Fixture" at="2026-10-09 19:22 ET \(Fri\)" sport="NFL"/);
  assert.ok(p.includes(`id="${msgId(kept[0].msg)}"`));
  assert.ok(p.includes('Bet link: https://tail.link/fixture-2'));
});

const bet = (post_id: string, selection: string, extra = {}) => ({
  who: 'FixtureSam', attribution: 'own', bet_type: 'spread', post_id, teaser_points: null, stated_price: -110, quote: selection,
  legs: [{ sport: 'NFL', away: 'Chicago Bears', home: 'Green Bay Packers', game_date: '2026-10-11', selection, stated_line: 3.5 }],
  reasons: [{ text: 'divisional dog', t: 12 }], confidence: 0.9, notes: '', ...extra,
});

test('model output → bets per message; unknown ids dropped; image checks kept', () => {
  const { kept } = selectMessages(readLocal(fixtureDb(), cutoffDate('2026-09-28')));
  const id0 = msgId(kept[0].msg);
  const dropped: string[] = [];
  const { bets, checks } = betsByMessage({ bets: [bet(id0, 'Bears +3.5'), bet('nope', 'Jets +7')] as never, image_checks: [{ post_id: msgId(kept[1].msg), why: 'slip only' }] }, kept, (s) => dropped.push(s));
  assert.equal(bets.get(kept[0].msg.hash)!.length, 1);
  assert.equal(bets.get(kept[0].msg.hash)![0].t, 0);
  assert.equal(bets.get(kept[0].msg.hash)![0].reasons[0].t, null);
  assert.equal(bets.get(kept[1].msg.hash)!.length, 0);
  assert.equal(checks.get(kept[1].msg.hash), 'slip only');
  assert.equal(dropped.length, 1);
});

const empty = (): Existing => ({ moments: [], ideas: [], legs: [], reasons: [], snapshots: [], log: [], takes: {}, notifications: {}, momentReplies: {}, momentReactions: {}, saves: {} });
const stored = (author: string): Stored => {
  const b = bet('x', 'Bears +3.5', { who: author });
  return {
    id: 'cm1', hash: 'a'.repeat(64), status: 'extracted', attempts: 0, bets: [b] as never,
    matched: [{ ...b, legs: [{ ...b.legs[0], match: 'unmatched' }] }] as never,
    moment_id: null, author, channel: '🏈-nfl-picks', server: 'ROAR Fixture', body: 'Bears +3.5 at Packers (-110) 2u', captured_at: '2026-10-09T23:10:04.120Z', delivered_at: null,
  };
};
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const ctx = { handicapperId: 'h-cody', name: 'Cody Brown', byName: new Map<string, string>() };

test('load plan: a guest message is the host\'s, with guest_name = author, needs_review', () => {
  const { plan } = planMessage(stored('FixtureSam'), { kind: 'guest', hostSlug: 'codybrown', guestName: 'FixtureSam' }, ctx, empty(), { newId });
  assert.equal(plan.momentInserts.length, 1);
  assert.equal(plan.momentInserts[0].text, 'Bears +3.5 at Packers (-110) 2u');
  assert.equal(plan.momentInserts[0].posted_at, '2026-10-09T23:10:04.120Z');
  assert.equal(plan.ideaInserts.length, 1);
  const i = plan.ideaInserts[0];
  assert.equal(i.handicapper_id, 'h-cody');
  assert.equal(i.attribution, 'guest');
  assert.equal(i.guest_name, 'FixtureSam');
  assert.equal(i.review_status, 'needs_review', 'confidence 0.9 would confirm an X post; Discord never auto-confirms');
  const row = discordMomentRow({ hash: 'a'.repeat(64), channel: '🏈-nfl-picks' })(plan.momentInserts[0]) as Record<string, unknown>;
  assert.equal(row.source_kind, 'discord');
  assert.equal(row.external_id, `discord:${'a'.repeat(64)}`);
  assert.equal(row.source_label, '#🏈-nfl-picks');
  assert.equal(row.post_url, null);
  assert.equal(row.t_seconds, null);
});

test('load plan: Cody\'s own message is his own bet, still needs_review', () => {
  const { plan } = planMessage(stored('Cody'), { kind: 'mapped', slug: 'codybrown' }, ctx, empty(), { newId });
  const i = plan.ideaInserts[0];
  assert.equal(i.attribution, 'own');
  assert.equal(i.guest_name, null);
  assert.equal(i.review_status, 'needs_review');
});

// Cody's Week 5 post: props with only the player's team (or none). The leg TheRundown places
// by its player loads with TheRundown's teams; one known team and no game still loads (needs
// review); a leg with no team and no game skips only its own bet.
test('partial load: one bet with no team and no game is skipped, the rest of the message loads', () => {
  const prop = (sel: string, away: string, home = 'Unknown') =>
    bet('x', sel, { who: 'Cody', bet_type: 'player_prop', legs: [{ sport: 'NFL', away, home, game_date: '2026-10-11', selection: sel, stated_line: 3.5 }] });
  const found = prop('Rome Odunze Over 2.5 Receptions', 'Chicago Bears');
  const oneTeam = prop('Romeo Doubs Over 3.5 Receptions', 'Green Bay Packers');
  const noTeam = prop('Carnell Tate Over 45.5 Receiving Yards', 'Unknown');
  const s: Stored = {
    ...stored('Cody'),
    bets: [found, oneTeam, noTeam] as never,
    matched: [
      { ...found, legs: [{ ...found.legs[0], away: 'Chicago Bears', home: 'Green Bay Packers', away_abbr: 'CHI', home_abbr: 'GB', starts_at: '2026-10-11T17:00:00Z', match: 'matched',
        rundown: { event_id: '0d4e3b9569cd4b2df34ff020839d6b58', market_id: 58, market: 'player_receptions', found_by: 'player' },
        priced: { participant: 'Rome Odunze', participant_id: 13001467, books: { draftkings: { line: 2.5, price: -171 } } } }] },
      { ...oneTeam, legs: [{ ...oneTeam.legs[0], match: 'unmatched' }] },
      { ...noTeam, legs: [{ ...noTeam.legs[0], match: 'unmatched' }] },
    ] as never,
  };
  const { plan, skipped } = planMessage(s, { kind: 'mapped', slug: 'codybrown' }, ctx, empty(), { newId });
  assert.deepEqual(skipped.map((k) => [k.index, k.selection]), [[2, 'Carnell Tate Over 45.5 Receiving Yards']]);
  assert.match(skipped[0].problems[0], /teams missing/);
  assert.equal(plan.ideaInserts.length, 2);
  const legs = plan.legInserts;
  assert.deepEqual([legs[0].away, legs[0].home, legs[0].rundown_event_id], ['Chicago Bears', 'Green Bay Packers', '0d4e3b9569cd4b2df34ff020839d6b58']);
  assert.deepEqual([legs[1].away, legs[1].home, legs[1].rundown_event_id], ['Green Bay Packers', null, null]);
  assert.deepEqual(plan.ideaInserts.map((i) => [i.match_status, i.review_status]), [['matched', 'needs_review'], ['unmatched', 'needs_review']]);
  assert.equal(plan.snapInserts.length, 1);
});
