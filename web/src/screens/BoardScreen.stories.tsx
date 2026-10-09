import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BoardScreen } from './BoardScreen';
import { feedIdFor, handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Board/Board', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Board: Story = { name: 'All games', render: () => <BoardScreen ideas={ideas} handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} /> };
