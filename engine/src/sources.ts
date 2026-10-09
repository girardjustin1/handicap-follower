/**
 * The channels we follow, read from Supabase `handicapper_sources`, plus a small
 * Supabase REST client for the ingest pipeline (service key, PostgREST).
 *
 * Only project onrsnvfdrmdabdfpbmfv is allowed: any other SUPABASE_URL is refused, so a
 * stray .env can never make the scheduled job write somewhere else.
 */

export const SUPABASE_PROJECT_REF = 'onrsnvfdrmdabdfpbmfv';

/**
 * How each followed show is published on YouTube. Keyed by handicapper slug.
 *   tab    which channel tab holds the full episodes
 *   hosts  who hosts it (their bets are "own", not "guest"); passed to extract --host
 *   notes  printed once per run so nobody wonders why a tab is ignored
 */
export const YOUTUBE_SHOWS: Record<string, { tab: 'streams' | 'videos'; hosts: string[]; notes?: string[] }> = {
  kostos: { tab: 'streams', hosts: ['Nick Kostos'] },
  allin: {
    tab: 'videos',
    hosts: ['Million Dollar Marco', 'Tony Sharp'],
    notes: ['Shorts exist on this channel and are skipped for now (clips of the weekly show).'],
  },
};

export interface Source {
  slug: string;
  name: string;
  handicapperId: string;
  kind: 'youtube' | 'x';
  label: string;
  url: string;
}

export interface YoutubeSource extends Source {
  kind: 'youtube';
  /** e.g. https://www.youtube.com/@TheKostos/streams */
  listUrl: string;
  hosts: string[];
  notes: string[];
}

/** Channel-root URL → the tab that lists full episodes. Unknown shows default to /videos. */
export function youtubeSource(s: Source): YoutubeSource {
  const show = YOUTUBE_SHOWS[s.slug];
  const root = s.url.replace(/\/+$/, '').replace(/\/(streams|videos|shorts|featured)$/, '');
  return {
    ...s,
    kind: 'youtube',
    listUrl: `${root}/${show?.tab ?? 'videos'}`,
    hosts: show?.hosts ?? [s.name],
    notes: show?.notes ?? [],
  };
}

/** "@TheKostos" from https://www.youtube.com/@TheKostos — used to match a video to its channel. */
export const channelHandle = (url: string) => url.match(/youtube\.com\/(@[\w.-]+)/i)?.[1]?.toLowerCase() ?? null;

// ---------------------------------------------------------------------------
// Supabase REST
// ---------------------------------------------------------------------------

export class RestError extends Error {}

export class Supabase {
  readonly base: string;
  readonly #key: string;
  constructor(url: string | undefined, key: string | undefined) {
    if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
    this.base = url.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
    const ref = new URL(this.base).hostname.split('.')[0];
    if (ref !== SUPABASE_PROJECT_REF) throw new Error(`refusing Supabase project "${ref}" — ingest only writes to ${SUPABASE_PROJECT_REF}`);
    this.#key = key;
  }
  async rest<T = unknown>(method: string, path: string, body?: unknown, prefer = 'return=minimal'): Promise<T> {
    const headers: Record<string, string> = { apikey: this.#key, 'Content-Type': 'application/json', Prefer: prefer };
    if (this.#key.startsWith('eyJ')) headers.Authorization = `Bearer ${this.#key}`;
    const res = await fetch(`${this.base}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    // The path and status are safe to print; the key never is.
    if (!res.ok) throw new RestError(`${method} ${path.split('?')[0]}: HTTP ${res.status} ${text.slice(0, 500)}`);
    return (text ? JSON.parse(text) : null) as T;
  }
  get<T>(path: string) {
    return this.rest<T>('GET', path, undefined, '');
  }
}

export async function readSources(sb: Supabase): Promise<Source[]> {
  const rows = await sb.get<{ kind: 'youtube' | 'x'; label: string; url: string; handicapper_id: string; handicappers: { slug: string; name: string } | null }[]>(
    'handicapper_sources?select=kind,label,url,handicapper_id,handicappers(slug,name)&order=kind',
  );
  return rows.map((r) => ({
    slug: r.handicappers?.slug ?? '?',
    name: r.handicappers?.name ?? r.label,
    handicapperId: r.handicapper_id,
    kind: r.kind,
    label: r.label,
    url: r.url,
  }));
}
