/**
 * REAL games from TheRundown, saved by `pnpm --dir engine game <event id> <slug>`:
 * final score, quarter scores, every play, and DraftKings' pre-game spread history.
 */
import type { Game } from '../../domain/types';
import type { GameFeed } from '../../domain/game';
import tbDal from './tb-dal-2026-10-08.json';
import balAtl from './bal-atl-2026-10-11.json';

export const gameFeeds: Record<string, GameFeed> = {
  'tb-dal-2026-10-08': tbDal as GameFeed,
  'bal-atl-2026-10-11': balAtl as GameFeed,
};

/** The saved feed id for a game, if we have one. */
export const feedIdFor = (g: Game) =>
  Object.keys(gameFeeds).find((id) => {
    const f = gameFeeds[id];
    return f.away.abbr === g.awayAbbr && f.home.abbr === g.homeAbbr && Date.parse(f.starts_at) === Date.parse(g.startsAt);
  });

/** Index of the first play of a quarter — where a live replay starts. */
export const firstPlayOf = (feed: GameFeed, q: number) => Math.max(0, feed.plays.findIndex((p) => p.q === q));
