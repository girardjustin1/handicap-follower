import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BoardScreen } from './BoardScreen';
import { feedIdFor, gradedSamples, handicappers, ideaById, ideas } from '../fixtures';
import { screenMeta } from './storyData';
import { realConfirmed } from '../live/sampleData';

export default { title: 'Screens/Board/Board', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const tailed = [ideaById('i-teaser'), ideaById('i-ravens'), ideaById('i-ferguson'), ...gradedSamples];
const board = (view: 'games' | 'mine', mine = tailed) => () => (
  <BoardScreen ideas={ideas} tailed={mine} view={view} handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} />
);

export const Board: Story = { name: 'All games', render: board('games') };
export const BoardMyBets: Story = { name: 'My bets (tailing 3, 2 settled)', render: board('mine') };
export const BoardMyBetsEmpty: Story = { name: 'My bets (none yet)', render: board('mine', []) };

/** Real games from the recorded snapshot: full names shortened to fit, upcoming first, then earlier games with grades. */
export const BoardReal: Story = {
  name: 'All games · real data',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T16:00:00Z')} />
  ),
};
export const BoardRefreshing: Story = {
  name: 'All games · pull to refresh (refreshing)',
  render: () => <BoardScreen ideas={ideas} tailed={tailed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} onRefresh={fn()} refreshing />,
};
