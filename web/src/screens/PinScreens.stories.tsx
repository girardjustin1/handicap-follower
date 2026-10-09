import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PinCreateScreen, PinUnlockScreen } from './PinScreens';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/PIN', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const CreateEmpty: Story = { name: '7 · Create PIN (empty)', render: () => <PinCreateScreen onSubmit={fn()} /> };
export const CreateThreeDigits: Story = { name: '7 · Create PIN · 3 digits', render: () => <PinCreateScreen initialDigits="482" onSubmit={fn()} /> };
export const Confirm: Story = { name: '7 · Confirm PIN', render: () => <PinCreateScreen initialPhase="confirm" initialFirst="4826" onSubmit={fn()} /> };
export const Mismatch: Story = { name: '7 · PINs didn’t match', render: () => <PinCreateScreen initialError="PINs didn’t match, try again" onSubmit={fn()} /> };
export const TooEasy: Story = { name: '7 · Create PIN · too easy', render: () => <PinCreateScreen initialError="That PIN is too easy to guess. Try a different one." onSubmit={fn()} /> };
export const Saving: Story = { name: '7 · Saving PIN', render: () => <PinCreateScreen initialPhase="confirm" initialFirst="4826" initialDigits="4826" busy onSubmit={fn()} /> };
export const ForgotPinNewPin: Story = { name: '7 · New PIN after “Forgot PIN?”', render: () => <PinCreateScreen reset onSubmit={fn()} /> };

const unlock = { who: '@jordan_t', onSubmit: fn(), onForgot: fn(), onLoginAgain: fn() };
export const UnlockEmpty: Story = { name: '8 · Unlock (empty)', render: () => <PinUnlockScreen {...unlock} /> };
export const UnlockWrong: Story = { name: '8 · Unlock · wrong PIN, tries left', render: () => <PinUnlockScreen error="That PIN isn’t right." attemptsLeft={3} attempt={2} {...unlock} /> };
export const UnlockLastTry: Story = { name: '8 · Unlock · last try', render: () => <PinUnlockScreen error="That PIN isn’t right." attemptsLeft={1} attempt={4} {...unlock} /> };
export const UnlockChecking: Story = { name: '8 · Unlock · checking', render: () => <PinUnlockScreen initialDigits="4826" busy {...unlock} /> };
export const UnlockLockedOut: Story = { name: '8 · Unlock · locked out', render: () => <PinUnlockScreen locked {...unlock} /> };
