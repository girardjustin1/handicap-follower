import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PinChangeScreen, SecurityScreen, type PinStep } from './SecurityScreen';
import { screenMeta } from './storyData';
import { useDemoAccountSettings, type DemoAccountSeed } from '../account/demo';
import { DEMO_SESSIONS } from '../account/fixtures';

export default { title: 'Screens/Account/Security', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const NOW = Date.now();

/** Security on the demo account (no network): the lock toggles, devices sign out. */
function Demo({ seed, lockOff, loadSessions = true, notice }: { seed?: DemoAccountSeed; lockOff?: boolean; loadSessions?: boolean; notice?: string }) {
  const api = useDemoAccountSettings(seed);
  return (
    <SecurityScreen
      account={api.account}
      initialView={lockOff ? 'lockOff' : 'main'}
      initialSessions={loadSessions ? (seed?.sessions ?? DEMO_SESSIONS()) : undefined}
      initialNotice={notice}
      now={NOW}
      onBack={fn()}
      onChangePin={fn()}
      onSetLock={api.setLock}
      onCheckPin={api.checkPin}
      onLoadSessions={loadSessions ? api.listSessions : () => new Promise(() => {})}
      onRevokeSession={api.revokeSession}
    />
  );
}

export const LockOn: Story = { name: 'Lock on · 2 devices', render: () => <Demo /> };
export const LockOff: Story = { name: 'Lock off', render: () => <Demo seed={{ lock: false }} /> };
export const LockTurnedOff: Story = { name: 'Lock turned off', render: () => <Demo seed={{ lock: false }} notice="Security lock is off." /> };
export const TurnOffLock: Story = { name: 'Turn off lock · enter your PIN', render: () => <Demo lockOff /> };
export const NoPin: Story = { name: 'No PIN yet', render: () => <Demo seed={{ pin: 'none' }} /> };
export const PinLocked: Story = { name: 'PIN locked (too many tries)', render: () => <Demo seed={{ pin: 'locked' }} /> };
export const PinUnavailable: Story = { name: 'PIN service not set up', render: () => <Demo seed={{ pin: 'unavailable' }} /> };
export const OneDevice: Story = { name: 'Only this device', render: () => <Demo seed={{ sessions: DEMO_SESSIONS().slice(0, 1) }} /> };
export const SessionsLoading: Story = { name: 'Devices loading', render: () => <Demo loadSessions={false} /> };
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ status: 'loading' }} /> };

/** The Change PIN flow on the demo account: any PIN but 0000 is "yours"; weak PINs are refused. */
function Pin({ hasPin = true, step, first, digits, error, sentTo }: { hasPin?: boolean; step?: PinStep; first?: string; digits?: string; error?: string; sentTo?: string }) {
  const api = useDemoAccountSettings({ pin: hasPin ? 'set' : 'none' });
  return (
    <PinChangeScreen
      hasPin={hasPin}
      initialStep={step}
      initialFirst={first}
      initialDigits={digits}
      initialError={error}
      initialSentTo={sentTo}
      demoHint
      onClose={fn()}
      onCheckPin={api.checkPin}
      onChangePin={api.changePin}
      onStartReverify={api.startReverify}
      onVerifyReverify={api.verifyReverify}
      onDone={fn()}
    />
  );
}

export const PinCurrent: Story = { name: 'Change PIN · 1 Confirm your PIN', render: () => <Pin /> };
export const PinCurrentWrong: Story = { name: 'Change PIN · wrong PIN', render: () => <Pin error="That PIN isn’t right. 4 tries left." /> };
export const PinNew: Story = { name: 'Change PIN · 2 Create a new PIN', render: () => <Pin step="new" digits="58" /> };
export const PinConfirm: Story = { name: 'Change PIN · 3 Confirm your new PIN', render: () => <Pin step="confirm" first="5803" digits="580" /> };
export const PinMismatch: Story = { name: 'Change PIN · PINs didn’t match', render: () => <Pin step="new" error="PINs didn’t match. Try again." /> };
export const PinWeak: Story = { name: 'Change PIN · too easy', render: () => <Pin step="new" error="That PIN is too easy to guess. Try a different one." /> };
export const PinReverify: Story = { name: 'Change PIN · confirm it’s you', render: () => <Pin step="reverify" first="5803" sentTo="(•••) •••-0188" /> };
export const PinCreate: Story = { name: 'Create a PIN (none yet)', render: () => <Pin hasPin={false} /> };
