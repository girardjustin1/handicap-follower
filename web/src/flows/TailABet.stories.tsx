import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import * as Feed from '../screens/FeedScreen.stories';
import * as Idea from '../screens/BetIdeaScreen.stories';
import * as Board from '../screens/BoardScreen.stories';
import { flowMeta } from './flowMeta';

export default {
  title: 'Flows/Tail a bet',
  ...flowMeta('From the Feed, open a bet a handicapper named on air, tail it, say why, and hand the bet to a sportsbook with it waiting in the slip. Everything you tail lands in My bets on the Board.', [
    'Feed',
    'Bet idea',
    'Tail it',
    'Post your take',
    'Hand off to a book',
    'See it in My bets',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Start: Story = { ...Feed.FeedFollowing, name: '1 · Feed' };
export const OpenIdea: Story = { ...Idea.IdeaNotVoted, name: '2 · Bet idea' };
export const Tail: Story = { ...Idea.IdeaTailed, name: '3 · Tail it' };
export const PostTake: Story = {
  ...Idea.IdeaYourTake,
  name: '4 · Post your take',
  // Scroll to your take, now at the top of "What people are saying".
  play: async ({ canvasElement }) => {
    within(canvasElement).getByText(/grabbing it before it moves/).scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 300));
  },
};
export const Handoff: Story = { ...Idea.IdeaHandoff, name: '5 · Hand off to a book' };
export const InMyBets: Story = { ...Board.BoardMyBets, name: '6 · See it in My bets' };
