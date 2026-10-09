import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SplashScreen } from './SplashScreen';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Splash', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Splash: Story = { name: '1 · Welcome', render: () => <SplashScreen onStart={fn()} onLogin={fn()} /> };

/** iPhone SE size: the art scales down to leave the headline and both buttons clear. */
export const ShortPhone: Story = { ...Splash, name: 'Welcome · short phone (375×667)', parameters: { phone: { width: 375, height: 667 } } };

/** The Welcome screen ignores the app theme — it's always ink and blue. */
export const DarkTheme: Story = { ...Splash, name: 'Welcome · dark theme', globals: { theme: 'dark' } };
export const LightTheme: Story = { ...Splash, name: 'Welcome · light theme', globals: { theme: 'light' } };
