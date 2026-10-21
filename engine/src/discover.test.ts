import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CAPTION_TRIES, MAX_ATTEMPTS, airedOn, captionStatus, failureRecord, latestJobs, parseInfo, parseSince, skipReason, upsertTsv, videoIdFromUrl,
  type JobRow, type Known, type VideoInfo, scheduledStart,
} from './discover.ts';
import { channelHandle, wantsTitle, youtubeSource } from './sources.ts';

const NOW = new Date('2026-10-09T20:00:00Z');
const day = 86400;
const at = (iso: string) => Date.parse(iso) / 1000;

const job = (p: Partial<JobRow>): JobRow => ({
  id: 'j', external_id: null, source_url: '', stage: 'queued', attempts: 0, permanent_failure: false,
  failed_step: null, error: null, created_at: '2026-10-09T00:00:00Z', ...p,
});
const known = (loaded: Record<string, string> = {}, jobs: JobRow[] = []): Known => ({ loaded: new Map(Object.entries(loaded)), jobs: latestJobs(jobs) });
const info = (p: Partial<VideoInfo>): VideoInfo => ({
  id: 'abc', title: 't', channel: 'c', uploaderId: null, liveStatus: 'was_live', releaseTimestamp: at('2026-10-08T12:55:00Z'),
  timestamp: null, uploadDate: '20261008', duration: 11000, hasCaptions: false, ...p,
});

test('parseSince understands hours, days, weeks and dates', () => {
  assert.equal(parseSince('14d', NOW).toISOString(), '2026-09-25T20:00:00.000Z');
  assert.equal(parseSince('48h', NOW).toISOString(), '2026-10-07T20:00:00.000Z');
  assert.equal(parseSince('1w', NOW).toISOString(), '2026-10-02T20:00:00.000Z');
  assert.equal(parseSince('2026-10-01', NOW).toISOString(), '2026-10-01T00:00:00.000Z');
  assert.throws(() => parseSince('yesterday', NOW));
});

test('airedOn uses the US-Eastern date, matching how the shows title themselves', () => {
  // Kostos goes live at 8:55am ET = 12:55 UTC; a late-night stream after 8pm ET is still "that day".
  assert.equal(airedOn(at('2026-10-07T12:55:06Z')), '2026-10-07');
  assert.equal(airedOn(at('2026-10-08T02:30:00Z')), '2026-10-07');
});

test('videoIdFromUrl reads the id from a watch URL', () => {
  assert.equal(videoIdFromUrl('https://www.youtube.com/watch?v=50fRfu9KmRE'), '50fRfu9KmRE');
  assert.equal(videoIdFromUrl('https://youtu.be/x'), null);
});

test('latestJobs keeps the newest row per video, including rows with only a source_url', () => {
  const m = latestJobs([
    job({ id: 'old', source_url: 'https://www.youtube.com/watch?v=50fRfu9KmRE', stage: 'failed', created_at: '2026-10-09T17:00:00Z' }),
    job({ id: 'new', external_id: '50fRfu9KmRE', source_url: 'x', stage: 'done', created_at: '2026-10-09T18:00:00Z' }),
  ]);
  assert.equal(m.get('50fRfu9KmRE')?.id, 'new');
});

test('skipReason: already-loaded episodes are skipped, or dropped if before the window', () => {
  const since = parseSince('14d', NOW);
  const k = known({ inWindow: '2026-10-08T12:55:14Z', outside: '2026-09-20T12:00:00Z' });
  assert.equal(skipReason({ id: 'inWindow', title: '' }, since, k), 'loaded');
  assert.equal(skipReason({ id: 'outside', title: '' }, since, k), 'too old');
});

