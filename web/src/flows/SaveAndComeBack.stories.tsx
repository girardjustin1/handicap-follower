import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Feed from '../screens/FeedScreen.stories';
import * as Idea from '../screens/BetIdeaScreen.stories';
import * as Account from '../screens/AccountScreen.stories';
import * as Saved from '../screens/SavedScreen.stories';
import { flowMeta } from './flowMeta';

export default {
  title: 'Flows/Save and come back',
  ...flowMeta('Heart a bet (or a moment, a game, a handicapper) and it lands in Saved, on the Account tab. Open it from there to get straight back to it. Hearted handicappers are your Favorites (Supabase); bets, moments and games are saved on this device until real bets are live.', [
    'Spot a bet in the Feed',
    'Heart it',
    'Account tab',
    'Saved',
    'Back on the bet',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Spot: Story = { ...Feed.FeedBetIdeas, name: '1 · Spot a bet in the Feed' };
export const Heart: Story = { ...Idea.IdeaSaved, name: '2 · Heart it' };
export const AccountTab: Story = { ...Account.Initials, name: '3 · Account tab' };
export const OpenSaved: Story = { ...Saved.All, name: '4 · Saved' };
export const BackOnIt: Story = { ...Idea.IdeaSaved, name: '5 · Back on the bet' };
