import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AccountScreen } from './AccountScreen';
import { screenMeta } from './storyData';
import { useDemoAccountSettings, type DemoAccountSeed } from '../account/demo';
import { DEMO_ACCOUNT, DEMO_PHOTO } from '../account/fixtures';

export default { title: 'Screens/Account/Account', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** The screen on the demo account (no network): the camera badge really swaps the photo. */
// A fixed build so stories look the same every time.
const STORY_VERSION = { version: '0.6.0', commit: 'a1b2c3d', builtAt: '2026-10-10T14:00:00Z' };

function Demo({ seed, notice, reviewCount, install, whatsNew }: { seed?: DemoAccountSeed; notice?: string; reviewCount?: number; install?: boolean; whatsNew?: boolean }) {
  const api = useDemoAccountSettings(seed);
  return (
    <AccountScreen
      account={api.account}
      initialNotice={notice}
      savedCount={5}
      onNavigate={fn()}
      onOpenSaved={fn()}
      onShare={async () => 'Invite link copied. Paste it into a text or email.'}
      onPhoto={api.setPhoto}
      onEditHandle={fn()}
      onEditProfile={fn()}
      onOpenPersonal={fn()}
      onOpenSecurity={fn()}
      onOpenNotifications={fn()}
      onOpenPrivacy={fn()}
      onOpenFavorites={fn()}
      onOpenReview={reviewCount !== undefined ? fn() : undefined}
      reviewCount={reviewCount}
      onOpenFeedbackList={reviewCount !== undefined ? fn() : undefined}
      onInstall={install ? fn() : undefined}
      onFeedback={fn()}
      onSignOut={fn()}
      appVersion={STORY_VERSION}
      initialWhatsNewOpen={whatsNew}
    />
  );
}

export const Initials: Story = { name: 'Initials (no photo)', render: () => <Demo /> };
export const WhatsNew: Story = { name: 'What’s new (tap the version)', render: () => <Demo whatsNew /> };
export const Photo: Story = { name: 'With a photo', render: () => <Demo seed={{ photoUrl: DEMO_PHOTO, favorites: ['kostos', 'abebefe', 'pizzola'] }} /> };
export const LongName: Story = {
  name: 'Long name and handle',
  render: () => <Demo seed={{ firstName: 'Maximiliana-Josephine', lastName: 'Vanderbilt-Okonkwo', handle: 'maximiliana_vander' }} />,
};
/** Only an admin (public.admins, via `pnpm make-admin`) sees the Review queue row. */
export const Admin: Story = { name: 'Admin · Review queue and Feedback rows', render: () => <Demo reviewCount={109} /> };
export const NotInstalled: Story = { name: 'In the browser · Add to Home Screen row', render: () => <Demo install /> };
export const NoHandle: Story = { name: 'No handle yet', render: () => <Demo seed={{ handle: null }} /> };
export const InviteCopied: Story = { name: 'Invite link copied', render: () => <Demo notice="Invite link copied. Paste it into a text or email." /> };
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ status: 'loading' }} /> };
export const LoadError: Story = {
  name: 'Couldn’t load',
  render: () => <AccountScreen account={{ ...DEMO_ACCOUNT, status: 'error', error: 'Couldn’t reach the server. Check your connection and try again.' }} onNavigate={fn()} />,
};
