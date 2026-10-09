import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Account from '../screens/AccountScreen.stories';
import * as Personal from '../screens/PersonalInfoScreen.stories';
import * as Security from '../screens/SecurityScreen.stories';
import * as Favorites from '../screens/FavoritesScreen.stories';
import * as Privacy from '../screens/PrivacyScreen.stories';
import { flowMeta } from './flowMeta';

// Every step is an Account screen story reused as-is: change those stories and this flow follows.

export default {
  title: 'Flows/Manage your account',
  ...flowMeta('From the ☰ menu on any tab: open Account, add a phone and confirm it with a code, change the app PIN, pin favorite handicappers, and set privacy. Real Clerk + Supabase in the hosted app.', [
    'Account',
    'Personal information',
    'Add a phone',
    'Enter the code',
    'Security',
    'Confirm your PIN',
    'Create a new PIN',
    'Confirm your new PIN',
    'Create a Favorites list',
    'Pick favorites',
    'Privacy',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Open: Story = { ...Account.Initials, name: '1 · Account' };
export const PersonalInfo: Story = { ...Personal.BothContacts, name: '2 · Personal information' };
export const AddPhone: Story = { ...Personal.AddPhone, name: '3 · Add a phone' };
export const Code: Story = { ...Personal.PhoneCode, name: '4 · Enter the code' };
export const SecurityPage: Story = { ...Security.LockOn, name: '5 · Security' };
export const CurrentPin: Story = { ...Security.PinCurrent, name: '6 · Confirm your PIN' };
export const NewPin: Story = { ...Security.PinNew, name: '7 · Create a new PIN' };
export const ConfirmPin: Story = { ...Security.PinConfirm, name: '8 · Confirm your new PIN' };
export const FavoritesEmpty: Story = { ...Favorites.Empty, name: '9 · Create a Favorites list' };
export const FavoritesPick: Story = { ...Favorites.Picking, name: '10 · Pick favorites' };
export const PrivacyPage: Story = { ...Privacy.Defaults, name: '11 · Privacy' };
