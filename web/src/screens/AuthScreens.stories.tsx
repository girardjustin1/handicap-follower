import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CredentialsScreen, OnboardFollowScreen, SplashScreen, VerifyScreen } from './AuthScreens';
import { handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Login & sign-up', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const AuthSplash: Story = { name: '1 · Welcome', render: () => <SplashScreen onCreate={fn()} onLogin={fn()} /> };
export const AuthLogin: Story = { name: '2a · Log in', render: () => <CredentialsScreen mode="login" onBack={fn()} onSubmit={fn()} onSwitch={fn()} /> };
export const AuthSignup: Story = { name: '2b · Create account', render: () => <CredentialsScreen mode="signup" onBack={fn()} onSubmit={fn()} onSwitch={fn()} /> };
export const AuthVerify: Story = { name: '3 · Enter the emailed code', render: () => <VerifyScreen onClose={fn()} onVerified={fn()} /> };
export const AuthOnboard: Story = {
  name: '4 · Pick who to follow (new accounts)',
  render: () => <OnboardFollowScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggle={fn()} onDone={fn()} />,
};
