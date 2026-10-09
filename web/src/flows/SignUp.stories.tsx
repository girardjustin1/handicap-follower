import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Auth from '../screens/AuthScreens.stories';
import * as Feed from '../screens/FeedScreen.stories';
import { flowMeta } from './flowMeta';

// Kept thin on purpose: every step is an AuthScreens story reused as-is, so when the
// login screens change, update their stories and this flow follows.

export default {
  title: 'Flows/Sign up',
  ...flowMeta('A new user creates an account, confirms the emailed code, picks handicappers to follow, and lands on a Feed built from those follows.', [
    'Welcome',
    'Create account',
    'Enter the emailed code',
    'Pick who to follow',
    'Your feed',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Welcome: Story = { ...Auth.AuthSplash, name: '1 · Welcome' };
export const CreateAccount: Story = { ...Auth.AuthSignup, name: '2 · Create account' };
export const Code: Story = { ...Auth.AuthVerifySignup, name: '3 · Enter the emailed code' };
export const PickWhoToFollow: Story = { ...Auth.AuthOnboard, name: '4 · Pick who to follow' };
export const YourFeed: Story = { ...Feed.FeedFollowing, name: '5 · Your feed' };
