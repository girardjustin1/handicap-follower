/**
 * Live scores and play-by-play for the games on the board, from TheRundown into
 * Supabase (`games`, `game_plays`), so the app's Game screen and Board update live.
 *
 * The cloud polls first: the `live-games` Edge Function, called by pg_cron every 2
 * minutes. This is the Mac's copy of the same poller — the same code, imported from
 * supabase/functions/_shared/live-core.ts (which explains the rules and the budget).
 *
 *   pnpm live-games --once --backup  what launchd runs every 2 minutes: polls only if the
 *                                    cloud has had no successful pass for 5 minutes
 *   pnpm live-games --once           one pass now (if the cloud doesn't hold the lease)
 *   pnpm live-games                  keep polling every 2 minutes until nothing is live or near kickoff
 *   pnpm live-games --dry-run        fetch and print what would be written; write nothing (still billed)
 *   pnpm live-games --event <id>     one pass for just this board event, whatever its kickoff (a backfill / test)
 *   pnpm live-games --event <id> --force   … even if it is already final here (≈ 3 points: one event read)
 *
 * State is in the database (live_game_state, live_poller), shared with the cloud. Both
 * pollers take the live_poller lease before polling, so they never poll at once.
 *
 * Local records: each call's points go to out/cache/rundown/ledger.jsonl (shared with
 * match.ts), each run's to out/live-games/runs.jsonl, and the day's per-game totals to
 * out/live-games/day-YYYY-MM-DD.json. out/cache/live-games/next-wake (epoch seconds of
 * the next time a run is needed) lets the launchd script exit without starting node
 * when no game is near.
 */
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  INTERVAL_MS, backupDecision, poll, rundownClient, type Fetch, type Get, type PassSummary, type PollerRow, type PollResult,
} from '../../supabase/functions/_shared/live-core.ts';
import { rest } from './supabase.ts';

export * from '../../supabase/functions/_shared/live-core.ts';

try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // Keys may come from the environment (tests need none).
}

const OUT = new URL('../out/live-games/', import.meta.url);
const CACHE = new URL('../out/cache/live-games/', import.meta.url);
const WAKE = new URL('next-wake', CACHE);
const LEDGER = new URL('../out/cache/rundown/ledger.jsonl', import.meta.url);

// ---- TheRundown client (never cached: live data) -----------------------------------

let datapoints = 0;
export const datapointsUsed = () => datapoints;

/** One TheRundown GET, with the key from the environment; real calls are written to the local ledger. */
export async function rundown<T>(path: string, f: Fetch = fetch, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<{ body: T; points: number }> {
  const get = rundownClient(process.env.THERUNDOWN_API_KEY, f, {
    sleep,
    // Real calls wait their turn at the process's gate (under 5 a second); a stand-in fetch does not.
    gate: f === fetch ? undefined : async () => {},
    onCall: ({ path: p, status, points, retries }) => {
      datapoints += points;
      // A local ledger of what each real call cost (path only, never the key).
      if (f === fetch) try {
        mkdirSync(new URL('./', LEDGER), { recursive: true });
        appendFileSync(LEDGER, `${JSON.stringify({ at: new Date().toISOString(), path: p, status, datapoints: points, ...(retries ? { retries } : {}) })}\n`);
      } catch {
        // The ledger is a convenience.
      }
    },
  });
  return get<T>(path);
}

// ---- the run -----------------------------------------------------------------------

function readJson<T>(url: URL, fallback: T): T {
  try {
    return JSON.parse(readFileSync(url, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

const writeWake = (iso: string | null) => {
  if (!iso) return;
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(WAKE, `${Math.floor(Date.parse(iso) / 1000)}\n`);
};

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry-run');
  const backup = args.includes('--backup');
  const force = args.includes('--force');
  const once = args.includes('--once') || dry || args.includes('--event');
  const ei = args.indexOf('--event');
  const only = ei >= 0 ? args[ei + 1] : undefined;
  if (ei >= 0 && !only) throw new Error('--event needs a TheRundown event id');
  if (force && !only) throw new Error('--force goes with --event <id>');

  for (;;) {
    if (backup) {
      const [row] = await rest<PollerRow[]>('GET', 'live_poller?id=eq.1&select=holder,lease_until,run_until,heartbeat_at,mac_heartbeat_at,cloud_waiting_at,next_wake', undefined, '');
      const d = backupDecision(row ?? null, Date.now());
      if (!d.poll) {
        // The cloud is polling: no TheRundown call here. Its next-wake lets the launchd
        // script skip starting node until a game is near again.
        writeWake(row?.next_wake ?? null);
        console.log(`${new Date().toISOString()} ${d.reason}; skipping`);
        return;
      }
      console.log(`${new Date().toISOString()} ${d.reason}`);
    }
    const anyLive = await run(dry, only, force);
    if (once || !anyLive) break;
    await new Promise((r) => setTimeout(r, INTERVAL_MS));
  }
}

async function run(dry: boolean, only: string | undefined, force: boolean) {
  const before = datapoints;
  const get: Get = (p) => rundown(p);
  const out = await poll(rest, get, { holder: 'mac', runId: randomUUID(), dry, only, force, haveKey: !!process.env.THERUNDOWN_API_KEY, log: (line) => console.log(`  ${line}`) });
  if (!out.ran) {
    console.log(`${out.reason}; skipping`);
    return false;
  }
  if ('error' in out) {
    console.log(`live-games failed: ${out.error} · TheRundown data points: ${datapoints - before}`);
    return false;
  }
  const { summary, results } = out;
  print(summary, results);
  if (!dry) record(summary, results, !only);
  return out.anyLive;
}

function print(summary: PassSummary, results: PollResult[]) {
  for (const r of results) {
    console.log(`  ${r.matchup.padEnd(12)} ${r.error ? `error: ${r.error}` : `${r.score.padEnd(18)} ${String(r.status ?? '').padEnd(20)} +${r.new_plays} plays${r.copies_dropped ? ` (${r.copies_dropped} copies dropped)` : ''}${r.event_read ? ' · event read' : ''}`} · ${r.points} pts`);
  }
  console.log(`${summary.dry_run ? 'dry run · ' : ''}${summary.board_games} games on the board · ${summary.polled} polled · ${summary.new_plays} new plays · ${summary.event_reads} event reads · TheRundown data points: ${summary.datapoints} · next run needed ${summary.next_wake}`);
}

function record(summary: PassSummary, results: PollResult[], wholeBoard: boolean) {
  mkdirSync(OUT, { recursive: true });
  // A single-event backfill doesn't see the whole board: leave the schedule to the full runs.
  if (wholeBoard) writeWake(summary.next_wake);
  appendFileSync(new URL('runs.jsonl', OUT), `${JSON.stringify(summary)}\n`);
  // The day's totals per game (US Eastern game day).
  const day = new Date(summary.at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const dayFile = new URL(`day-${day}.json`, OUT);
  const totals = readJson<{ day: string; datapoints: number; runs: number; games: Record<string, { matchup: string; datapoints: number; plays: number; event_reads: number; status: string | null }> }>(dayFile, { day, datapoints: 0, runs: 0, games: {} });
  totals.datapoints += summary.datapoints;
  totals.runs += 1;
  for (const r of results) {
    const t = (totals.games[r.event_id] ??= { matchup: r.matchup, datapoints: 0, plays: 0, event_reads: 0, status: null });
    t.datapoints += r.points;
    t.plays += r.new_plays;
    t.event_reads += r.event_read ? 1 : 0;
    t.status = r.status;
  }
  writeFileSync(dayFile, JSON.stringify(totals, null, 2));
}

if (import.meta.main) await main();