test('skipReason: done and permanently failed jobs are skipped; retryable failures and waiting ones are not', () => {
  const since = parseSince('14d', NOW);
  const k = known({}, [
    job({ external_id: 'done1', stage: 'done' }),
    job({ external_id: 'dead', stage: 'failed', attempts: MAX_ATTEMPTS, permanent_failure: true }),
    job({ external_id: 'retry', stage: 'failed', attempts: 1 }),
    job({ external_id: 'wait', stage: 'waiting_for_captions' }),
  ]);
  assert.equal(skipReason({ id: 'done1', title: '' }, since, k), 'done');
  assert.equal(skipReason({ id: 'dead', title: '' }, since, k), 'failed permanently');
  assert.equal(skipReason({ id: 'retry', title: '' }, since, k), null);
  assert.equal(skipReason({ id: 'wait', title: '' }, since, k), null);
});

test('skipReason: approximate flat-list dates get slack before a video is dropped as too old', () => {
  const since = parseSince('14d', NOW); // 2026-09-25T20:00Z
  const k = known();
  // yt-dlp says "2 weeks ago" → Sep 27 for everything from Sep 21–25; those still get a precise look.
  assert.equal(skipReason({ id: 'a', title: '', timestamp: at('2026-09-27T00:00:00Z') }, since, k), null);
  assert.equal(skipReason({ id: 'b', title: '', timestamp: at('2026-09-20T00:00:00Z') }, since, k), null);
  assert.equal(skipReason({ id: 'c', title: '', timestamp: at('2026-09-10T00:00:00Z') }, since, k), 'too old');
  assert.equal(skipReason({ id: 'd', title: '' }, since, k), null); // no date at all → look it up
});

test('captionStatus: live or still-processing streams wait; finished ones without captions need Whisper', () => {
  assert.equal(captionStatus(info({ hasCaptions: true }), false, NOW), 'available');
  assert.equal(captionStatus(info({}), true, NOW), 'local');
  assert.equal(captionStatus(info({ liveStatus: 'is_live' }), false, NOW), 'waiting_for_captions');
  assert.equal(captionStatus(info({ liveStatus: 'is_upcoming' }), false, NOW), 'waiting_for_captions');
  assert.equal(captionStatus(info({ liveStatus: 'post_live' }), false, NOW), 'waiting_for_captions');
  // A show set to whisperAfterMin: a stream that ended 25 minutes ago goes to Whisper even while
  // YouTube is still processing it; one that ended 10 minutes ago, or is still live, waits.
  const ended = (min: number, liveStatus = 'post_live') => info({ liveStatus, releaseTimestamp: NOW.getTime() / 1000 - 3 * 3600 - min * 60, duration: 3 * 3600 });
  assert.equal(captionStatus(ended(25), false, NOW, 20), 'needs_whisper');
  assert.equal(captionStatus(ended(10), false, NOW, 20), 'waiting_for_captions');
  assert.equal(captionStatus(ended(25), false, NOW), 'waiting_for_captions', 'without the setting: wait for YouTube');
  assert.equal(captionStatus(ended(25, 'is_live'), false, NOW, 20), 'waiting_for_captions');
  assert.equal(captionStatus(ended(25, 'was_live'), false, NOW, 20), 'needs_whisper');
  assert.equal(captionStatus({ ...ended(25), hasCaptions: true }, false, NOW, 20), 'available', 'captions, when there, are still free');
  assert.equal(captionStatus(info({ liveStatus: 'was_live' }), false, NOW), 'needs_whisper');
  // Uploaded an hour ago (after its run time): give YouTube time to caption it.
  const fresh = info({ liveStatus: 'not_live', releaseTimestamp: null, timestamp: NOW.getTime() / 1000 - 3600, duration: 600 });
  assert.equal(captionStatus(fresh, false, NOW), 'waiting_for_captions');
  assert.equal(captionStatus({ ...fresh, timestamp: NOW.getTime() / 1000 - 2 * day }, false, NOW), 'needs_whisper');
});

