/**
 * TheRundown's abbreviations, as the app should show them. Most are fine as they come;
 * a few are odd (the Raiders are "LAS", Notre Dame "NDAME"). Keyed by sport, so a fix
 * for one league never renames a team in another. Applied by `match` (new files) and
 * `load` (older matched.json files), by `pnpm fix-teams` for rows already stored, and by
 * the live-games poller (engine and Edge Function) for teams the board has no abbreviation for.
 *
 * Pure (no Node or Deno APIs): the engine (engine/src/match.ts re-exports it) and the
 * `live-games` Edge Function import this one file.
 */
export const DISPLAY_ABBR: Record<string, Record<string, string>> = {
  NFL: { LAS: 'LV' },
  NCAAF: { NDAME: 'ND', OHST: 'OSU', NC: 'UNC', MIAMI: 'MIA' },
};
export const displayAbbr = (sport: string, abbr: string) => DISPLAY_ABBR[sport]?.[abbr] ?? abbr;
