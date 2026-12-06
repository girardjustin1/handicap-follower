/**
 * The pictures: the small set of team logos and player headshots the sample screens use
 * (src/assets/sports/, picked by scripts/build-sports-art.mjs from the local library).
 *
 * STORYBOOK AND PROTOTYPE ONLY. The logos are the leagues' and schools' trademarks and the
 * headshots are ESPN's photos; the live app must not ship them. Two places import this file:
 * .storybook/preview.tsx, and App.tsx for the prototype. On a real build (one with a Clerk key)
 * vite.config.ts swaps this module for ./artFiles.none.ts, so none of the pictures are even
 * read. scripts/check-real-build.mjs proves it on every real build.
 */
import manifest from '../assets/sports/manifest.json';
import type { SportsArt } from './art';

/** Everything in the set. */
export function sportsArt(): SportsArt {
  const urls = import.meta.glob<string>('../assets/sports/**/*.webp', { eager: true, query: '?url', import: 'default' });
  const url = (file: string) => urls[`../assets/sports/${file}`];
  return {
    logoPx: manifest.logoPx,
    headshotPx: manifest.headshotPx,
    teams: manifest.teams.filter((t) => url(t.file)).map(({ file, ...t }) => ({ ...t, url: url(file) })),
    players: manifest.players.filter((p) => url(p.file)).map(({ file, ...p }) => ({ ...p, url: url(file) })),
  };
}
