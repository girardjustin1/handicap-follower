/**
 * Finding new episodes and their captions with yt-dlp, and the pure rules that decide
 * what to do with each one (window, dedupe, caption status). yt-dlp and YouTube
 * metadata are free; nothing here spends money.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Videos still being processed after a stream ends, or uploaded this recently, get time for YouTube to add captions. */
export const CAPTION_GRACE_HOURS = 6;
/** yt-dlp's flat-playlist dates are approximate ("2 weeks ago"); allow this much slack before dropping a video as too old. */
export const APPROX_DATE_SLACK_DAYS = 7;
/** A video that fails this many times is marked failed for good and skipped until someone clears it. */
export const MAX_ATTEMPTS = 3;
export const SHOW_TZ = 'America/New_York';

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

export interface FlatEntry {
  id: string;
  title: string;
  /** Approximate (day-level or coarser) with --extractor-args youtubetab:approximate_date. */
  timestamp?: number | null;
  live_status?: string | null;
  duration?: number | null;
}

export interface VideoInfo {
  id: string;
  title: string;
  channel: string;
  uploaderId: string | null;
  liveStatus: string | null;
  releaseTimestamp: number | null;
  timestamp: number | null;
  uploadDate: string | null;
  duration: number | null;
  hasCaptions: boolean;
}

export interface JobRow {
  id: string;
  external_id: string | null;
  source_url: string;
  stage: string;
  attempts: number;
  permanent_failure: boolean;
  failed_step: string | null;
  error: string | null;
  created_at: string;
}

export interface Known {
  /** external_id → started_at of episodes already in Supabase. */
  loaded: Map<string, string>;
  /** external_id → the latest ingest_jobs row for it. */
  jobs: Map<string, JobRow>;
}

export type Skip = 'loaded' | 'done' | 'failed permanently' | 'too old';

// ---------------------------------------------------------------------------
// Pure rules
// ---------------------------------------------------------------------------

/** "14d", "48h", "2w" or a date (YYYY-MM-DD) → the earliest air time to consider. */
export function parseSince(s: string, now: Date): Date {
  const m = s.trim().match(/^(\d+(?:\.\d+)?)\s*([hdw])$/i);
  if (m) {
    const hours = Number(m[1]) * { h: 1, d: 24, w: 168 }[m[2].toLowerCase() as 'h' | 'd' | 'w'];
    return new Date(now.getTime() - hours * 3600_000);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return new Date(`${s.trim()}T00:00:00Z`);
  throw new Error(`--since: expected e.g. 14d, 48h, 2w or YYYY-MM-DD, got "${s}"`);
}

/** The air date as the show would say it (US Eastern). */
export function airedOn(epochSec: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOW_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(epochSec * 1000));
}

/** When the episode went out: stream start if it was live, else publish time. */
export const airedAt = (v: Pick<VideoInfo, 'releaseTimestamp' | 'timestamp'>) => v.releaseTimestamp ?? v.timestamp ?? null;

/**
 * A stream or premiere that hasn't started: yt-dlp refuses its details ("This live event will begin
 * in 10 hours.", "Premieres in 2 hours"). That's not a failure — it's listed as scheduled and
 * looked at again next run. Returns "in 10 hours" (or "later"), else null for a real error.
 */
export function scheduledStart(message: string): string | null {
  const m = /(?:live event will begin|premieres?|premiere will begin|will begin)\s+(in\s+[^.\n]+|a few moments|shortly)/i.exec(message);
  if (m) return m[1].trim();
  return /\b(this live event|premiere) will begin\b|\bis scheduled\b|upcoming live/i.test(message) ? 'later' : null;
}

/** The video id from a job's source_url, for rows written before external_id existed. */
export const videoIdFromUrl = (url: string) => url.match(/[?&]v=([\w-]{11})/)?.[1] ?? null;

/** Latest job row per video id. */
export function latestJobs(rows: JobRow[]): Map<string, JobRow> {
  const out = new Map<string, JobRow>();
  for (const r of rows) {
    const id = r.external_id ?? videoIdFromUrl(r.source_url);
    if (!id) continue;
    const cur = out.get(id);
    if (!cur || r.created_at > cur.created_at) out.set(id, r);
  }
  return out;
}

/**
 * Why a listed video should not be processed, or null if it is a candidate. Already loaded
 * and finished/permanently-failed jobs are skipped; anything listed as older than the
 * window (with slack, because flat-list dates are approximate) is dropped without a
 * metadata call.
 */
