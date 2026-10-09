import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { InboxScreen } from './InboxScreen';
import { NOW, notices } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Top bar/Inbox', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Inbox: Story = { name: 'Alerts', render: () => <InboxScreen notices={notices} now={NOW} onOpen={fn()} onBack={fn()} /> };
export const InboxEmpty: Story = { name: 'Empty', render: () => <InboxScreen notices={[]} now={NOW} onBack={fn()} /> };
export const InboxEmptyReal: Story = {
  name: 'Empty · real account (alerts not sent yet)',
  render: () => <InboxScreen notices={[]} emptyNote="Alerts aren’t being sent yet. When they are, new bets from people you follow land here." now={NOW} onBack={fn()} />,
};
