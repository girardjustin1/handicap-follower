import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TTL, URGENCY, deepLink, outcome, parseArgs, payloadFor, plan, pushTitle, tagFor, threadHash, wants, type Prefs, type Row, type Sub } from './push.ts';

const row = (o: Partial<Row> = {}): Row => ({
  id: 'n1', user_id: 'user_a', kind: 'new_call', title: 'Kostos called Ravens +3.5.', body: 'See the reasoning and current line.',
  idea_id: 'idea-1', handicapper_id: 'h-kostos', thread: null, created_at: '2026-10-10T12:00:00Z', ...o,
});
const sub = (o: Partial<Sub> = {}): Sub => ({
  id: 's1', user_id: 'user_a', endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a', created_at: '2026-10-10T11:00:00Z', failures: 0, ...o,
});
const prefs = (o: Partial<Prefs> = {}): Prefs => ({ user_id: 'user_a', push_new_call: true, push_results: true, push_line_moves: true, push_daily: false, push_mentions: true, ...o });
const slugOf = (id: string) => ({ 'h-kostos': 'kostos' })[id];

test('payload: ROAR copy without the closing period, deep link to the idea', () => {
  const p = payloadFor(row(), slugOf);
  assert.equal(p.title, 'Kostos called Ravens +3.5');
  assert.equal(p.body, 'See the reasoning and current line.');
  assert.equal(p.hash, '#/idea/idea-1');
  assert.equal(p.tag, 'call:idea-1');
  assert.equal(pushTitle('Final whistle: Ravens +3.5 won.'), 'Final whistle: Ravens +3.5 won');
  assert.equal(pushTitle('Line moved…'), 'Line moved…');
});

test('deep links match the Inbox: idea, else handicapper, else My bets for results, else Inbox', () => {
  assert.equal(deepLink({ kind: 'new_call', idea_id: null, handicapper_id: 'h-kostos' }, slugOf), '#/capper/kostos');
  assert.equal(deepLink({ kind: 'result', idea_id: null, handicapper_id: null }, slugOf), '#/bets');
  assert.equal(deepLink({ kind: 'daily', idea_id: null, handicapper_id: null }, slugOf), '#/inbox');
});

test('tags collapse alerts about the same thing', () => {
  assert.equal(tagFor({ id: 'n1', kind: 'line_moved', idea_id: 'i' }), 'line:i');
  assert.equal(tagFor({ id: 'n1', kind: 'result', idea_id: 'i' }), 'result:i');
  assert.equal(tagFor({ id: 'n9', kind: 'daily', idea_id: null }), 'daily');
  assert.equal(tagFor({ id: 'n9', kind: 'new_call', idea_id: null }), 'new_call:n9');
});

test('opt-ins: defaults are calls, results, line moves, mentions on; daily off; unknown kinds never', () => {
  assert.equal(wants('new_call', undefined), true);
  assert.equal(wants('daily', undefined), false);
  assert.equal(wants('daily', prefs({ push_daily: true })), true);
  assert.equal(wants('result', prefs({ push_results: false })), false);
  assert.equal(wants('reply', undefined), false);
});

test('plan: only devices subscribed before the row; kind off or no device = nothing to send', () => {
  const rows = [row(), row({ id: 'n2', kind: 'daily' }), row({ id: 'n3', user_id: 'user_b' }), row({ id: 'n4', created_at: '2026-10-10T10:00:00Z' })];
  const p = plan(rows, [sub(), sub({ id: 's2', created_at: '2026-10-10T13:00:00Z' })], [prefs()]);
  assert.deepEqual(p.map((x) => [x.row.id, x.subs.map((s) => s.id), x.skip]), [
    ['n1', ['s1'], null],
    ['n2', [], 'kind off'],
    ['n3', [], 'no device'],
    ['n4', [], 'no device'],
  ]);
});

