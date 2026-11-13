/**
 * The TheRundown v2 client both Edge Functions and the Mac's live-games poller use (live-core.ts
 * re-exports it): one GET of a path after /api/v2/, with the data points it cost, and the
 * rate limiter every TheRundown call of a process shares. Pure TypeScript, no Node or Deno
 * APIs; fetch is passed in. Errors carry the path, never the key.
 */
export const API = 'https://therundown.io/api/v2';

/** A TheRundown GET (path after /api/v2/), with what it cost. */
export type Get = <T>(path: string) => Promise<{ body: T; points: number }>;
export type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

/** What the plan allows for one key (Pro: 5 requests a second); past it TheRundown answers HTTP 429. */
export const REQUESTS_PER_SECOND = 5;
/**
 * Added to the 200 ms between two requests. Exactly 200 ms apart, a sixth request falls inside
 * the same second as soon as a timer fires a millisecond early or the network bunches two
 * requests; 20 ms more leaves 100 ms of slack over any six.
 */
export const HEADROOM_MS = 20;

/** Waits for the caller's turn to send one request. */
export type Gate = () => Promise<void>;

/**
 * A gate that spaces requests evenly, `perSecond` a second at most (`headroomMs` further
 * apart when given): each caller waits for its turn, and turns are given in call order.
 * Callers that arrive together queue up; a caller that arrives after a quiet spell goes
 * straight through. A caller that wakes late pushes the next turn back, so two requests are
 * never closer than the gap.
 */
export function rateLimiter(perSecond: number, opts: { headroomMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}): Gate {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const gap = 1000 / perSecond + (opts.headroomMs ?? 0);
  let next = 0;
  return async () => {
    const t = now();
    const turn = Math.max(t, next);
    next = turn + gap;
    if (turn > t) {
      await sleep(turn - t);
      next = Math.max(next, now() + gap);
    }
  };
}

/**
 * The one gate every TheRundown call of this process goes through (the Mac's match.ts client
 * included), so two clients in one process cannot add up to more than the plan allows. Two
 * processes on the same key (the Mac and an Edge Function) each have their own, so the 429
 * retry below stays.
 */
export const rundownGate: Gate = rateLimiter(REQUESTS_PER_SECOND, { headroomMs: HEADROOM_MS });

/**
 * The TheRundown client: every request waits its turn at the gate (`rundownGate` unless one
 * is passed), retries 429s (Retry-After, else 1, 2, 4, 8 s), reports each call's data points
 * and how many times it was retried, and fails on other errors with the path only — never
 * the key.
 */
export function rundownClient(key: string | undefined, f: Fetch, opts: { sleep?: (ms: number) => Promise<void>; gate?: Gate; onCall?: (c: { path: string; status: number; points: number; retries: number }) => void } = {}): Get {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const gate = opts.gate ?? rundownGate;
  return async <T,>(path: string) => {
    if (!key) throw new Error('THERUNDOWN_API_KEY is not set');
    let res: Response;
    let attempt = 0;
    for (; ; attempt++) {
      await gate();
      res = await f(`${API}/${path}`, { headers: { 'X-TheRundown-Key': key }, signal: AbortSignal.timeout(20000) });
      if (res.status !== 429 || attempt >= 4) break;
      await res.body?.cancel();
      await sleep(Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt);
    }
    const points = Number(res.headers.get('x-datapoints') ?? 0);
    opts.onCall?.({ path, status: res.status, points, retries: attempt });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
    }
    return { body: (await res.json()) as T, points };
  };
}