export function skipReason(e: FlatEntry, since: Date, known: Known): Skip | null {
  const started = known.loaded.get(e.id);
  if (started) return new Date(started) < since ? 'too old' : 'loaded';
  const job = known.jobs.get(e.id);
  if (job?.stage === 'done') return 'done';
  if (job?.permanent_failure) return 'failed permanently';
  if (e.timestamp && e.timestamp * 1000 < since.getTime() - APPROX_DATE_SLACK_DAYS * 86400_000) return 'too old';
  return null;
}

export type CaptionStatus = 'local' | 'available' | 'waiting_for_captions' | 'needs_whisper';

/**
 * Where this episode's transcript will come from.
 *   local                 a caption (or Whisper) file is already in episodes/captions/
 *   available             YouTube has English auto-captions; yt-dlp can fetch them (free)
 *   waiting_for_captions  live now, upcoming, still processing, or too new — try next run
 *   needs_whisper         finished, no captions — only Whisper (paid) can transcribe it
 *
 * `whisperAfterMin` (a show's YOUTUBE_SHOWS setting): don't wait for YouTube — a stream that
 * ended at least this long ago goes to Whisper, even while YouTube is still processing it
 * (post_live; its full audio can already be downloaded).
 */
export function captionStatus(v: VideoInfo, hasLocal: boolean, now: Date, whisperAfterMin: number | null = null): CaptionStatus {
  if (hasLocal) return 'local';
  if (v.hasCaptions) return 'available';
  if (['is_live', 'is_upcoming'].includes(v.liveStatus ?? '')) return 'waiting_for_captions';
  const at = airedAt(v);
  const ageHours = at ? (now.getTime() / 1000 - at - (v.duration ?? 0)) / 3600 : Infinity;
  if (v.liveStatus === 'post_live') {
    return whisperAfterMin !== null && at && v.duration && ageHours * 60 >= whisperAfterMin ? 'needs_whisper' : 'waiting_for_captions';
  }
  const grace = whisperAfterMin !== null ? whisperAfterMin / 60 : CAPTION_GRACE_HOURS;
  return ageHours < grace ? 'waiting_for_captions' : 'needs_whisper';
}

/** Parse `yt-dlp -J` output for one video. */
export function parseInfo(j: Record<string, unknown>): VideoInfo {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const caps = { ...(j.automatic_captions as Record<string, { ext: string }[]> | undefined), ...(j.subtitles as Record<string, { ext: string }[]> | undefined) };
  const hasCaptions = Object.entries(caps).some(([lang, fmts]) => /^en(-orig|-US|-GB)?$/.test(lang) && Array.isArray(fmts) && fmts.some((f) => f.ext === 'json3'));
  return {
    id: String(j.id),
    title: String(j.title ?? j.id),
    channel: String(j.channel ?? j.uploader ?? ''),
    uploaderId: str(j.uploader_id)?.toLowerCase() ?? null,
    liveStatus: str(j.live_status),
    releaseTimestamp: num(j.release_timestamp),
    timestamp: num(j.timestamp),
    uploadDate: str(j.upload_date),
    duration: num(j.duration),
    hasCaptions,
  };
}

// ---------------------------------------------------------------------------
// episodes/captions/index.tsv and starts.tsv
// ---------------------------------------------------------------------------

const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();

/** index.tsv: id, channel, upload_date, title, duration (as written by the first batch). */
export const indexRow = (v: VideoInfo) => [v.id, clean(v.channel), v.uploadDate ?? 'NA', clean(v.title), v.duration != null ? String(v.duration) : 'NA'];
/** starts.tsv: id, release_timestamp, timestamp ("NA" when yt-dlp has none). */
export const startsRow = (v: VideoInfo) => [v.id, v.releaseTimestamp != null ? String(v.releaseTimestamp) : 'NA', v.timestamp != null ? String(v.timestamp) : 'NA'];

/** Replace the row for this id in a TSV, or append it. Keeps every other line as it was. */
export function upsertTsv(text: string, row: string[]): string {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const line = row.join('\t');
  const i = lines.findIndex((l) => l.split('\t')[0] === row[0]);
  if (i >= 0) lines[i] = line;
  else lines.push(line);
  return `${lines.join('\n')}\n`;
}

export function writeTsvRows(captionsDir: URL, v: VideoInfo) {
  for (const [name, row] of [['index.tsv', indexRow(v)], ['starts.tsv', startsRow(v)]] as const) {
    const f = new URL(name, captionsDir);
    const before = existsSync(f) ? readFileSync(f, 'utf8') : '';
    const after = upsertTsv(before, row);
    if (after !== before) writeFileSync(f, after);
  }
}