test('parseInfo finds English json3 captions (auto or uploaded) and nothing else', () => {
  const base = { id: 'x', title: 'T', channel: 'C', uploader_id: '@TheKostos', live_status: 'was_live', release_timestamp: 1, duration: 5 };
  assert.equal(parseInfo({ ...base, automatic_captions: { 'en-orig': [{ ext: 'json3' }] } }).hasCaptions, true);
  assert.equal(parseInfo({ ...base, subtitles: { en: [{ ext: 'json3' }] } }).hasCaptions, true);
  assert.equal(parseInfo({ ...base, automatic_captions: { fr: [{ ext: 'json3' }] } }).hasCaptions, false);
  assert.equal(parseInfo({ ...base, automatic_captions: {} }).hasCaptions, false);
  assert.equal(parseInfo(base).uploaderId, '@thekostos');
  assert.equal(parseInfo(base).timestamp, null);
});

test('upsertTsv replaces the row for an id in place, or appends, keeping one trailing newline', () => {
  const t = 'a\t1\nb\t2\n';
  assert.equal(upsertTsv(t, ['b', '3']), 'a\t1\nb\t3\n');
  assert.equal(upsertTsv(t, ['c', '4']), 'a\t1\nb\t2\nc\t4\n');
  assert.equal(upsertTsv('', ['c', '4']), 'c\t4\n');
  assert.equal(upsertTsv(upsertTsv(t, ['c', '4']), ['c', '4']), 'a\t1\nb\t2\nc\t4\n'); // idempotent
});

test('youtubeSource points each show at the tab that has its full episodes', () => {
  const s = { slug: 'kostos', name: 'Nick Kostos', handicapperId: 'h', kind: 'youtube' as const, label: '', url: 'https://www.youtube.com/@TheKostos' };
  assert.equal(youtubeSource(s).listUrl, 'https://www.youtube.com/@TheKostos/streams');
  assert.equal(youtubeSource({ ...s, slug: 'allin', url: 'https://www.youtube.com/@Cousins_AllIn/' }).listUrl, 'https://www.youtube.com/@Cousins_AllIn/videos');
  assert.deepEqual(youtubeSource({ ...s, slug: 'allin' }).hosts, ['Million Dollar Marco', 'Tony Sharp']);
  assert.equal(youtubeSource({ ...s, slug: 'new' }).listUrl, 'https://www.youtube.com/@TheKostos/videos');
  assert.equal(channelHandle('https://www.youtube.com/@Cousins_AllIn'), '@cousins_allin');
});

test("Cowherd: only the Friday Blazin' 5 videos, not the rest of The Herd", () => {
  const s = youtubeSource({ slug: 'cowherd', name: 'Colin Cowherd', handicapperId: 'h', kind: 'youtube', label: '', url: 'https://www.youtube.com/@TheHerdwithColinCowherd' });
  assert.equal(s.listUrl, 'https://www.youtube.com/@TheHerdwithColinCowherd/videos');
  assert.deepEqual(s.hosts, ['Colin Cowherd']);
  assert.ok(wantsTitle(s, "Colin Cowherd's NFL Week 5 Predictions: Bills-Rams, 49ers-Seahawks, Bears-Packers | Blazin' 5"));
  assert.ok(wantsTitle(s, 'Blazin’ 5: Colin picks Week 12'));
  assert.ok(wantsTitle(s, 'BLAZING FIVE'));
  assert.ok(!wantsTitle(s, 'Bucs-Cowboys PREDICTION: Dallas NEEDS Dak + Bo Nix & Broncos OFFENSIVE STRUGGLES | Cowherd'));
  assert.ok(!wantsTitle(s, 'Herd Hierarchy: 49ers, Bills, Seahawks, Cowboys, Chiefs, Bears | Colin Cowherd: HERD NFL'));
  // Shows without a filter take every video.
  assert.ok(wantsTitle(youtubeSource({ ...s, slug: 'allin', url: 'https://www.youtube.com/@Cousins_AllIn' }), 'anything'));
});

