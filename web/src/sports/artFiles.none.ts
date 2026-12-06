/**
 * The real site's stand-in for ./artFiles.ts: no pictures at all. vite.config.ts swaps it in
 * whenever the build has a Clerk key, so the logos and headshots never reach roarbet.app.
 */
import type { SportsArt } from './art';

export function sportsArt(): SportsArt {
  return { teams: [], players: [], logoPx: 0, headshotPx: 0 };
}
