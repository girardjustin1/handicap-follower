/**
 * The same pick posted twice counts once: `pnpm run dedupe` runs the shared check
 * (supabase/functions/_shared/dedupe-core.ts) over every capper's last 7 days of picks.
 *
 *   pnpm run dedupe              reject the repeats among the last 7 days of picks
 *   pnpm run dedupe --dry-run    list them, write nothing
 *
 * Always with `run`: `pnpm dedupe` is pnpm's built-in lockfile command and never reaches this
 * script (the launchd jobs called it that way from 2026-10-20 to 10-22, so nothing was checked).
 *
 * Runs after ingest in both launchd scripts, before alerts. Cody Brown's cloud X check runs the
 * same check on his own posts before it alerts anyone (x-check.ts).
 */
import { labelOf, rejectRepeats } from '../../supabase/functions/_shared/dedupe-core.ts';
import { rest, selectAll } from './supabase.ts';

export * from '../../supabase/functions/_shared/dedupe-core.ts';

if (import.meta.url === `file://${process.argv[1]}`) {
  const dry = process.argv.includes('--dry-run');
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { found, singles, combos } = await rejectRepeats(rest, { since, dry });
  const names = new Map((await selectAll<{ id: string; name: string }>('handicappers?select=id,name')).map((h) => [h.id, h.name]));
  for (const { keep, repeat } of found) {
    console.log(`${dry ? 'would reject' : 'rejected'} ${names.get(repeat.capper) ?? repeat.capper}: "${labelOf(repeat)}" (${repeat.postedAt.slice(0, 16)}Z) — repeat of "${labelOf(keep)}" (${keep.postedAt.slice(0, 16)}Z)`);
  }
  console.log(`${singles} single picks and ${combos} parlays/teasers from the last 7 days · ${found.length} repeat(s)${dry ? ' (dry run)' : ' rejected'}`);
}
