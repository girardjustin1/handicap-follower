import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { OnboardFollowScreen, SuccessScreen } from './OnboardScreens';
import { handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Onboard', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const PickWhoToFollow: Story = {
  name: '9 · Pick who to follow',
  render: () => <OnboardFollowScreen handicappers={handicappers} ideas={ideas} following={[]} onToggle={fn()} onDone={fn()} />,
};
export const PickedOne: Story = {
  name: '9 · Pick who to follow · one picked',
  render: () => <OnboardFollowScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggle={fn()} onDone={fn()} />,
};
export const Success: Story = { name: '10 · You’re all set', render: () => <SuccessScreen title="You’re all set!" /> };
