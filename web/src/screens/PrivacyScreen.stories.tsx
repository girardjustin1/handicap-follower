import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PrivacyScreen } from './PrivacyScreen';
import { screenMeta } from './storyData';
import { useDemoAccountSettings, type DemoAccountSeed } from '../account/demo';

export default { title: 'Screens/Account/Privacy', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** On the demo account: each switch saves in memory (no network). */
function Demo({ seed, error }: { seed?: DemoAccountSeed; error?: string }) {
  const api = useDemoAccountSettings(seed);
  return <PrivacyScreen account={api.account} initialError={error} onBack={fn()} onChange={api.setPrivacy} />;
}

export const Defaults: Story = { name: 'Defaults (votes private, findable)', render: () => <Demo /> };
export const AllOn: Story = { name: 'Both on', render: () => <Demo seed={{ privacy: { showVotes: true, findableByHandle: true } }} /> };
export const AllOff: Story = { name: 'Both off', render: () => <Demo seed={{ privacy: { showVotes: false, findableByHandle: false } }} /> };
export const SaveError: Story = { name: 'Couldn’t save', render: () => <Demo error="Couldn’t reach the server. Check your connection and try again." /> };
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ status: 'loading' }} /> };
