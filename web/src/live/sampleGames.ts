/**
 * Live games for Storybook, with no network: `games` / `game_plays` rows recorded from
 * Supabase (__fixtures__/games.sample.json) as `pnpm live-games` wrote them from
 * TheRundown on Oct 9, 2026, turned into Game screen feeds by the app's own mapper.
 */
import sample from './__fixtures__/games.sample.json';
import { feedFromRows, type GamePlayRow, type GameRow } from './games';
import { gamesOf } from '../domain/derive';
import { realConfirmed } from './sampleData';

export const sampleGameRows = sample.games as GameRow[];
const plays = sample.plays as Record<string, GamePlayRow[]>;
const byAway = (abbr: string) => sampleGameRows.find((g) => g.away_abbr === abbr)!;
const real = (away: string, home: string) => [...gamesOf(realConfirmed).values()].find((g) => g.game.awayAbbr === away && g.game.homeAbbr === home);

/** A recorded game: its row, its feed and the real confirmed bets on it (from the bets snapshot). */
function recorded(away: string, home: string) {
  const row = byAway(away);
  const on = real(away, home);
  return { row, feed: feedFromRows(row, plays[row.rundown_event_id] ?? [], on?.game), ideas: on?.ideas ?? [] };
}

/** NCAAF, recorded live in the first quarter (no followed bets in the snapshot). */
export const liveFsuLou = recorded('FSU', 'LOU');
/** NFL final, every play, and the real bets on it. */
export const finalTbDal = recorded('TB', 'DAL');
/** NCAAF the day before kickoff (scheduled), with its real bet. */
export const pregameUgaBama = recorded('UGA', 'BAMA');
/** MLB final: score and innings only (no play-by-play outside football). */
export const finalCleCws = recorded('CLE', 'CWS');
