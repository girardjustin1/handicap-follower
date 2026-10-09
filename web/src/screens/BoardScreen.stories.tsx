import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BoardScreen } from './BoardScreen';
import { feedIdFor, gradedSamples, handicappers, ideaById, ideas } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Board/Board', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const tailed = [ideaById('i-teaser'), ideaById('i-ravens'), ideaById('i-ferguson'), ...gradedSamples];
const board = (view: 'games' | 'mine', mine = tailed) => () => (
  <BoardScreen ideas={ideas} tailed={mine} view={view} handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} />
);

export const Board: Story = { name: 'All games', render: board('games') };
export const BoardMyBets: Story = { name: 'My bets (tailing 3, 2 settled)', render: board('mine') };
export const BoardMyBetsEmpty: Story = { name: 'My bets (none yet)', render: board('mine', []) };
