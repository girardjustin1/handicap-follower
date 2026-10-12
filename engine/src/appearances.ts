/**
 * Find every moment a handicapper is on a show, or talked about on one, from the saved captions.
 *
 *   pnpm appearances [--dry-run] [--since 14d|YYYY-MM-DD] [--only <videoId>] [--captions <dir>]...
 *
 * Free: reads caption files on disk and Supabase, never Claude, TheRundown or X.
 *
 *   - Names come from handicapper_aliases with match = 'mention' (e.g. "Ken Barkley", "Locky").
 *     Whole words, case-insensitive; bare first or last names are never aliases, so "Saquon
 *     Barkley" or "Kenny Henderson" don't match.
 *   - Hits within 60 s of each other are one clip, at the first hit's second, with a ~240–270-char
 *     quote from just before it.
 *   - kind = 'on_air' when the person is a guest on that episode (a bet credited to them there,
 *     or an intro like "joining us now … Ken Barkley"), else 'mentioned'.
 *   - Writes handicapper_appearances: upserts by (handicapper, episode, t_seconds) and removes
 *     caption clips a re-scan no longer finds (rows with source 'manual' are never touched).
 *     An episode not stored yet (captions fetched, not loaded) is skipped and reported; ingest
 *     runs this again after the load.
 *   - --dry-run prints the clips and the plan without writing.
 *
 * Caption files: <id>.en-orig.json3 / .en.json3 / .whisper.json3 in episodes/captions/ (or each
 * --captions dir, in order — the first file found for a video wins), plus the .md transcript
 * exports under episodes/<dir>/ for shows that only have one.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseSince } from './discover.ts';
import { parseTranscript } from './transcript.ts';

export interface Piece { t: number; text: string }
export interface Stream { text: string; starts: number[]; times: number[] }
export interface Alias { handicapper_id: string; alias: string }
export interface Hit { handicapperId: string; alias: string; index: number; t: number }
export interface Clip { handicapperId: string; t: number; index: number; aliases: string[]; quote: string; intro: boolean }

export const MERGE_SEC = 60;
/** About 240–270 characters: enough to carry the point, which usually comes right after the name. */
export const QUOTE_CHARS = 270;
/** How much comes before the name ("our friend Ken Barkley…"). */
export const QUOTE_LEAD = 16;

// ---------------------------------------------------------------------------
// Captions → one searchable stream
// ---------------------------------------------------------------------------

/** yt-dlp json3 → word pieces, each at its own second (event start + word offset). */
export function json3Pieces(data: { events?: { tStartMs?: number; segs?: { utf8?: string; tOffsetMs?: number }[] }[] }): Piece[] {
  const out: Piece[] = [];
  for (const ev of data.events ?? []) {
    for (const s of ev.segs ?? []) {
      const text = s.utf8 ?? '';
      if (!text) continue;
      out.push({ t: ((ev.tStartMs ?? 0) + (s.tOffsetMs ?? 0)) / 1000, text: text.replace(/\n/g, ' ') });
    }
  }
  return out;
}

/** Pieces → one string, remembering where each piece starts and at which second. */
export function buildStream(pieces: Piece[]): Stream {
  let text = '';
  const starts: number[] = [];
  const times: number[] = [];
  for (const p of pieces) {
    // A piece that doesn't start with a space (a new caption line) still needs one between words.
    const sep = text && !/\s$/.test(text) && !/^\s/.test(p.text) ? ' ' : '';
    starts.push(text.length + sep.length);
    times.push(p.t);
    text += sep + p.text;
  }
  return { text, starts, times };
}

