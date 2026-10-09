import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { NameScreen } from './NameScreen';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Name', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Empty: Story = { name: '4 · Name (empty)', render: () => <NameScreen onBack={fn()} onNext={fn()} /> };
export const Typed: Story = { name: '4 · Name · typed', render: () => <NameScreen initial={{ first: 'Jordan', last: 'Tester' }} onBack={fn()} onNext={fn()} /> };
