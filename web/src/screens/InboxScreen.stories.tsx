import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { InboxScreen } from './InboxScreen';
import { NOW, notices } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Top bar/Inbox', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Inbox: Story = { name: 'Alerts', render: () => <InboxScreen notices={notices} now={NOW} onOpen={fn()} onBack={fn()} /> };
export const InboxEmpty: Story = { name: 'Empty', render: () => <InboxScreen notices={[]} now={NOW} onBack={fn()} /> };
