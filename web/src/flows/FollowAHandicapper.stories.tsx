import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Cappers from '../screens/CappersScreen.stories';
import * as Search from '../screens/SearchScreen.stories';
import * as Profile from '../screens/ProfileScreen.stories';
import { flowMeta } from './flowMeta';

export default {
  title: 'Flows/Follow a handicapper',
  ...flowMeta('Find a handicapper from the Cappers tab (or Search), open their profile, and follow them. Follows are live in the hosted app (Supabase).', [
    'Cappers tab',
    'Or search for them',
    'Profile',
    'Follow',
    'Now following',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const CappersTab: Story = { ...Cappers.CappersNone, name: '1 · Cappers tab' };
export const OrSearch: Story = { ...Search.Search, name: '2 · Or search for them' };
export const OpenProfile: Story = { ...Profile.ProfileTop, name: '3 · Profile' };
export const Follow: Story = { ...Profile.ProfileFollowed, name: '4 · Follow' };
export const NowFollowing: Story = { ...Cappers.Cappers, name: '5 · Now following' };
