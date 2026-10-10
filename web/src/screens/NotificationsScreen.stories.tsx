import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { NotificationsScreen } from './NotificationsScreen';
import { screenMeta } from './storyData';
import { PUSH_MESSAGES, useDemoPush, type DemoPushSeed } from '../live/push';

export default { title: 'Screens/Account/Notifications', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** On the demo push API: switches flip in memory; no permission prompt, no network. */
function Demo({ seed, error, notice }: { seed?: DemoPushSeed; error?: string; notice?: string }) {
  const api = useDemoPush(seed);
  return (
    <NotificationsScreen
      state={api.state}
      initialError={error}
      initialNotice={notice}
      onBack={fn()}
      onTurnOn={api.turnOn}
      onTurnOff={api.turnOff}
      onSetPref={api.setPref}
      onSendTest={api.sendTest}
      onInstall={fn()}
    />
  );
}

export const Off: Story = { name: 'Off · tap to turn on', render: () => <Demo /> };
export const On: Story = { name: 'On · defaults', render: () => <Demo seed={{ on: true }} /> };
export const OnCustom: Story = { name: 'On · daily on, line moves off', render: () => <Demo seed={{ on: true, prefs: { daily: true, lineMoves: false } }} /> };
/** The Mentions switch (on by default), here turned off: mentions stay in the Inbox only. */
export const OnMentionsOff: Story = { name: 'On · mentions off', render: () => <Demo seed={{ on: true, prefs: { mentions: false } }} /> };
export const TurnedOn: Story = { name: 'Just turned on', render: () => <Demo seed={{ on: true }} notice="Notifications are on for this device." /> };
export const TestSent: Story = { name: 'Test sent', render: () => <Demo seed={{ on: true }} notice="Sent. Check your notifications." /> };
export const Blocked: Story = { name: 'Blocked in Settings', render: () => <Demo seed={{ permission: 'denied' }} /> };
export const AsksThenBlocked: Story = { name: 'Off · tapping says “Don’t allow”', render: () => <Demo seed={{ answer: 'denied' }} /> };
export const InstallFirst: Story = { name: 'iPhone in Safari · add to Home Screen first', render: () => <Demo seed={{ support: 'ios-install' }} /> };
export const Unsupported: Story = { name: 'Browser can’t do notifications', render: () => <Demo seed={{ support: 'unsupported' }} /> };
export const Unavailable: Story = { name: 'Not in this build (dev / demo)', render: () => <Demo seed={{ support: 'unavailable' }} /> };
export const SaveError: Story = { name: 'Couldn’t save', render: () => <Demo seed={{ on: true, failWith: PUSH_MESSAGES.noServer }} error={PUSH_MESSAGES.noServer} /> };
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ status: 'loading' }} /> };
