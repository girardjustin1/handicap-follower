import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Splash from '../screens/SplashScreen.stories';
import * as EnterInfo from '../screens/EnterInfoScreen.stories';
import * as Code from '../screens/CodeScreen.stories';
import * as Pin from '../screens/PinScreens.stories';
import * as Feed from '../screens/FeedScreen.stories';
import { flowMeta } from './flowMeta';

// Kept thin on purpose: every step is a login screen story reused as-is, so when the
// screens change, update their stories and this flow follows.

export default {
  title: 'Flows/Log in',
  ...flowMeta('A returning user types their email or phone, enters the code we send, and is back where their link pointed. Later visits within 30 days only ask for their PIN.', [
    'Welcome',
    'Email or phone',
    'Enter the code',
    'Back in the app',
    'Next visit: unlock with your PIN',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Welcome: Story = { ...Splash.Splash, name: '1 · Welcome' };
export const Details: Story = { ...EnterInfo.PhoneTyped, name: '2 · Email or phone' };
export const EnterCode: Story = { ...Code.Typed, name: '3 · Enter the code' };
export const BackInTheApp: Story = { ...Feed.FeedFollowing, name: '4 · Back in the app' };
export const Unlock: Story = { ...Pin.UnlockEmpty, name: '5 · Next visit: unlock with your PIN' };
