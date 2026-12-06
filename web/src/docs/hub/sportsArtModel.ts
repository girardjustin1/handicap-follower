/**
 * The sports art set and everything the Sports art page counts, worked out from the files
 * themselves (through sports/artFiles.ts). Kept apart from the components.
 */
import type { SportsArt } from '../../sports/art';
import { sportsArt } from '../../sports/artFiles';

export const ART: SportsArt = sportsArt();
export const SPORT_ORDER = ['NFL', 'NCAAF', 'NBA', 'NHL'];
export const SPORT_NAME: Record<string, string> = { NFL: 'NFL', NCAAF: 'College football', NBA: 'NBA', NHL: 'NHL' };
export const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
export const sportsOf = (list: { sport: string }[]) => SPORT_ORDER.filter((s) => list.some((x) => x.sport === s));

/** Everything the page counts, from the files themselves. */
export const ART_TOTALS = {
  logos: ART.teams.length,
  headshots: ART.players.length,
  bytes: [...ART.teams, ...ART.players].reduce((a, x) => a + x.bytes, 0),
  logoSports: sportsOf(ART.teams),
  biggest: Math.max(...[...ART.teams, ...ART.players].map((x) => x.bytes)),
  logoPx: ART.logoPx,
  headshotPx: ART.headshotPx,
};
