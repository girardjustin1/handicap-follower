import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PersonalInfoScreen, type PersonalView } from './PersonalInfoScreen';
import { screenMeta } from './storyData';
import { useDemoAccountSettings, type DemoAccountSeed } from '../account/demo';
import { EMAIL } from '../account/fixtures';

export default { title: 'Screens/Account/Personal information', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** On the demo account: adds, removes, renames and handle checks all work (no network). */
function Demo({ seed, view, error, notice }: { seed?: DemoAccountSeed; view?: PersonalView; error?: string; notice?: string }) {
  const api = useDemoAccountSettings(seed);
  return (
    <PersonalInfoScreen
      account={api.account}
      initialView={view}
      initialError={error}
      initialNotice={notice}
      demoHint
      onBack={fn()}
      onRename={api.rename}
      onCheckHandle={api.checkHandle}
      onSetHandle={api.setHandle}
      onAddContact={api.addContact}
      onVerifyContact={api.verifyContact}
      onResendCode={api.resendContactCode}
      onCancelAdd={() => void api.cancelContact()}
      onRemoveContact={api.removeContact}
      onStartReverify={api.startReverify}
      onVerifyReverify={api.verifyReverify}
    />
  );
}

export const BothContacts: Story = { name: 'Phone and email', render: () => <Demo /> };
export const OnlyEmail: Story = { name: 'Only an email (Remove disabled)', render: () => <Demo seed={{ contacts: [EMAIL] }} /> };
export const NotConfirmed: Story = { name: 'Age not confirmed yet', render: () => <Demo seed={{ ageVerified: null, handle: null }} /> };
export const Saved: Story = { name: 'Phone added', render: () => <Demo notice="Phone added. You can log in with it now." /> };
export const EditName: Story = { name: 'Edit name', render: () => <Demo view={{ k: 'name' }} /> };
export const EditHandle: Story = { name: 'Edit @handle', render: () => <Demo view={{ k: 'handle' }} /> };
export const AddPhone: Story = { name: 'Add phone', render: () => <Demo seed={{ contacts: [EMAIL] }} view={{ k: 'add', kind: 'phone', step: 'enter', value: '2015550123' }} /> };
export const AddEmail: Story = { name: 'Add email', render: () => <Demo view={{ k: 'add', kind: 'email', step: 'enter', value: '' }} /> };
export const PhoneCode: Story = {
  name: 'Add phone · enter the code',
  render: () => <Demo seed={{ contacts: [EMAIL] }} view={{ k: 'add', kind: 'phone', step: 'code', value: '+12015550123' }} />,
};
export const WrongCode: Story = {
  name: 'Add phone · wrong code',
  render: () => <Demo seed={{ contacts: [EMAIL] }} view={{ k: 'add', kind: 'phone', step: 'code', value: '+12015550123' }} error="That code isn’t right. Check it and try again." />,
};
export const ConfirmItsYou: Story = {
  name: 'Confirm it’s you (re-verification)',
  render: () => <Demo view={{ k: 'reverify', sentTo: '(•••) •••-0188', then: { kind: 'add', contact: 'email', value: 'jordan.t@example.com' } }} />,
};
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ status: 'loading' }} /> };
export const LoadError: Story = { name: 'Couldn’t load', render: () => <Demo seed={{ status: 'error', error: 'Couldn’t reach the server. Check your connection and try again.' }} /> };
