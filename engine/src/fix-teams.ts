/**
 * Fix team names / abbreviations already stored in bet_legs (new loads write them right):
 *
 *   - TheRundown's odd abbreviations → the ones the app shows (`DISPLAY_ABBR` in match.ts:
 *     Raiders LAS → LV, Notre Dame NDAME → ND, Ohio State OHST → OSU, …);
 *   - a placeholder team the extractor wrote when only one side was named ("Unknown",
 *     abbreviated "UNK") → null.
 *
 *   pnpm fix-teams --dry-run    list what would change
 *   pnpm fix-teams              change it (only the rows listed; re-running finds nothing)
 */
import { displayAbbr, isPlaceholderTeam } from './match.ts';
import { rest, selectAll } from './supabase.ts';

export interface TeamLeg { id: string; sport: string; away: string | null; home: string | null; away_abbr: string | null; home_abbr: string | null }

/** The fields of one leg that should change, or null. */
export function teamFix(l: TeamLeg): Partial<TeamLeg> | null {
  const patch: Partial<TeamLeg> = {};
  for (const side of ['away', 'home'] as const) {
    const name = l[side];
    const abbr = l[`${side}_abbr`];
    if (name !== null && isPlaceholderTeam(name)) {
      patch[side] = null;
      patch[`${side}_abbr`] = null;
    } else if (abbr && displayAbbr(l.sport, abbr) !== abbr) {
      patch[`${side}_abbr`] = displayAbbr(l.sport, abbr);
    }
  }
  return Object.keys(patch).length ? patch : null;
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  const legs = await selectAll<TeamLeg>('bet_legs?select=id,sport,away,home,away_abbr,home_abbr&order=id');
  const fixes = legs.map((l) => ({ l, patch: teamFix(l) })).filter((x): x is { l: TeamLeg; patch: Partial<TeamLeg> } => !!x.patch);
  const tally = new Map<string, number>();
  for (const { l, patch } of fixes) {
    for (const [k, v] of Object.entries(patch)) {
      const was = l[k as keyof TeamLeg];
      const key = `${l.sport} ${k}: ${was ?? 'null'} → ${v ?? 'null'}`;
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
  }
  console.log(`${legs.length} legs checked · ${fixes.length} to fix`);
  for (const [k, n] of [...tally].sort()) console.log(`  ${n} × ${k}`);
  if (dry || !fixes.length) {
    if (dry) console.log('dry run: nothing written');
    return;
  }
  for (const { l, patch } of fixes) await rest('PATCH', `bet_legs?id=eq.${l.id}`, patch);
  console.log(`fixed ${fixes.length} legs`);
}

if (import.meta.main) await main();