test('push service answers: 2xx ok, 410 gone (prune), 404 gone unless the device is minutes old, else retry', () => {
  const now = Date.parse('2026-10-10T12:00:00Z');
  assert.equal(outcome(201), 'ok');
  assert.equal(outcome(410, sub({ created_at: '2026-10-10T11:59:00Z' }), now), 'gone');
  assert.equal(outcome(404, sub({ created_at: '2026-10-10T11:00:00Z' }), now), 'gone');
  assert.equal(outcome(404, sub({ created_at: '2026-10-10T11:59:00Z' }), now), 'retry');
  assert.equal(outcome(404, sub({ created_at: '2026-10-10T11:59:00Z', failures: 1 }), now), 'gone');
  assert.equal(outcome(429), 'retry');
  assert.equal(outcome(undefined), 'retry');
});

test('args', () => {
  assert.deepEqual(parseArgs(['--dry-run', '--only-user', 'user_abc']), { dryRun: true, onlyUser: 'user_abc', maxAge: '6h', test: false });
  assert.throws(() => parseArgs(['--test']), /--only-user/);
  assert.throws(() => parseArgs(['--only-user', 'bob']), /Clerk user id/);
  assert.throws(() => parseArgs(['--max-age', 'soon']), /max-age/);
  assert.throws(() => parseArgs(['--nope']), /Unknown option/);
});

const TAKE = '7c1e1a52-1d0b-4c7e-9a43-2f3d7b0f1a11';
const MOMENT = '0b9d2c4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const mention = (o: Partial<Row> = {}) => row({ id: 'n7', kind: 'mention', title: '@tony mentioned you', body: '@girardjustin agreed, grabbed it', handicapper_id: null, thread: `take:${TAKE}`, ...o });

test('mentions: a known kind, on by default, switched by push_mentions', () => {
  assert.equal(wants('mention', undefined), true);
  assert.equal(wants('mention', prefs()), true);
  assert.equal(wants('mention', prefs({ push_mentions: false })), false);
  assert.equal(wants('mention', prefs({ push_new_call: false, push_results: false, push_line_moves: false })), true);
  assert.equal(TTL.mention, 12 * 3600);
  assert.equal(URGENCY.mention, 'high');
  const p = plan([mention()], [sub()], [prefs({ push_mentions: false })]);
  assert.equal(p[0].skip, 'kind off');
  assert.equal(plan([mention()], [sub()], [prefs()])[0].skip, null);
});

test('mentions: open the conversation (the router’s #/thread/<kind>/<id>), else the idea', () => {
  assert.equal(threadHash(`take:${TAKE}`), `#/thread/take/${TAKE}`);
  assert.equal(threadHash(`moment:${MOMENT}`), `#/thread/moment/${MOMENT}`);
  assert.equal(threadHash('reply:nope'), null);
  assert.equal(threadHash(null), null);
  assert.equal(deepLink(mention(), slugOf), `#/thread/take/${TAKE}`);
  assert.equal(deepLink(mention({ thread: `moment:${MOMENT}`, idea_id: null }), slugOf), `#/thread/moment/${MOMENT}`);
  assert.equal(deepLink(mention({ thread: null }), slugOf), '#/idea/idea-1');
  assert.equal(deepLink(mention({ thread: null, idea_id: null }), slugOf), '#/inbox');
  // Other kinds ignore a thread.
  assert.equal(deepLink({ kind: 'new_call', idea_id: 'idea-1', handicapper_id: null, thread: `take:${TAKE}` }, slugOf), '#/idea/idea-1');
});

test('mentions: each one is its own push (tag mention:<notification id>), with the author in the title', () => {
  assert.equal(tagFor({ id: 'n7', kind: 'mention', idea_id: 'idea-1' }), 'mention:n7');
  assert.equal(tagFor({ id: 'n8', kind: 'mention', idea_id: null }), 'mention:n8');
  const p = payloadFor(mention(), slugOf);
  assert.deepEqual([p.title, p.body, p.hash, p.tag, p.kind], ['@tony mentioned you', '@girardjustin agreed, grabbed it', `#/thread/take/${TAKE}`, 'mention:n7', 'mention']);
});
