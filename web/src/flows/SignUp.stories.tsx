import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Splash from '../screens/SplashScreen.stories';
import * as EnterInfo from '../screens/EnterInfoScreen.stories';
import * as Name from '../screens/NameScreen.stories';
import * as Birthday from '../screens/BirthdayScreen.stories';
import * as Handle from '../screens/HandleScreen.stories';
import * as Code from '../screens/CodeScreen.stories';
import * as Pin from '../screens/PinScreens.stories';
import * as Onboard from '../screens/OnboardScreens.stories';
import * as Feed from '../screens/FeedScreen.stories';
import { flowMeta } from './flowMeta';

// Kept thin on purpose: every step is a login screen story reused as-is, so when the
// screens change, update their stories and this flow follows.

export default {
  title: 'Flows/Sign up',
  ...flowMeta('A new user gives an email or phone, their name, a 21+ birthday and an @handle, confirms the code, sets a PIN, picks handicappers to follow, and lands on their feed. Nothing is created for anyone under 21.', [
    'Welcome',
    'Email or phone',
    'Your name',
    'Your birthday',
    'Choose your @handle',
    'Enter the code',
    'Create your PIN',
    'Confirm your PIN',
    'Pick who to follow',
    'Your feed',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const Welcome: Story = { ...Splash.Splash, name: '1 · Welcome' };
export const Details: Story = { ...EnterInfo.EmailTyped, name: '2 · Email or phone' };
export const YourName: Story = { ...Name.Typed, name: '3 · Your name' };
export const YourBirthday: Story = { ...Birthday.Typed, name: '4 · Your birthday' };
export const YourHandle: Story = { ...Handle.Available, name: '5 · Choose your @handle' };
export const EnterCode: Story = { ...Code.ByEmail, name: '6 · Enter the code' };
export const CreatePin: Story = { ...Pin.CreateThreeDigits, name: '7 · Create your PIN' };
export const ConfirmPin: Story = { ...Pin.Confirm, name: '8 · Confirm your PIN' };
export const PickWhoToFollow: Story = { ...Onboard.PickedOne, name: '9 · Pick who to follow' };
export const YourFeed: Story = { ...Feed.FeedFollowing, name: '10 · Your feed' };
