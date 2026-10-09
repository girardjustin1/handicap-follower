import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Auth from '../screens/AuthScreens.stories';
import * as Feed from '../screens/FeedScreen.stories';
import { flowMeta } from './flowMeta';

// Kept thin on purpose: every step is an AuthScreens story reused as-is, so when the
// login screens change, update their stories and this flow follows.

export default {
  title: 'Flows/Log in',
  ...flowMeta('A returning user signs in, confirms the emailed code, and lands back where their link pointed (the Feed by default). Real Clerk login in the hosted app.', [
    'Welcome',
    'Log in',
    'Enter the emailed code',
    'Back in the app',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Welcome: Story = { ...Auth.AuthSplash, name: '1 · Welcome' };
export const Details: Story = { ...Auth.AuthLogin, name: '2 · Log in' };
export const Code: Story = { ...Auth.AuthVerify, name: '3 · Enter the emailed code' };
export const BackInTheApp: Story = { ...Feed.FeedFollowing, name: '4 · Back in the app' };
