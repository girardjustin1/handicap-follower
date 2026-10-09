import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AgeStopScreen, BirthdayScreen } from './BirthdayScreen';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Birthday', ...screenMeta } satisfies Meta;
type Story = StoryObj;

// Pinned "today" so the 21+ math in these stories never drifts.
const today = { y: 2026, m: 10, d: 9 };
const handlers = { onBack: fn(), onNext: fn(), onTooYoung: fn() };

export const Empty: Story = { name: '5 · Birthday (empty)', render: () => <BirthdayScreen today={today} {...handlers} /> };
export const Partly: Story = { name: '5 · Birthday · half typed', render: () => <BirthdayScreen today={today} initialDigits="0501" {...handlers} /> };
export const Typed: Story = { name: '5 · Birthday · typed (21+)', render: () => <BirthdayScreen today={today} initialDigits="05011990" {...handlers} /> };
export const NotADate: Story = { name: '5 · Birthday · not a real date', render: () => <BirthdayScreen today={today} initialDigits="02301990" {...handlers} /> };
export const InTheFuture: Story = { name: '5 · Birthday · in the future', render: () => <BirthdayScreen today={today} initialDigits="01012030" {...handlers} /> };
export const UnderTwentyOne: Story = { name: '5 · Under 21 · stop', render: () => <AgeStopScreen onBack={fn()} /> };
export const UnderTwentyOneLoggedIn: Story = { name: '5 · Under 21 · stop (older account)', render: () => <AgeStopScreen onSignOut={fn()} /> };
