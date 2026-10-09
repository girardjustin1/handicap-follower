import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { GameScreen, LiveGameScreen } from './GameScreen';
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