/** The second at which the character at `index` was said. */
export function timeAt(s: Stream, index: number): number {
  let lo = 0;
  let hi = s.starts.length - 1;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s.starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return s.times[lo];
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A whole-word, case-insensitive pattern for an alias; its spaces match any run of whitespace. */
export function aliasPattern(alias: string): RegExp {
  const body = alias.trim().split(/\s+/).map(escape).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu');
}

/** Every alias hit in the stream, in order. Overlapping hits ("Locky Lockerson" and "Locky") count once. */
export function findHits(s: Stream, aliases: Alias[]): Hit[] {
  const hits: (Hit & { end: number })[] = [];
  for (const a of aliases) {
    for (const m of s.text.matchAll(aliasPattern(a.alias))) {
      hits.push({ handicapperId: a.handicapper_id, alias: a.alias, index: m.index!, end: m.index! + m[0].length, t: timeAt(s, m.index!) });
    }
  }
  hits.sort((a, b) => a.index - b.index || b.end - a.end);
  const out: Hit[] = [];
  let reach = -1;
  let who = '';
  for (const h of hits) {
    if (h.index < reach && h.handicapperId === who) continue;
    out.push({ handicapperId: h.handicapperId, alias: h.alias, index: h.index, t: h.t });
    if (h.end > reach || h.handicapperId !== who) reach = h.end;
    who = h.handicapperId;
  }
  return out;
}

/** Caption noise left out of quotes: speaker marks and [music] / [clears throat]-style tags. */
export function cleanCaption(text: string): string {
  return text.replace(/>>/g, ' ').replace(/\[[^\]]{1,30}\]/g, ' ').replace(/\s+([,.?!])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** ~240–270 characters from just before a hit, cut at word boundaries, with … where cut. */
export function quoteAround(s: Stream, index: number, max = QUOTE_CHARS): string {
  let start = Math.max(0, index - QUOTE_LEAD);
  let end = Math.min(s.text.length, start + max);
  if (end - start < max) start = Math.max(0, end - max);
  if (start > 0) {
    const sp = s.text.indexOf(' ', start);
    start = sp >= 0 && sp < index ? sp + 1 : start;
  }
  if (end < s.text.length) {
    const sp = s.text.lastIndexOf(' ', end);
    end = sp > index ? sp : end;
  }
  const body = cleanCaption(s.text.slice(start, end));
  // A cut at a sentence end needs no trailing ellipsis ("…bad teams get bet.").
  return `${start > 0 ? '…' : ''}${body}${end < s.text.length && !/[.?!]$/.test(body) ? '…' : ''}`;
}

/** An on-air intro just before a name: "joining us now", "joined by", "welcome in" … */
const INTRO = /\b(?:joining (?:us|me)|joined by|join(?:s|ed)? (?:us|me) (?:now|today)|welcome (?:in|back|to the show)|with us (?:now|today|this morning)|say hello to|our (?:next |special )?guest)\b/i;

export function isIntro(s: Stream, index: number): boolean {
  const before = s.text.slice(Math.max(0, index - 120), index);
  return INTRO.test(before);
}

/** Hits → clips: one per person per run of hits no more than `gap` seconds apart, at the first hit. */
export function toClips(s: Stream, hits: Hit[], gap = MERGE_SEC): Clip[] {
  const clips: Clip[] = [];
  const last = new Map<string, { clip: Clip; t: number }>();
  for (const h of hits) {
    const prev = last.get(h.handicapperId);
    if (prev && h.t - prev.t <= gap) {
      prev.t = h.t;
      if (!prev.clip.aliases.includes(h.alias)) prev.clip.aliases.push(h.alias);
      prev.clip.intro ||= isIntro(s, h.index);
      continue;
    }
    const clip: Clip = { handicapperId: h.handicapperId, t: Math.floor(h.t), index: h.index, aliases: [h.alias], quote: quoteAround(s, h.index), intro: isIntro(s, h.index) };
    clips.push(clip);
    last.set(h.handicapperId, { clip, t: h.t });
  }
  return clips;
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

export interface AppearanceRow {
  id?: string;
  handicapper_id: string;
  episode_id: string;
  t_seconds: number;
  kind: 'on_air' | 'mentioned';
  quote: string;
  source: 'captions' | 'manual';
}

/**
 * Clips for one episode → the rows it should have. `onAir` holds the handicappers credited with
 * a bet on this episode; an intro line anywhere in their clips counts too. The show's own
 * handicapper never "appears" on their own show.
 */
export function desiredRows(episode: { id: string; handicapper_id: string }, clips: Clip[], onAir: Set<string>): AppearanceRow[] {
  const mine = clips.filter((c) => c.handicapperId !== episode.handicapper_id);
  const guests = new Set([...onAir, ...mine.filter((c) => c.intro).map((c) => c.handicapperId)]);
  return mine.map((c) => ({
    handicapper_id: c.handicapperId, episode_id: episode.id, t_seconds: c.t,
    kind: guests.has(c.handicapperId) ? 'on_air' : 'mentioned', quote: c.quote, source: 'captions',
  }));
}

export interface AppearancePlan { upserts: AppearanceRow[]; deletes: string[]; unchanged: number }

/** What to write so the episode's caption clips are exactly `want`. Manual rows stay as they are. */
export function planAppearances(have: AppearanceRow[], want: AppearanceRow[]): AppearancePlan {
  const key = (r: AppearanceRow) => `${r.handicapper_id}|${r.episode_id}|${r.t_seconds}`;
  const byKey = new Map(have.map((r) => [key(r), r]));
  const wanted = new Set(want.map(key));
  const plan: AppearancePlan = { upserts: [], deletes: [], unchanged: 0 };
  for (const w of want) {
    const h = byKey.get(key(w));
    if (h?.source === 'manual') plan.unchanged++;
    else if (h && h.kind === w.kind && h.quote === w.quote) plan.unchanged++;
    else plan.upserts.push(w);
  }
  for (const h of have) if (h.source === 'captions' && !wanted.has(key(h)) && h.id) plan.deletes.push(h.id);
  return plan;
}

export const fmtT = (t: number) => {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
};

// ---------------------------------------------------------------------------
// Caption files on disk
// ---------------------------------------------------------------------------

const SUFFIXES = ['en-orig.json3', 'en.json3', 'whisper.json3'];

/** Video id → its caption stream source, first directory first; .md exports fill the gaps. */
export function captionSources(dirs: URL[], mdRoot: URL | null): Map<string, { kind: 'json3' | 'md'; path: string }> {
  const out = new Map<string, { kind: 'json3' | 'md'; path: string }>();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const files = new Set(readdirSync(dir));
    const ids = new Set([...files].flatMap((f) => SUFFIXES.filter((s) => f.endsWith(`.${s}`)).map((s) => f.slice(0, -(s.length + 1)))));
    for (const id of ids) {
      if (out.has(id)) continue;
      const suffix = SUFFIXES.find((s) => files.has(`${id}.${s}`))!;
      out.set(id, { kind: 'json3', path: fileURLToPath(new URL(`${id}.${suffix}`, dir)) });
    }
  }
  if (mdRoot && existsSync(mdRoot)) {
    // Folders only (a stray file such as .DS_Store is skipped, not stat'ed as a folder).
    for (const e of readdirSync(mdRoot, { withFileTypes: true })) {
      const d = e.name;
      if (d === 'captions' || !e.isDirectory()) continue;
      const sub = new URL(`${d}/`, mdRoot);
      for (const f of readdirSync(sub).filter((x) => x.endsWith('.md'))) {
        const path = fileURLToPath(new URL(encodeURIComponent(f), sub));
        try {
          const tr = parseTranscript(path);
          if (tr.videoId && !out.has(tr.videoId)) out.set(tr.videoId, { kind: 'md', path });
        } catch {
          // not a transcript export
        }
      }
    }
  }
  return out;
}

export function readStream(src: { kind: 'json3' | 'md'; path: string }): Stream {
  if (src.kind === 'json3') return buildStream(json3Pieces(JSON.parse(readFileSync(src.path, 'utf8'))));
  return buildStream(parseTranscript(src.path).lines.map((l) => ({ t: l.t, text: l.text })));
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

async function main() {
  const { rest } = await import('./supabase.ts');
  const argv = process.argv.slice(2);
  const OPTIONS = new Set(['--dry-run', '--since', '--only', '--captions']);
  for (const a of argv) if (a.startsWith('--') && !OPTIONS.has(a)) throw new Error(`unknown option ${a}`);
  const dry = argv.includes('--dry-run');
  const opt = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const only = opt('--only');
  const since = opt('--since') ? parseSince(opt('--since')!, new Date()) : null;
  const dirs = argv.flatMap((a, i) => (a === '--captions' && argv[i + 1] ? [pathToFileURL(`${argv[i + 1].replace(/\/+$/, '')}/`)] : []));
  const defaultDir = new URL('../../episodes/captions/', import.meta.url);
  const sources = captionSources(dirs.length ? dirs : [defaultDir], new URL('../../episodes/', import.meta.url));

  const aliases = await rest<(Alias & { handicappers: { slug: string; name: string } | null })[]>(
    'GET', 'handicapper_aliases?select=handicapper_id,alias,handicappers(slug,name)&match=eq.mention', undefined, '',
  );
  if (!aliases.length) {
    console.log('no mention aliases in handicapper_aliases — nothing to look for');
    return;
  }
  const nameOf = new Map(aliases.map((a) => [a.handicapper_id, a.handicappers?.name ?? a.handicapper_id]));
  const ids = [...sources.keys()].filter((id) => !only || id === only);
  if (only && !ids.length) throw new Error(`${only}: no caption file or transcript on disk`);

  const episodes = ids.length
    ? await rest<{ id: string; external_id: string; handicapper_id: string; title: string; started_at: string }[]>(
      'GET', `episodes?select=id,external_id,handicapper_id,title,started_at&external_id=in.(${ids.map(encodeURIComponent).join(',')})`, undefined, '',
    )
    : [];
  const byExternal = new Map(episodes.map((e) => [e.external_id, e]));
  const people = [...nameOf.keys()];
  const credited = await rest<{ guest_handicapper_id: string; moments: { episode_id: string | null } | null }[]>(
    'GET', `bet_ideas?select=guest_handicapper_id,moments(episode_id)&guest_handicapper_id=in.(${people.join(',')})`, undefined, '',
  );
  const onAirBy = new Map<string, Set<string>>();
  for (const c of credited) {
    const ep = c.moments?.episode_id;
    if (!ep) continue;
    onAirBy.set(ep, (onAirBy.get(ep) ?? new Set()).add(c.guest_handicapper_id));
  }
  const have = episodes.length
    ? await rest<AppearanceRow[]>('GET', `handicapper_appearances?select=id,handicapper_id,episode_id,t_seconds,kind,quote,source&episode_id=in.(${episodes.map((e) => e.id).join(',')})`, undefined, '')
    : [];

  console.log(`appearances${dry ? ' · dry run' : ''} · ${ids.length} transcript(s) · looking for ${[...new Set(aliases.map((a) => `"${a.alias}"`))].join(', ')}`);
  let scanned = 0;
  let found = 0;
  let upserts = 0;
  let deletes = 0;
  const notStored: string[] = [];
  for (const id of ids.sort()) {
    const ep = byExternal.get(id);
    if (since && ep && Date.parse(ep.started_at) < since.getTime()) continue;
    const stream = readStream(sources.get(id)!);
    const clips = toClips(stream, findHits(stream, aliases));
    scanned++;
    if (!ep) {
      if (clips.length) notStored.push(`${id} (${clips.length} clip${clips.length === 1 ? '' : 's'})`);
      continue;
    }
    const want = desiredRows(ep, clips, onAirBy.get(ep.id) ?? new Set());
    const mineHave = have.filter((r) => r.episode_id === ep.id);
    const plan = planAppearances(mineHave, want);
    found += want.length;
    for (const w of want) {
      const quote = w.quote.length > 140 ? `${w.quote.slice(0, 140)}…` : w.quote;
      console.log(`  ${id} ${fmtT(w.t_seconds).padStart(8)}  ${nameOf.get(w.handicapper_id)} · ${w.kind === 'on_air' ? 'on air' : 'mentioned'} · ${ep.title}\n      “${quote}”`);
    }
    if (!plan.upserts.length && !plan.deletes.length) continue;
    upserts += plan.upserts.length;
    deletes += plan.deletes.length;
    if (dry) continue;
    if (plan.upserts.length) {
      await rest('POST', 'handicapper_appearances?on_conflict=handicapper_id,episode_id,t_seconds',
        plan.upserts.map((r) => ({ ...r, updated_at: new Date().toISOString() })), 'resolution=merge-duplicates,return=minimal');
    }
    if (plan.deletes.length) await rest('DELETE', `handicapper_appearances?id=in.(${plan.deletes.join(',')})`);
  }
  if (notStored.length) console.log(`not loaded yet, skipped (ingest scans again after the load): ${notStored.join(', ')}`);
  console.log(`${scanned} scanned · ${found} clip(s) · ${upserts} to write, ${deletes} to remove${dry ? ' · dry run: nothing written' : ' · written'}`);
}

if (import.meta.main) await main();
