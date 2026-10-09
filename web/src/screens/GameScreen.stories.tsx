import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { GameInfoScreen, GameScreen, LiveGameScreen } from './GameScreen';
import { SaveContext } from '../components/save';
import { realConfirmed } from '../live/sampleData';
import { gameKey, gamesOf } from '../domain/derive';
import { firstPlayOf, gameFeeds, handicappers, ideas, momentById } from '../fixtures';
import { isOnGame } from '../domain/game';
import { screenMeta } from './storyData';
import { finalCleCws, finalTbDal, liveFsuLou, pregameUgaBama } from '../live/sampleGames';

export default { title: 'Screens/Board/Game', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const tbDal = gameFeeds['tb-dal-2026-10-08'];
const balAtl = gameFeeds['bal-atl-2026-10-11'];
const on = (feed: typeof tbDal) => ideas.filter((i) => i.legs.some((l) => isOnGame(l, feed)));
const props = (feed: typeof tbDal) => ({
  feed,
  ideas: on(feed),
  handicappers,
  pickedAt: (i: (typeof ideas)[number]) => momentById(i.momentId)?.postedAt,
  onBack: fn(),
  onOpenIdea: fn(),
});

export const GamePregame: Story = { name: 'Pre-game · BAL @ ATL', render: () => <GameScreen {...props(balAtl)} /> };
export const GameLive: Story = {
  name: 'Live · TB @ DAL (replaying real plays)',
  render: () => <LiveGameScreen {...props(tbDal)} start={firstPlayOf(tbDal, 3)} />,
};
export const GameHalftime: Story = {
  name: 'Live · paused at halftime',
  render: () => <GameScreen {...props(tbDal)} atPlay={firstPlayOf(tbDal, 3) - 1} />,
};
export const GameFinal: Story = { name: 'Final · TB @ DAL', render: () => <GameScreen {...props(tbDal)} onWatchReplay={fn()} /> };

/** A real game with no saved TheRundown feed: who, when, and its bets with grades. No score, no chart. */
const realGame = [...gamesOf(realConfirmed).values()].find((g) => g.game.awayAbbr === 'PHI' && g.game.homeAbbr === 'JAX')!;
export const GameNoFeed: Story = {
  name: 'Real game without a saved feed · PHI @ JAX',
  render: () => <GameInfoScreen id={gameKey(realGame.game)} now={Date.parse('2026-10-09T16:00:00Z')} game={realGame.game} ideas={realGame.ideas} handicappers={handicappers} onBack={fn()} onOpenIdea={fn()} />,
};
export const GameNoFeedSaved: Story = {
  name: 'Real game without a saved feed · hearted',
  render: () => (
    <SaveContext.Provider value={{ isSaved: (k, id) => k === 'game' && id === gameKey(realGame.game), toggle: fn() }}>
      <GameInfoScreen id={gameKey(realGame.game)} now={Date.parse('2026-10-09T16:00:00Z')} game={realGame.game} ideas={realGame.ideas} handicappers={handicappers} onBack={fn()} onOpenIdea={fn()} />
    </SaveContext.Provider>
  ),
};

// ---- live data: rows the engine wrote to Supabase (recorded; no network in Storybook) ----

const fromDb = (g: typeof finalTbDal, extra: object = {}) => () => <GameScreen {...props(g.feed)} ideas={g.ideas} {...extra} />;
/** FSU @ LOU as it was live: score, clock, quarter and plays from `games` / `game_plays`. */
export const GameLiveDb: Story = { name: 'Live data · live · FSU @ LOU (from Supabase rows)', render: fromDb(liveFsuLou) };
/** TB @ DAL from the database: the same score, quarters and bet tracking as the saved feed. */
export const GameFinalDb: Story = { name: 'Live data · final · TB @ DAL (from Supabase rows)', render: fromDb(finalTbDal, { onWatchReplay: fn() }) };
/** UGA @ BAMA before kickoff: a scheduled row, no line history saved → no chart. */
export const GamePregameDb: Story = { name: 'Live data · pre-game · UGA @ BAMA (from Supabase rows)', render: fromDb(pregameUgaBama) };
/** Baseball: innings in the score table, no play-by-play. */
export const GameFinalMlbDb: Story = { name: 'Live data · final · CLE @ CWS, MLB (from Supabase rows)', render: fromDb(finalCleCws) };
