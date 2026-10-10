/**
 * Alerts: writes Inbox notifications with the secret key (service role). Idempotent —
 * every row carries a dedupe key that is unique per user + kind, and grouped rows list
 * every target they speak for in `covers`, so running it twice sends nothing new.
 *
 *   pnpm notify                          # since the last full run (24h on the first one)
 *   pnpm notify --dry-run                # what it would send, writes nothing
 *   pnpm notify --since 24h              # or 90m, 3d, or an ISO time
 *   pnpm notify --only-user user_abc     # send to one Clerk user only (tests)
 *   pnpm notify --no-daily               # skip The Daily ROAR
 *   pnpm notify --line-moves <file|dir>  # read line moves from here (default engine/out/)
 *
 * What it sends (copy follows brand-final/BRAND.md — short, specific, "the call"):
 *   new_call    an idea confirmed since the window start → every follower of its handicapper
 *               (and of a seeded guest). "Kostos called Ravens +3.5." / "See the reasoning
 *               and current line." Several from one caller at once → "Kostos called 3 bets."
 *               Only ungraded calls with a game still to start (nothing to tail after kickoff).
 *   result      an idea you tailed got graded → "Final whistle: Ravens +3.5 won." Several at
 *               once → "Final whistle. Here's how your calls finished." with the counts.
 *   line_moved  from engine/out/line-moves-*.json (written by refresh-lines; optional) →
 *               users who tailed that idea.
 *   daily       "The Daily ROAR": yesterday's (US Eastern) calls and results from the
 *               handicappers you follow — counts only. Once per user per day; skipped when
 *               there is nothing to count.
 *
 * Leans are never announced as calls. Prints counts and titles only — never keys.
 *
 * The words, the planning and the reads/writes live in supabase/functions/_shared/notify-core.ts
 * (shared with the x-checks Edge Function) and are re-exported here; this file is the CLI.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IDEA_COLS, coveredFrom, etDate, etDayRange, existingCovers, ideasByIds, insertDrafts, moveKey, parseSince, planDaily, planLineMoves, planNewCalls,
  planResults, prevDate, tailsOn, type Draft, type Follow, type Handicapper, type Idea, type LineMove, type Result,
} from '../../supabase/functions/_shared/notify-core.ts';
import { rest, selectAll } from './supabase.ts';

export * from '../../supabase/functions/_shared/notify-core.ts';

export interface Args {
  dryRun: boolean;
  since: string | null;
  onlyUser: string | null;
  daily: boolean;
  lineMoves: string | null;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { dryRun: false, since: null, onlyUser: null, daily: true, lineMoves: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${k} needs a value`);
      return v;
    };
    if (k === '--dry-run') a.dryRun = true;
    else if (k === '--since') a.since = val();
    else if (k === '--only-user') a.onlyUser = val();
    else if (k === '--no-daily') a.daily = false;
    else if (k === '--line-moves') a.lineMoves = val();
    else throw new Error(`Unknown option ${k}. Use --dry-run, --since 24h, --only-user <clerk id>, --no-daily, --line-moves <file|dir>`);
  }
  if (a.onlyUser && !/^user_[A-Za-z0-9]+$/.test(a.onlyUser)) throw new Error('--only-user takes a Clerk user id (user_…)');
  return a;
}

/** Every line-moves-*.json in a directory (or one file), keeping files written at or after `since`. */
export function readLineMoves(path: string, since: Date): { files: number; moves: LineMove[] } {
  if (!existsSync(path)) return { files: 0, moves: [] };
  const files = statSync(path).isDirectory()
    ? readdirSync(path).filter((f) => /^line-moves-.*\.json$/.test(f)).map((f) => join(path, f))
    : [path];
  const moves: LineMove[] = [];
  let used = 0;
  for (const f of files) {
    const doc = JSON.parse(readFileSync(f, 'utf8')) as { generated_at?: string; moves?: LineMove[] };
    const at = doc.generated_at ? new Date(doc.generated_at) : statSync(f).mtime;
    if (at < since || !Array.isArray(doc.moves)) continue;
    used++;
    for (const m of doc.moves) {
      if (m && typeof m.idea_id === 'string' && typeof m.book === 'string' && m.to) moves.push(m);
    }
  }
  return { files: used, moves };
}

// ---------------------------------------------------------------------------

async function startFrom(args: Args, scope: string, now: number): Promise<Date> {
  if (args.since) return parseSince(args.since, now);
  const [last] = await rest<{ started_at: string }[]>(
    'GET', `notify_runs?select=started_at&scope=eq.${encodeURIComponent(scope)}&dry_run=is.false&error=is.null&finished_at=not.is.null&order=started_at.desc&limit=1`, undefined, '',
  );
  // Ten minutes of overlap: an idea confirmed mid-run is still seen; the dedupe key absorbs repeats.
  return last ? new Date(new Date(last.started_at).getTime() - 10 * 60_000) : parseSince('24h', now);
}

