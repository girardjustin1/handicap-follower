/**
 * The TheRundown v2 client both Edge Functions and the Mac's live-games poller use (live-core.ts
 * re-exports it): one GET of a path after /api/v2/, with the data points it cost. Pure
 * TypeScript, no Node or Deno APIs; fetch is passed in. Errors carry the path, never the key.
 */
export const API = 'https://therundown.io/api/v2';

/** A TheRundown GET (path after /api/v2/), with what it cost. */
export type Get = <T>(path: string) => Promise<{ body: T; points: number }>;
export type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

/**
 * The TheRundown client: retries 429s (Retry-After, else 1, 2, 4, 8 s), reports each
 * call's data points, and fails on other errors with the path only — never the key.
 */
export function rundownClient(key: string | undefined, f: Fetch, opts: { sleep?: (ms: number) => Promise<void>; onCall?: (c: { path: string; status: number; points: number }) => void } = {}): Get {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return async <T,>(path: string) => {
    if (!key) throw new Error('THERUNDOWN_API_KEY is not set');
    let res: Response;
    for (let attempt = 0; ; attempt++) {
      res = await f(`${API}/${path}`, { headers: { 'X-TheRundown-Key': key }, signal: AbortSignal.timeout(20000) });
      if (res.status !== 429 || attempt >= 4) break;
      await res.body?.cancel();
      await sleep(Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt);
    }
    const points = Number(res.headers.get('x-datapoints') ?? 0);
    opts.onCall?.({ path, status: res.status, points });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
    }
    return { body: (await res.json()) as T, points };
  };
}
