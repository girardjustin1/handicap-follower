import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import * as Idea from '../screens/BetIdeaScreen.stories';
import * as Thread from '../screens/ThreadScreen.stories';
import { ideaById } from '../fixtures';
import { flowMeta } from './flowMeta';

export default {
  title: 'Flows/Comment on a bet',
  ...flowMeta('On a bet idea, tap the comment count to jump to “What people are saying”, open someone’s take, and reply in its thread.', [
    'Bet idea',
    'Jump to “What people are saying”',
    'Open a take’s thread',
    'Reply',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const OpenIdea: Story = { ...Idea.IdeaNotVoted, name: '1 · Bet idea' };
export const JumpToComments: Story = {
  ...Idea.IdeaNotVoted,
  name: '2 · Jump to “What people are saying”',
  // Tap the comment count under the vote, like a user would.
  play: async ({ canvasElement }) => {
    const count = ideaById('i-ravens').comments;
    const [button] = within(canvasElement).getAllByRole('button', { name: `${count} comments` });
    await userEvent.click(button);
    await new Promise((r) => setTimeout(r, 700));
  },
};
export const OpenThread: Story = { ...Thread.ThreadTake, name: '3 · Open a take’s thread' };
export const Reply: Story = { ...Thread.ThreadYourReply, name: '4 · Reply' };
