/**
 * Sports art: team logos and player headshots, for the Storybook and the local prototype only.
 *
 * This file holds no pictures. It is the socket the screens read: a context that is `null` by
 * default, and the two lookups. With `null` (the real app, always) every screen draws what it
 * drew before: an abbreviation chip for a team, the matchup for a player prop.
 *
 * The pictures live in ./artFiles.ts, which only the Storybook preview and the prototype shell
 * import, and which a real build swaps for an empty stand-in (vite.config.ts).
 * scripts/check-real-build.mjs fails a real build that contains any of them.
 */
import { createContext, useContext } from 'react';

export interface ArtTeam {
  /** The app's sport ("NFL") and the abbreviation the app's data uses for the team ("DAL"). */
  sport: string;
  abbr: string;
  name: string;
  /** The team's primary colour, from ESPN. */
  color: string;
  url: string;
  bytes: number;
}

export interface ArtPlayer {
  sport: string;
  /** ESPN athlete id. */
  id: string;
  name: string;
  /** The team on the roster the library was built from. */
  team: string;
  position: string | null;
  url: string;
  bytes: number;
}

export interface SportsArt {
  teams: ArtTeam[];
  players: ArtPlayer[];
  /** The width the files were saved at. */
  logoPx: number;
  headshotPx: number;
}

/** `null` = no art: draw the text fallbacks. The real app never provides a value. */
export const SportsArtContext = createContext<SportsArt | null>(null);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A team's logo, by the sport and abbreviation the app's data carries. */
export function teamLogo(art: SportsArt | null, sport: string | undefined, abbr: string): ArtTeam | undefined {
  if (!art || !sport) return undefined;
  const s = sport.toUpperCase();
  return art.teams.find((t) => t.sport === s && t.abbr === abbr);
}

/**
 * The player a pick is about, when it is certain: exactly one rostered player is named in the
 * selection AND their team is playing in this game. Two players (a parlay leg, an either/or),
 * a namesake on another team, or a player who has moved: no picture, never a guess.
 */
export function playerHeadshot(art: SportsArt | null, sport: string | undefined, selection: string, teams: string[]): ArtPlayer | undefined {
  if (!art || !sport) return undefined;
  const s = sport.toUpperCase();
  const said = ` ${norm(selection)} `;
  const named = art.players.filter((p) => p.sport === s && said.includes(` ${norm(p.name)} `));
  if (new Set(named.map((p) => norm(p.name))).size !== 1) return undefined;
  const playing = named.filter((p) => teams.includes(p.team));
  return playing.length === 1 ? playing[0] : undefined;
}

export const useSportsArt = () => useContext(SportsArtContext);
