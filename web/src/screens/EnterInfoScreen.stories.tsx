import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { EnterInfoScreen } from './EnterInfoScreen';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Enter info', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const handlers = { onBack: fn(), onHelp: fn(), onTerms: fn(), onNext: fn(), onEdit: fn() };

export const Phone: Story = { name: '2 · Phone (empty)', render: () => <EnterInfoScreen {...handlers} /> };
export const PhoneTyped: Story = { name: '2 · Phone · typed', render: () => <EnterInfoScreen initialValue="2015550100" {...handlers} /> };
export const PhoneInvalid: Story = { name: '2 · Phone · not a real number', render: () => <EnterInfoScreen initialValue="1115550100" initialTouched {...handlers} /> };
export const Email: Story = { name: '2 · Email (empty)', render: () => <EnterInfoScreen initialMode="email" {...handlers} /> };
export const EmailTyped: Story = { name: '2 · Email · typed', render: () => <EnterInfoScreen initialMode="email" initialValue="jordan@example.com" {...handlers} /> };
export const EmailInvalid: Story = { name: '2 · Email · doesn’t look right', render: () => <EnterInfoScreen initialMode="email" initialValue="jordan@example" initialTouched {...handlers} /> };
export const Checking: Story = { name: '2 · Checking the account', render: () => <EnterInfoScreen initialValue="2015550100" busy {...handlers} /> };
export const NetworkError: Story = {
  name: '2 · Network error',
  render: () => <EnterInfoScreen initialValue="2015550100" error="Couldn’t reach the server. Check your connection and try again." {...handlers} />,
};
export const AfterForgotPin: Story = {
  name: '2 · After “Forgot PIN?”',
  render: () => <EnterInfoScreen initialValue="2015550100" notice="Log in with a code, then create a new PIN." {...handlers} />,
};
