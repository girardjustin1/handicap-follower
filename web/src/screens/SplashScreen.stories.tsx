import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SplashScreen } from './SplashScreen';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Splash', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Splash: Story = { name: '1 · Welcome', render: () => <SplashScreen onStart={fn()} onLogin={fn()} /> };
