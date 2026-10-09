import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { GameInfoScreen, GameScreen, LiveGameScreen } from './GameScreen';
import { SaveContext } from '../components/save';
import { realConfirmed } from '../live/sampleData';
import { gameKey, gamesOf } from '../domain/derive';
import { firstPlayOf, gameFeeds, handicappers, ideas, momentById } from '../fixtures';
import { isOnGame } from '../domain/game';
import { screenMeta } from './storyData';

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
