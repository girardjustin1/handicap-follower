import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CodeScreen } from './CodeScreen';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Code', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const handlers = { onBack: fn(), onHelp: fn(), onResend: fn(), onSubmit: fn(), onEdit: fn(), onStartOver: fn() };
const phone = '(•••) •••-0100';

export const Empty: Story = { name: '3 · Code (empty)', render: () => <CodeScreen destination={phone} {...handlers} /> };
export const Typed: Story = { name: '3 · Code · typed', render: () => <CodeScreen destination={phone} initialCode="424242" {...handlers} /> };
export const Checking: Story = { name: '3 · Code · checking', render: () => <CodeScreen destination={phone} initialCode="424242" busy {...handlers} /> };
export const Wrong: Story = {
  name: '3 · Code · wrong code',
  render: () => <CodeScreen destination={phone} initialCode="111111" error="That code isn’t right. Check it and try again." {...handlers} />,
};
export const Expired: Story = {
  name: '3 · Code · expired',
  render: () => <CodeScreen destination={phone} initialCode="424242" initialSeconds={0} error="That code has expired. Tap Resend code for a new one." {...handlers} />,
};
export const TooManyTries: Story = {
  name: '3 · Code · too many tries',
  render: () => <CodeScreen destination={phone} initialSeconds={0} error="Too many wrong tries with that code. Tap Resend code for a new one." {...handlers} />,
};
export const ResendAvailable: Story = { name: '3 · Code · resend available', render: () => <CodeScreen destination={phone} initialSeconds={0} {...handlers} /> };
export const Sending: Story = { name: '3 · Code · sending a new one', render: () => <CodeScreen destination={phone} initialSeconds={0} sending {...handlers} /> };
export const Resent: Story = { name: '3 · Code · new code sent', render: () => <CodeScreen destination={phone} notice="We sent a new code." {...handlers} /> };
export const ByEmail: Story = { name: '3 · Code · by email', render: () => <CodeScreen destination="j•••••@example.com" via="email" {...handlers} /> };
export const NoCodeWaiting: Story = {
  name: '3 · Code · no code waiting (Start again)',
  render: () => <CodeScreen destination="your phone" stale initialSeconds={0} error="There’s no code waiting. Start again to get a new one." {...handlers} />,
};
