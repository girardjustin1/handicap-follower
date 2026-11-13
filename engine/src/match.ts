/**
 * Match extracted bets to TheRundown games and markets, and price them at the books.
 *
 *   pnpm match out/<video id>.bets.json
 *
 * Writes out/<video id>.matched.json. Finished games use closing prices; upcoming
 * games use current main-line prices. Prints TheRundown data points used.
 *
 * The matching itself (team matching, picking the participant, picking a book's line,
 * `matchBets`) lives in supabase/functions/_shared/match-core.ts, shared with the
 * `x-checks` Edge Function, and is re-exported here for the tests and for `rematch.ts` /
 * `grade.ts`. This file adds the Mac's TheRundown client: once per process, final
 * responses kept on disk, a local ledger, the RUNDOWN_MAX_DATAPOINTS cap, and the shared
 * rate limiter (rundown-client.ts).
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describeMatched, matchBets, type Bet, type RundownEvent } from '../../supabase/functions/_shared/match-core.ts';
import { rundownGate } from '../../supabase/functions/_shared/rundown-client.ts';

export * from '../../supabase/functions/_shared/match-core.ts';

try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // No .env (e.g. unit tests): the pure functions don't need keys.
}

const API = 'https://therundown.io/api/v2';
let datapoints = 0;
/** TheRundown data points billed so far in this process (from `x-datapoints`). */
export const datapointsUsed = () => datapoints;

// Responses for things that can no longer change (closing lines, finished games)
// are kept on disk so a re-run is not billed again. engine/out/ is git-ignored.
const DISK = new URL('../out/cache/rundown/', import.meta.url);

const cache = new Map<string, Promise<any>>();
/**
 * GET a TheRundown v2 path, once per process. `persist` also keeps the response
 * on disk (only for responses that are final); a function decides from the body.
 */
export function get<T = { events?: RundownEvent[] }>(path: string, opts: { persist?: boolean | ((body: any) => boolean) } = {}): Promise<T> {
  if (!cache.has(path)) {
    cache.set(path, (async () => {
      const file = new URL(`${createHash('sha1').update(path).digest('hex')}.json`, DISK);
      if (opts.persist && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
      const key = process.env.THERUNDOWN_API_KEY;
      if (!key) throw new Error('THERUNDOWN_API_KEY is not set');
      // A hard cap for this process (RUNDOWN_MAX_DATAPOINTS): no new call once it is spent.
      const cap = Number(process.env.RUNDOWN_MAX_DATAPOINTS ?? 0);
      if (cap > 0 && datapoints >= cap) throw new Error(`TheRundown data-point cap reached (${datapoints} of ${cap})`);
      // Every request waits its turn at the process's gate (under 5 a second). TheRundown still
      // rate-limits bursts across processes (HTTP 429): back off and retry a few times.
      let res: Response;
      let attempt = 0;
      for (; ; attempt++) {
        await rundownGate();
        res = await fetch(`${API}/${path}`, { headers: { 'X-TheRundown-Key': key } });
        if (res.status !== 429 || attempt >= 5) break;
        const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
        await new Promise((r) => setTimeout(r, wait));
      }
      const used = Number(res.headers.get('x-datapoints') ?? 0);
      datapoints += used;
      // A local ledger of what each call cost (path without the key, never the key), and how
      // many times TheRundown refused it first (429).
      mkdirSync(DISK, { recursive: true });
      appendFileSync(new URL('ledger.jsonl', DISK), `${JSON.stringify({ at: new Date().toISOString(), path, status: res.status, datapoints: used, ...(attempt ? { retries: attempt } : {}) })}\n`);
      if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
      const body = await res.json();
      if (typeof opts.persist === 'function' ? opts.persist(body) : opts.persist) {
        writeFileSync(file, JSON.stringify(body));
      }
      return body;
    })());
  }
  return cache.get(path)!;
}


async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('usage: pnpm match out/<video id>.bets.json');
  const input = JSON.parse(readFileSync(file, 'utf8')) as { bets: Bet[] };
  const out = await matchBets(input.bets, get, Date.now());

  const dest = file.replace(/\.bets\.json$/, '.matched.json');
  writeFileSync(dest, JSON.stringify({ datapoints, bets: out }, null, 2));
  for (const line of describeMatched(out)) console.log(line);
  console.log(`TheRundown data points: ${datapoints} · wrote ${dest}`);
}

if (import.meta.main) await main();