/** The transcript file extract.ts should read, if there is one. */
export function localCaptionFile(captionsDir: URL, id: string): URL | null {
  for (const suffix of ['en-orig.json3', 'en.json3', 'whisper.json3']) {
    const f = new URL(`${id}.${suffix}`, captionsDir);
    if (existsSync(f)) return f;
  }
  return null;
}

// ---------------------------------------------------------------------------
// yt-dlp
// ---------------------------------------------------------------------------

const YTDLP = process.env.YTDLP_BIN || 'yt-dlp';
// YouTube sometimes asks datacenter IPs (GitHub runners) to sign in; a cookies.txt export gets past it.
const COOKIES = process.env.YTDLP_COOKIES_FILE ? ['--cookies', process.env.YTDLP_COOKIES_FILE] : [];

async function ytdlp(args: string[], timeoutMs = 120_000) {
  const { stdout } = await run(YTDLP, ['--no-warnings', '--ignore-config', ...COOKIES, ...args], { maxBuffer: 256 * 1024 * 1024, timeout: timeoutMs });
  return stdout;
}

/** The latest `limit` videos on a channel tab, without opening each one. */
export async function listChannel(listUrl: string, limit: number): Promise<FlatEntry[]> {
  const out = await ytdlp(['--flat-playlist', '--playlist-end', String(limit), '--extractor-args', 'youtubetab:approximate_date', '-J', listUrl]);
  const j = JSON.parse(out) as { entries?: FlatEntry[] };
  return (j.entries ?? []).filter((e) => e && typeof e.id === 'string');
}

/** Full metadata for one video; also saves the raw info JSON so captions can be fetched without a second lookup. */
export async function videoInfo(id: string, infoPath: URL): Promise<VideoInfo> {
  const out = await ytdlp(['-J', '--skip-download', '--', id]);
  writeFileSync(infoPath, out);
  return parseInfo(JSON.parse(out));
}

/** Which caption tracks to ask for, in order: both at once, then each alone. YouTube rate-limits
 * (HTTP 429) the two-track request more readily; one track on its own usually still comes back. */
export const CAPTION_TRIES: string[] = ['en,en-orig', 'en-orig', 'en'];

/** A temporary refusal from YouTube (rate limit): try again next run, not a strike against the video. */
export const isRateLimited = (msg: string) => /HTTP Error 429|Too Many Requests/i.test(msg);

/**
 * How a failed video is recorded: attempts and whether to give up on it. A rate limit is not
 * counted, so a busy YouTube never drops a video for good; anything else counts toward MAX_ATTEMPTS.
 */
export function failureRecord(prevAttempts: number, msg: string): { attempts: number; permanent: boolean; rateLimited: boolean } {
  const rateLimited = isRateLimited(msg);
  const attempts = rateLimited ? prevAttempts : prevAttempts + 1;
  return { attempts, permanent: !rateLimited && attempts >= MAX_ATTEMPTS, rateLimited };
}

/** Fetch English auto-captions as json3 into episodes/captions/<id>.en(.orig).json3. */
export async function fetchCaptions(infoPath: URL, captionsDir: URL, id: string): Promise<URL | null> {
  let last: unknown = null;
  for (const langs of CAPTION_TRIES) {
    await ytdlp([
      '--load-info-json', infoPath.pathname,
      '--skip-download', '--write-auto-subs', '--write-subs',
      '--sub-langs', langs, '--sub-format', 'json3',
      '-o', `${captionsDir.pathname}%(id)s.%(ext)s`,
    ]).then(() => { last = null; }, (e) => { last = e; });
    // yt-dlp exits non-zero when one of two variants fails (e.g. HTTP 429) even if the other landed.
    const file = localCaptionFile(captionsDir, id);
    if (file) return file;
    // No error and no file: YouTube has no captions yet; asking for one track won't change that.
    if (!last) return null;
  }
  throw last;
}

/** Bare audio for Whisper: mono 16 kHz 64 kbps mp3 (~0.5 MB a minute). Free; the transcription is what costs. */
export async function fetchAudio(id: string, dir: URL): Promise<URL> {
  // The low-bitrate track is plenty for Whisper (it's resampled to 16 kHz mono anyway), and a
  // stream YouTube is still processing comes in small DASH fragments, served slowly one at a
  // time: 8 at once (-N) cut a 3-hour show's download from ~45 minutes to a few.
  await ytdlp(
    ['-f', 'bestaudio[abr<=80]/bestaudio', '-N', '8', '-x', '--audio-format', 'mp3', '--postprocessor-args', 'ExtractAudio:-ar 16000 -ac 1 -b:a 64k', '-o', `${dir.pathname}%(id)s.%(ext)s`, '--', id],
    60 * 60_000,
  );
  return new URL(`${id}.mp3`, dir);
}
