import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  ChooseAccountScreen,
  CodeMethodScreen,
  EnterCodeScreen,
  EnterInfoScreen,
  FlowNew,
  FlowReturning,
  HelloScreen,
  PickFollowScreen,
  SplashScreen,
} from './AuthConcept';
import { maskEmail, maskPhone, type RememberedAccount } from './authConceptLogic';
import { AutofillContext } from '../../components/autofill';
import { handicappers, ideas, users } from '../../fixtures';
import { screenMeta } from '../../screens/storyData';

export default {
  title: 'Explorations/Log-in & sign-up (Oct 9)',
  ...screenMeta,
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept. Shipping it needs Clerk switched to email-code sign-in (passwordless); \'Text\' needs phone numbers enabled in Clerk (SMS costs in production). ' +
          'Today the real app logs in with email + password + an emailed 6-digit code (see Screens/Login & sign-up). ' +
          'Flow A is a returning user on a device that remembers accounts; Flow B is a new or logged-out user. ' +
          'The two "Full flow (clickable)" stories chain the steps with tap-to-fill on; any 6 digits work except 000000, which shows the error.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

// Sample accounts this device "remembers". Jordan is invented for the concept.
const jordan: RememberedAccount = {
  person: { id: 'jordan', kind: 'user', name: 'Jordan Tester', handle: 'jordan', hue: '#2F4BFF' },
  email: 'jordan@example.com',
  phone: '5550104821',
};
// Tony and Sam come from the shared fixtures, with darker hues: the fixture
// colors (#F97316, #0891B2) fail AA contrast behind white initials.
const byId = (id: string) => users.find((u) => u.id === id)!;
const accounts: RememberedAccount[] = [
  jordan,
  { person: { ...byId('tony'), hue: '#C2410C' }, email: 'tony@example.com', phone: '5550132277' },
  { person: { ...byId('sam'), hue: '#0E7490' }, email: 'sam.sharp@example.com' },
];

// ---- Flow A: returning user ----------------------------------------------------------------

export const A1ChooseAccount: Story = {
  name: 'A1 · Choose an account',
  render: () => <ChooseAccountScreen accounts={accounts} onPick={fn()} onOther={fn()} onMenu={fn()} />,
};

export const A2GetCode: Story = {
  name: 'A2 · Get a code',
  render: () => <CodeMethodScreen account={jordan} onBack={fn()} onNext={fn()} onOther={fn()} />,
};
export const A2GetCodeText: Story = {
  name: 'A2 · Get a code · Text selected',
  render: () => <CodeMethodScreen account={jordan} initialMethod="text" onBack={fn()} onNext={fn()} onOther={fn()} />,
};

const toEmail = maskEmail(jordan.email);
export const A3EnterCode: Story = {
  name: 'A3 · Enter code',
  render: () => <EnterCodeScreen destination={toEmail} onBack={fn()} onHelp={fn()} onResend={fn()} onVerified={fn()} />,
};
export const A3EnterCodeTyped: Story = {
  name: 'A3 · Enter code · typed',
  render: () => <EnterCodeScreen destination={toEmail} initialCode="046148" initialSeconds={42} onBack={fn()} onHelp={fn()} onResend={fn()} onVerified={fn()} />,
};
export const A3EnterCodeWrong: Story = {
  name: 'A3 · Enter code · wrong code',
  render: () => (
    <EnterCodeScreen
      destination={toEmail}
      initialCode="000000"
      initialError="That code didn’t work. Check it and try again."
      initialSeconds={31}
      onBack={fn()}
      onHelp={fn()}
      onResend={fn()}
      onVerified={fn()}
    />
  ),
};
export const A3ResendAvailable: Story = {
  name: 'A3 · Resend available',
  render: () => <EnterCodeScreen destination={toEmail} initialSeconds={0} onBack={fn()} onHelp={fn()} onResend={fn()} onVerified={fn()} />,
};

export const A4Hello: Story = {
  name: 'A4 · Hello',
  render: () => <HelloScreen title="Hello @jordan!" />,
};

export const AFullFlow: Story = {
  name: 'A · Full flow (clickable)',
  render: () => (
    <AutofillContext.Provider value>
      <FlowReturning accounts={accounts} />
    </AutofillContext.Provider>
  ),
};

// ---- Flow B: new or logged-out user -----------------------------------------------------------

export const B1Splash: Story = {
  name: 'B1 · Splash',
  render: () => <SplashScreen onStart={fn()} />,
};

export const B2EnterInfo: Story = {
  name: 'B2 · Enter your info',
  render: () => <EnterInfoScreen onBack={fn()} onHelp={fn()} onTerms={fn()} onNext={fn()} />,
};
export const B2EnterInfoTyped: Story = {
  name: 'B2 · Enter your info · typed',
  render: () => <EnterInfoScreen initialValue="5550104821" onBack={fn()} onHelp={fn()} onTerms={fn()} onNext={fn()} />,
};
export const B2UseEmail: Story = {
  name: 'B2 · Use email',
  render: () => <EnterInfoScreen initialMode="email" initialValue="jordan@example.com" onBack={fn()} onHelp={fn()} onTerms={fn()} onNext={fn()} />,
};

export const B3EnterCode: Story = {
  name: 'B3 · Enter code',
  render: () => <EnterCodeScreen destination={maskPhone(jordan.phone!)} showHelpLink onBack={fn()} onHelp={fn()} onResend={fn()} onVerified={fn()} />,
};
export const B3EnterCodeEmail: Story = {
  name: 'B3 · Enter code · sent to email',
  render: () => <EnterCodeScreen destination={toEmail} showHelpLink onBack={fn()} onHelp={fn()} onResend={fn()} onVerified={fn()} />,
};

export const B4PickFollow: Story = {
  name: 'B4 · New account · Pick who to follow',
  render: () => <PickFollowScreen handicappers={handicappers} ideas={ideas} initialFollowing={['kostos']} onContinue={fn()} />,
};

export const BFullFlow: Story = {
  name: 'B · Full flow (clickable)',
  render: () => (
    <AutofillContext.Provider value>
      <FlowNew handicappers={handicappers} ideas={ideas} />
    </AutofillContext.Provider>
  ),
};