export async function run(args: Args, now = Date.now()) {
  const scope = args.onlyUser ? `user:${args.onlyUser}` : 'all';
  const since = await startFrom(args, scope, now);
  const sinceIso = since.toISOString();
  console.log(`notify ${args.dryRun ? '(dry run) ' : ''}· scope ${args.onlyUser ? 'one user' : 'everyone'} · since ${sinceIso}`);

  let runId: number | null = null;
  if (!args.dryRun) {
    const [r] = await rest<{ id: number }[]>('POST', 'notify_runs?select=id', [{ scope, since: sinceIso, started_at: new Date(now).toISOString() }], 'return=representation');
    runId = r.id;
  }

  try {
    const cappers = new Map((await selectAll<Handicapper>('handicappers?select=id,name')).map((h) => [h.id, h]));
    const who = args.onlyUser ? `&user_id=eq.${encodeURIComponent(args.onlyUser)}` : '';
    const follows = await selectAll<Follow>(`follows?select=user_id,target_id&target_kind=eq.handicapper${who}`);

    // new_call
    const confirmed = await selectAll<Idea>(
      `bet_ideas?select=${IDEA_COLS}&review_status=eq.confirmed&confirmed_at=gte.${encodeURIComponent(sinceIso)}&order=confirmed_at`,
    );
    const callUsers = [...new Set(follows.map((f) => f.user_id))];
    const callCovered = coveredFrom(await existingCovers(rest, 'new_call', callUsers, confirmed.map((i) => i.id)));
    const newCalls = planNewCalls(confirmed, follows, cappers, callCovered, now);

    // result
    const graded = await selectAll<Idea>(
      `bet_ideas?select=${IDEA_COLS}&review_status=eq.confirmed&result=neq.pending&graded_at=gte.${encodeURIComponent(sinceIso)}`,
    );
    const gradedTails = await tailsOn(rest, graded.map((i) => i.id), args.onlyUser);
    const resCovered = coveredFrom(await existingCovers(rest, 'result', gradedTails.map((t) => t.author_id), graded.map((i) => i.id)));
    const results = planResults(graded, gradedTails, cappers, resCovered);

    // line_moved (optional input)
    const lmPath = args.lineMoves ?? fileURLToPath(new URL('../out/', import.meta.url));
    const lm = readLineMoves(lmPath, since);
    let lineMoves: Draft[] = [];
    if (lm.moves.length) {
      const ideas = new Map((await ideasByIds(rest, lm.moves.map((m) => m.idea_id))).map((i) => [i.id, i]));
      const moveTails = await tailsOn(rest, [...ideas.keys()], args.onlyUser);
      const keys = lm.moves.map(moveKey);
      const lmCovered = coveredFrom(await existingCovers(rest, 'line_moved', moveTails.map((t) => t.author_id), keys));
      lineMoves = planLineMoves(lm.moves, ideas, moveTails, lmCovered);
    }

    // daily — yesterday, US Eastern
    let daily: Draft[] = [];
    if (args.daily && follows.length) {
      const yesterday = prevDate(etDate(now));
      const { start, end } = etDayRange(yesterday);
      const [s, e] = [encodeURIComponent(start.toISOString()), encodeURIComponent(end.toISOString())];
      const called = await selectAll<{ id: string; handicapper_id: string; guest_handicapper_id: string | null; attribution: string }>(
        `bet_ideas?select=id,handicapper_id,guest_handicapper_id,attribution,moments!inner(posted_at)&review_status=eq.confirmed&attribution=neq.lean&moments.posted_at=gte.${s}&moments.posted_at=lt.${e}`,
      );
      const finished = await selectAll<{ id: string; handicapper_id: string; guest_handicapper_id: string | null; result: Result }>(
        `bet_ideas?select=id,handicapper_id,guest_handicapper_id,result&review_status=eq.confirmed&attribution=neq.lean&result=neq.pending&graded_at=gte.${s}&graded_at=lt.${e}`,
      );
      const hs = (i: { handicapper_id: string; guest_handicapper_id: string | null }) => [i.handicapper_id, ...(i.guest_handicapper_id ? [i.guest_handicapper_id] : [])];
      const dailyCovered = coveredFrom(await existingCovers(rest, 'daily', callUsers, [yesterday]));
      daily = planDaily(
        { date: yesterday, calls: called.map((i) => ({ idea_id: i.id, handicapper_ids: hs(i) })), results: finished.map((i) => ({ idea_id: i.id, handicapper_ids: hs(i), result: i.result })) },
        follows, dailyCovered,
      );
    }

    const all = [...newCalls, ...results, ...lineMoves, ...daily];
    const planned = { new_call: newCalls.length, result: results.length, line_moved: lineMoves.length, daily: daily.length };
    console.log(
      `found ${confirmed.length} newly confirmed · ${graded.length} newly graded · ${lm.moves.length} line moves in ${lm.files} file(s) · ${follows.length} follows`,
    );
    for (const d of all.slice(0, 20)) console.log(`  ${d.kind.padEnd(10)} ${d.title} — ${d.body}`);
    if (all.length > 20) console.log(`  … and ${all.length - 20} more`);

    if (args.dryRun) {
      console.log(`would send ${all.length}: ${JSON.stringify(planned)}`);
      return { planned, inserted: 0 };
    }
    const inserted = await insertDrafts(rest, all);
    await rest('PATCH', `notify_runs?id=eq.${runId}`, { finished_at: new Date().toISOString(), counts: { ...planned, inserted } });
    console.log(`sent ${inserted} (planned ${all.length}: ${JSON.stringify(planned)})`);
    return { planned, inserted };
  } catch (e) {
    if (runId != null) await rest('PATCH', `notify_runs?id=eq.${runId}`, { finished_at: new Date().toISOString(), error: String((e as Error).message).slice(0, 500) }).catch(() => undefined);
    throw e;
  }
}

if (import.meta.main) {
  try {
    await run(parseArgs(process.argv.slice(2)));
  } catch (e) {
    console.error(`notify failed: ${(e as Error).message}`);
    process.exit(1);
  }
}
