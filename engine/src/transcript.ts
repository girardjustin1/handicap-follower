/**
 * Parse a YouTube transcript export (the .md format in episodes/) into
 * timestamped lines, dropping music/filler segments.
 *
 *   - [1:36:14](https://www.youtube.com/watch?v=...&t=5774s) I like the Ravens as well...
 */
import { readFileSync } from 'node:fs';

export interface Line {
  /** Seconds into the video. */
  t: number;
  text: string;
}

export interface Transcript {
  title: string;
  videoUrl: string;
  videoId: string;
  lines: Line[];
}

const FILLER = /^(?:(?:heat|hey|n|what|one|watch)[.,!?]?\s*)+$/i;

export function parseTranscript(path: string): Transcript {
  const raw = readFileSync(path, 'utf8');
  const title = raw.match(/^# (.+)$/m)?.[1]?.trim() ?? '';
  const videoUrl = raw.match(/^(https:\/\/www\.youtube\.com\/watch\?v=[\w-]+)/m)?.[1] ?? '';
  const videoId = new URL(videoUrl).searchParams.get('v') ?? '';
  const lines: Line[] = [];
  for (const m of raw.matchAll(/^- \[[\d:]+\]\([^)]*?[?&]t=(\d+)s\)\s*(.*)$/gm)) {
    const text = m[2].trim();
    if (!text || FILLER.test(text)) continue;
    lines.push({ t: Number(m[1]), text });
  }
  return { title, videoUrl, videoId, lines };
}

/**
 * Parse a YouTube auto-caption file (yt-dlp `--sub-format json3`) into lines,
 * grouping caption events into ~`windowSec` chunks so timestamps stay cheap.
 */
export function parseJson3(path: string, meta: { title: string; videoId: string }, windowSec = 30): Transcript {
  const data = JSON.parse(readFileSync(path, 'utf8')) as {
    events?: { tStartMs?: number; segs?: { utf8?: string }[] }[];
  };
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const ev of data.events ?? []) {
    const text = (ev.segs ?? []).map((s) => s.utf8 ?? '').join('').replace(/\s+/g, ' ').trim();
    if (!text || FILLER.test(text) || /^\[(music|applause)\]$/i.test(text)) continue;
    const t = Math.floor((ev.tStartMs ?? 0) / 1000);
    if (!cur || t - cur.t >= windowSec) {
      if (cur) lines.push(cur);
      cur = { t, text };
    } else {
      cur.text += ` ${text}`;
    }
  }
  if (cur) lines.push(cur);
  const videoUrl = `https://www.youtube.com/watch?v=${meta.videoId}`;
  return { title: meta.title, videoUrl, videoId: meta.videoId, lines };
}

/** Compact form for the model: one line per segment, prefixed with its second. */
export function toPromptText(tr: Transcript) {
  return tr.lines.map((l) => `[${l.t}] ${l.text}`).join('\n');
}
