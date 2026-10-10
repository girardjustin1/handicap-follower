import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { InboxScreen } from './InboxScreen';
import { NOW, notices } from '../fixtures';
import type { Notice, NoticeKind } from '../domain/types';
import { screenMeta } from './storyData';

export default { title: 'Screens/Top bar/Inbox', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const actions = { onOpen: fn(), onMarkAllRead: fn(), onBack: fn() };
const ofKind = (k: NoticeKind) => notices.filter((n) => n.kind === k);
const unread = (ns: Notice[]) => ns.map((n) => ({ ...n, read: false }));
const read = (ns: Notice[]) => ns.map((n) => ({ ...n, read: true }));

/** Every kind, today and yesterday; three unread (dot + Mark all read), a mention on top. */
export const Inbox: Story = { name: 'Alerts', render: () => <InboxScreen notices={notices} now={NOW} {...actions} /> };
export const InboxAllRead: Story = { name: 'All read', render: () => <InboxScreen notices={read(notices)} now={NOW} {...actions} /> };
export const InboxAllUnread: Story = { name: 'All unread', render: () => <InboxScreen notices={unread(notices)} now={NOW} {...actions} /> };

export const NewCall: Story = { name: 'Kind · new call', render: () => <InboxScreen notices={unread(ofKind('new_call'))} now={NOW} {...actions} /> };
export const LineMoved: Story = { name: 'Kind · line moved', render: () => <InboxScreen notices={unread(ofKind('line_moved'))} now={NOW} {...actions} /> };
export const Result: Story = { name: 'Kind · final whistle', render: () => <InboxScreen notices={unread(ofKind('result'))} now={NOW} {...actions} /> };
export const Daily: Story = { name: 'Kind · The Daily ROAR', render: () => <InboxScreen notices={unread(ofKind('daily'))} now={NOW} {...actions} /> };
/** "@sharpsidesam mentioned you": the @ icon in primary, labelled Mention. Tapping opens the thread. */
export const Mention: Story = { name: 'Kind · mention', render: () => <InboxScreen notices={unread(ofKind('mention'))} now={NOW} {...actions} /> };

/** Three days of alerts: Today, Yesterday, and an older day by date. */
export const GroupedByDay: Story = {
  name: 'Grouped by day',
  render: () => (
    <InboxScreen
      notices={[
        ...notices,
        { id: 'n-old', kind: 'result', title: 'Final whistle: Cowboys -8.5 lost.', body: 'You tailed Kostos. See how the call finished.', postedAt: '2026-10-05T03:10:00Z', handicapperId: 'kostos', read: true },
      ]}
      now={NOW}
      {...actions}
    />
  ),
};

export const InboxEmpty: Story = { name: 'Empty', render: () => <InboxScreen notices={[]} now={NOW} onBack={fn()} /> };
export const InboxEmptyReal: Story = {
  name: 'Empty · real account that follows nobody',
  render: () => <InboxScreen notices={[]} emptyNote="Follow a handicapper and their new calls land here." now={NOW} onBack={fn()} />,
};
