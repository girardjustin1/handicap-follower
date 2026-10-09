/**
 * Transcribe a show that has no YouTube captions with OpenAI Whisper (PAID — about
 * $0.006 a minute, ~$1.10 for a three-hour stream). Only ingest.ts calls this, and only
 * after the run's Budget has approved it.
 *
 * The result is written in YouTube's json3 shape (events → segs → utf8) as
 * episodes/captions/<id>.whisper.json3, so extract.ts reads it exactly like captions.
 */
import { execFile } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);

const ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions';
const MODEL = 'whisper-1';
/** whisper-1 caps uploads at 25 MB; stay under it so multipart framing never pushes a chunk over. */
export const MAX_UPLOAD_BYTES = 24 * 1024 * 1024;

export interface Segment {
  start: number;
  end: number;
  text: string;
}

/** Split a duration into contiguous (offset, duration) chunks that each fit the upload limit. */
export function planChunks(totalSec: number, totalBytes: number, maxBytes = MAX_UPLOAD_BYTES): [number, number][] {
  if (totalBytes <= maxBytes || totalSec <= 0) return [[0, totalSec]];
  const n = Math.ceil(totalBytes / maxBytes);
  const len = totalSec / n;
  return Array.from({ length: n }, (_, i) => [i * len, i === n - 1 ? totalSec - i * len : len] as [number, number]);
}

/** Whisper segments → the json3 shape parseJson3 in transcript.ts reads. */
export function segmentsToJson3(segments: Segment[]) {
  return {
    events: segments
      .filter((s) => s.text.trim())
      .map((s) => ({ tStartMs: Math.round(s.start * 1000), dDurationMs: Math.max(0, Math.round((s.end - s.start) * 1000)), segs: [{ utf8: s.text.trim() }] })),
  };
}

async function probeSeconds(file: string) {
  const { stdout } = await run('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_format', file]);
  return Number((JSON.parse(stdout) as { format?: { duration?: string } }).format?.duration ?? 0);
}

async function transcribeChunk(file: string, key: string): Promise<Segment[]> {
  const form = new FormData();
  form.set('model', MODEL);
  form.set('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  form.set('file', new Blob([readFileSync(file)], { type: 'audio/mpeg' }), 'audio.mp3');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form });
    if (res.ok) return ((await res.json()) as { segments?: Segment[] }).segments ?? [];
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 5000 * 2 ** attempt));
      continue;
    }
    throw new Error(`Whisper HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

/**
 * Transcribe an mp3 and write <id>.whisper.json3. Returns the file and the minutes billed.
 */
export async function transcribe(audio: URL, out: URL, workDir: URL): Promise<{ file: URL; minutes: number }> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('OPENAI_API_KEY is not set');
  const total = await probeSeconds(audio.pathname);
  const plan = planChunks(total, statSync(audio).size);
  const segments: Segment[] = [];
  for (const [i, [offset, len]] of plan.entries()) {
    const chunk = plan.length === 1 ? audio.pathname : new URL(`chunk_${i}.mp3`, workDir).pathname;
    if (plan.length > 1) await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', offset.toFixed(3), '-i', audio.pathname, '-t', len.toFixed(3), '-c', 'copy', chunk]);
    for (const s of await transcribeChunk(chunk, key)) segments.push({ start: s.start + offset, end: s.end + offset, text: s.text });
  }
  writeFileSync(out, JSON.stringify(segmentsToJson3(segments)));
  return { file: out, minutes: Math.ceil(total / 60) };
}