test('Deep Dive: the weekly preview, not the 2nd Half Bets streams; GM Shuffle: previews only', () => {
  const dd = youtubeSource({ slug: 'drewdinsick', name: 'Drew Dinsick', handicapperId: 'h', kind: 'youtube', label: '', url: 'https://www.youtube.com/@DeepDivePodcast' });
  assert.equal(dd.listUrl, 'https://www.youtube.com/@DeepDivePodcast/streams');
  assert.ok(wantsTitle(dd, 'NFL Week 5 Betting Preview: All 15 Games, Odds and Injuries'));
  assert.ok(!wantsTitle(dd, '2nd Half Bets: Thursday Night Football, Bucs at Cowboys'));
  assert.ok(!wantsTitle(dd, 'Second Half Bets: Monday Night Football'));
  const gm = youtubeSource({ ...dd, slug: 'abebefe', name: 'Femi Abebefe', url: 'https://www.youtube.com/@TheGMShuffle' });
  assert.equal(gm.listUrl, 'https://www.youtube.com/@TheGMShuffle/videos');
  assert.ok(wantsTitle(gm, 'NFL Week 5 Preview + Big Changes In Philadelphia | The GM Shuffle'));
  assert.ok(wantsTitle(gm, 'NFL Week 2 Preview + Best Bets | The GM Shuffle'));
  assert.ok(!wantsTitle(gm, 'NFL Week 4 Takeaways: Who Is The Best Team In The AFC? | The GM Shuffle'));
});

test('a YouTube rate limit (429) is retried next run, never a strike; other failures count', () => {
  const r429 = failureRecord(2, 'ERROR: Unable to download video subtitles for \'en\': HTTP Error 429: Too Many Requests');
  assert.deepEqual(r429, { attempts: 2, permanent: false, rateLimited: true });
  assert.deepEqual(failureRecord(2, 'extract failed: bad JSON'), { attempts: 3, permanent: true, rateLimited: false });
  assert.deepEqual(failureRecord(0, 'network down'), { attempts: 1, permanent: false, rateLimited: false });
  // Captions: both tracks first, then each on its own.
  assert.deepEqual(CAPTION_TRIES, ['en,en-orig', 'en-orig', 'en']);
});

test('Hold The Phone: Videos and Streams, picks episodes only', () => {
  const s = youtubeSource({ slug: 'holdthephone', name: 'Hold The Phone', handicapperId: 'h', kind: 'youtube', label: '', url: 'https://www.youtube.com/@HoldthePhoneShow/streams' });
  assert.deepEqual(s.listUrls, ['https://www.youtube.com/@HoldthePhoneShow/videos', 'https://www.youtube.com/@HoldthePhoneShow/streams']);
  assert.equal(s.listUrl, 'https://www.youtube.com/@HoldthePhoneShow/videos');
  for (const t of ['NFL Week 6 Betting Picks & Opening Line Predictions', 'Best Bets Monday Night Football: Bills vs Rams',
    'Best Bets College Football Week 6: Georgia-Alabama, Texas-Oklahoma', 'NFL Week 5 LIVE: Best Bets & Subscribers Call-In!']) assert.ok(wantsTitle(s, t), t);
  for (const t of ['Turning $10 into $10,000 (NFL Ladder Challenge)', '76ers - Knicks: End Game Reaction LIVE']) assert.ok(!wantsTitle(s, t), t);
  // One-tab shows keep a single list.
  assert.deepEqual(youtubeSource({ ...s, slug: 'kostos', url: 'https://www.youtube.com/@TheKostos' }).listUrls, ['https://www.youtube.com/@TheKostos/streams']);
});

test('scheduledStart: a stream that hasn\'t started is scheduled, not a failure', () => {
  // The real yt-dlp error for SportsLine's next Early Edge, Oct 20.
  assert.equal(scheduledStart('ERROR: [youtube] VjXU7zCn70c: This live event will begin in 10 hours.'), 'in 10 hours');
  assert.equal(scheduledStart('ERROR: [youtube] abc: Premieres in 2 hours'), 'in 2 hours');
  assert.equal(scheduledStart('ERROR: [youtube] abc: This live event will begin in a few moments.'), 'in a few moments');
  assert.equal(scheduledStart('ERROR: [youtube] abc: Video unavailable'), null);
  assert.equal(scheduledStart('HTTP Error 429: Too Many Requests'), null);
});
