import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CredentialsScreen, OnboardFollowScreen, SplashScreen, VerifyScreen } from './AuthScreens';
import { handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Login & sign-up', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const filledLogin = { email: 'jordan@example.com', password: 'followthebets' };
const filledSignup = { name: 'Jordan', email: 'jordan@example.com', password: 'followthebets' };

export const AuthSplash: Story = { name: '1 · Welcome', render: () => <SplashScreen onCreate={fn()} onLogin={fn()} /> };

export const AuthLogin: Story = { name: '2a · Log in', render: () => <CredentialsScreen mode="login" onBack={fn()} onSubmit={fn()} onSwitch={fn()} /> };
export const AuthLoginBusy: Story = {
  name: '2a · Log in · checking',
  render: () => <CredentialsScreen mode="login" initial={filledLogin} busy onBack={fn()} onSubmit={fn()} onSwitch={fn()} />,
};
export const AuthLoginError: Story = {
  name: '2a · Log in · wrong password',
  render: () => <CredentialsScreen mode="login" initial={filledLogin} error="That password isn’t right. Try again." onBack={fn()} onSubmit={fn()} onSwitch={fn()} />,
};

export const AuthSignup: Story = { name: '2b · Create account', render: () => <CredentialsScreen mode="signup" onBack={fn()} onSubmit={fn()} onSwitch={fn()} /> };
export const AuthSignupBusy: Story = {
  name: '2b · Create account · sending code',
  render: () => <CredentialsScreen mode="signup" initial={filledSignup} busy onBack={fn()} onSubmit={fn()} onSwitch={fn()} />,
};
export const AuthSignupError: Story = {
  name: '2b · Create account · email taken',
  render: () => <CredentialsScreen mode="signup" initial={filledSignup} error="That email already has an account. Log in instead." onBack={fn()} onSubmit={fn()} onSwitch={fn()} />,
};

export const AuthVerify: Story = { name: '3 · Enter the emailed code', render: () => <VerifyScreen onClose={fn()} onSubmit={fn()} onResend={fn()} /> };
export const AuthVerifySignup: Story = {
  name: '3 · Code · new account',
  render: () => <VerifyScreen mode="signup" emailHint="j•••••@example.com" onClose={fn()} onSubmit={fn()} onResend={fn()} />,
};
export const AuthVerifyBusy: Story = {
  name: '3 · Code · checking',
  render: () => <VerifyScreen busy onClose={fn()} onSubmit={fn()} onResend={fn()} />,
};
export const AuthVerifyError: Story = {
  name: '3 · Code · wrong code',
  render: () => <VerifyScreen error="That code isn’t right. Check the email and try again." onClose={fn()} onSubmit={fn()} onResend={fn()} />,
};
export const AuthVerifyResent: Story = {
  name: '3 · Code · new code sent',
  render: () => <VerifyScreen notice="We sent a new code." onClose={fn()} onSubmit={fn()} onResend={fn()} />,
};

export const AuthOnboard: Story = {
  name: '4 · Pick who to follow (new accounts)',
  render: () => <OnboardFollowScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggle={fn()} onDone={fn()} />,
};
