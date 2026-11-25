import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import { BottomNav, FeedTopBar, HeadlineTabs, MissingScreen, PausedNotice, PhoneFrame, PillTabs, ProfileTopBar, Segmented, type NavKey } from './chrome';
import { AppMark, Logo, ROAR_INK } from './Logo';
import { HeartButton } from './save';
import { DEMO_PHOTO } from '../account/fixtures';
import { ToastBanner, HandoffSheet } from '../prototype/overlays';
import { FeedbackButton, FeedbackSheet, InstallSheet, WelcomeSheet } from '../prototype/Welcome';
import { handicappers, ideaById } from '../fixtures';
import { ideaTitle } from '../domain/derive';

/**
 * The global navigation and everything that sits on top of every screen.
 * Same components the screens and the prototype use.
 */
const meta: Meta = { title: 'App chrome/Nav, bars & overlays', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

/** A 390px strip on a light backdrop, for bars. */
function Strip({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <Box sx={{ p: 3, bgcolor: '#E9ECF2' }}>
      <Box sx={{ width: 390, mx: 'auto', bgcolor: 'background.default', borderRadius: 3, overflow: 'hidden', boxShadow: '0 4px 16px rgba(14,18,32,0.08)' }}>
        {children}
      </Box>
      {label && <Typography variant="caption" color="text.secondary" component="div" sx={{ textAlign: 'center', mt: 1 }}>{label}</Typography>}
    </Box>
  );
}

/** A phone with an empty body, for overlays that pin to the phone. */
function Phone({ children }: { children: ReactNode }) {
  return (
    <PhoneFrame>
      <Box sx={{ flex: 1, bgcolor: 'background.subtle' }} />
      {children}
    </PhoneFrame>
  );
}

// ---- Global nav --------------------------------------------------------------

const TABS: NavKey[] = ['board', 'cappers', 'feed', 'account'];
const JT = { photoUrl: null, initials: 'JT' };

export const BottomNavAllTabs: Story = {
  name: 'Bottom nav · each tab selected',
  render: () => (
    <Stack spacing={0}>
      {TABS.map((t) => (
        <Strip key={t} label={`${t} selected`}>
          <BottomNav value={t} onChange={fn()} me={JT} />
        </Strip>
      ))}
    </Stack>
  ),
};

export const BottomNavAccountIcon: Story = {
  name: 'Bottom nav · Account tab: photo, initials, signed out',
  render: () => (
    <Stack spacing={0}>
      <Strip label="with a photo (Clerk image)">
        <BottomNav value="feed" onChange={fn()} me={{ photoUrl: DEMO_PHOTO, initials: 'JT' }} />
      </Strip>
      <Strip label="with a photo, Account selected">
        <BottomNav value="account" onChange={fn()} me={{ photoUrl: DEMO_PHOTO, initials: 'JT' }} />
      </Strip>
      <Strip label="no photo: initials">
        <BottomNav value="feed" onChange={fn()} me={JT} />
      </Strip>
      <Strip label="signed out / no name yet: a person icon">
        <BottomNav value="feed" onChange={fn()} me={null} />
      </Strip>
    </Stack>
  ),
};

export const BottomNavInteractive: Story = {
  name: 'Bottom nav · interactive',
  render: function Render() {
    const [tab, setTab] = useState<NavKey>('feed');
    return (
      <Strip label={`tap a tab — now: ${tab}`}>
        <BottomNav value={tab} onChange={setTab} me={JT} />
      </Strip>
    );
  },
};

// ---- Top bars ----------------------------------------------------------------

export const TopBars: Story = {
  name: 'Top bars',
  render: () => (
    <Stack>
      <Strip label="Every tab (Board, Cappers, Feed, Account): logo · title · 🔔 Inbox · 🔍 Search — 1 unread alert">
        <FeedTopBar title="Board" onInbox={fn()} onSearch={fn()} unread={1} paused={null} />
      </Strip>
      <Strip label="While ROAR is paused (app/status.ts): the notice sits under the bar on every tab">
        <FeedTopBar title="Board" onInbox={fn()} onSearch={fn()} unread={0} paused={{ since: 'Nov 25' }} />
      </Strip>
      <Strip label="No unread alerts: no dot">
        <FeedTopBar title="Feed" onInbox={fn()} onSearch={fn()} unread={0} />
      </Strip>
      <Strip label="Long title">
        <FeedTopBar title="Cappers you follow" onInbox={fn()} onSearch={fn()} unread={3} />
      </Strip>
      <Strip label="Pushed screens with a title, and a ♥ to save it (Bet idea, Game)">
        <ProfileTopBar subtitle="Bet idea" onBack={fn()} actions={<HeartButton kind="idea" id="i-ravens" label="Ravens +3.5" variant="round" />} />
      </Strip>
      <Strip label="Pushed screens with a title (Comments)">
        <ProfileTopBar subtitle="Comments" onBack={fn()} />
      </Strip>
      <Strip label="Profile after scrolling past the header">
        <ProfileTopBar person={handicappers[0]} subtitle={handicappers[0].tagline} onBack={fn()} actions={<HeartButton kind="capper" id="kostos" label="Nick Kostos" variant="round" initial />} />
      </Strip>
    </Stack>
  ),
};

export const Paused: Story = {
  name: 'Paused notice',
  render: () => (
    <Stack>
      <Strip label="ROAR is paused: shown under the tab bar until app/status.ts says otherwise">
        <PausedNotice status={{ since: 'Nov 25' }} />
      </Strip>
      <Strip label="Running normally: nothing shown">
        <PausedNotice status={null} />
      </Strip>
    </Stack>
  ),
};

export const LogoMark: Story = {
  name: 'Logo',
  render: () => (
    <Strip label="The ROAR wordmark: 24px in the top bar, then 40 and 64; white on dark. The square app mark beside it. See Foundations › Brand.">
      <Stack direction="row" spacing={2} sx={{ p: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <Logo />
        <Logo size={40} />
        <Logo size={64} />
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: ROAR_INK }}><Logo size={40} color="#fff" /></Box>
        <AppMark size={40} sx={{ borderRadius: '10px' }} />
      </Stack>
    </Strip>
  ),
};

export const Tabs: Story = {
  name: 'Tabs · pills and headlines',
  render: function Render() {
    const [pill, setPill] = useState('following');
    const [head, setHead] = useState('bets');
    const [seg, setSeg] = useState('games');
    return (
      <Stack>
        <Strip label="Segmented (top of Board: All games | My bets)">
          <Box sx={{ pt: 1.5 }}>
            <Segmented label="Board view" value={seg} onChange={setSeg} options={[{ key: 'games', label: 'All games' }, { key: 'mine', label: 'My bets' }]} />
          </Box>
        </Strip>
        <Strip label="Pill tabs (Feed, Board filters, profile filters)">
          <Box sx={{ pt: 1.5 }}>
            <PillTabs
              value={pill}
              onChange={setPill}
              tabs={[
                { key: 'live', label: 'Live', badge: 1 },
                { key: 'following', label: 'Following' },
                { key: 'ideas', label: 'Bet ideas' },
                { key: 'trending', label: 'Trending' },
              ]}
            />
          </Box>
        </Strip>
        <Strip label="Headline tabs (profile: Bets / Posts / Insights)">
          <HeadlineTabs value={head} onChange={setHead} tabs={[{ key: 'bets', label: 'Bets' }, { key: 'posts', label: 'Posts' }, { key: 'insights', label: 'Insights' }]} />
        </Strip>
      </Stack>
    );
  },
};

// ---- Overlays ------------------------------------------------------------------

const ravens = ideaById('i-ravens');
const teaser = ideaById('i-teaser');

export const AlertBanner: Story = {
  name: 'Alert banner (push-style)',
  render: () => (
    <Phone>
      <ToastBanner toast={{ id: 't', title: `Kostos called ${ideaTitle(ravens)}`, body: 'See the reasoning and current line.', ideaId: ravens.id }} onClose={fn()} onOpen={fn()} />
    </Phone>
  ),
};

export const HandoffSlip: Story = {
  name: 'Book hand-off · bet slip (DraftKings)',
  render: () => (
    <Phone>
      <HandoffSheet handoff={{ line: ravens.lines[0], selection: ideaTitle(ravens) }} onClose={fn()} />
    </Phone>
  ),
};

export const HandoffGame: Story = {
  name: 'Book hand-off · game page (teaser)',
  render: () => (
    <Phone>
      <HandoffSheet handoff={{ line: teaser.lines[0], selection: ideaTitle(teaser) }} onClose={fn()} />
    </Phone>
  ),
};

export const Welcome: Story = {
  name: 'Welcome sheet (first visit)',
  render: () => (
    <Phone>
      <WelcomeSheet initialOpen onStartLive={fn()} />
    </Phone>
  ),
};

export const WelcomeLive: Story = {
  name: 'Welcome sheet (signed in for real)',
  render: () => (
    <Phone>
      <WelcomeSheet initialOpen live onStartLive={fn()} />
    </Phone>
  ),
};

export const FeedbackClosed: Story = {
  name: 'Feedback · button',
  render: () => (
    <Phone>
      <FeedbackButton screenLabel="Feed" />
    </Phone>
  ),
};

export const FeedbackOpen: Story = {
  name: 'Feedback · sheet open',
  render: () => (
    <Phone>
      <FeedbackButton screenLabel="Bet idea · Ravens +3.5" initialOpen />
    </Phone>
  ),
};

/** Signed in for real: the note is saved for the owner (public.feedback) instead of the share sheet. */
export const FeedbackToAccount: Story = {
  name: 'Feedback · saved to the account',
  render: () => (
    <Phone>
      <FeedbackSheet open screenLabel="Bet idea · Ravens +3.5" onClose={fn()} onSend={async () => ({ ok: true })} initialMood="🙂" initialText="Love the timestamp links. Would want his teaser record too." />
    </Phone>
  ),
};

export const FeedbackSent: Story = {
  name: 'Feedback · sent',
  render: () => (
    <Phone>
      <FeedbackSheet open screenLabel="Feed" onClose={fn()} onSend={async () => ({ ok: true })} initialStatus={{ ok: true, text: 'Thanks! Sent to the ROAR team.' }} />
    </Phone>
  ),
};

export const FeedbackFails: Story = {
  name: 'Feedback · couldn’t send',
  render: () => (
    <Phone>
      <FeedbackSheet open screenLabel="Feed" onClose={fn()} onSend={async () => ({ ok: false, error: 'That’s a lot of feedback at once — try again in a few minutes.' })} initialText="One more thing…" initialStatus={{ ok: false, text: 'That’s a lot of feedback at once — try again in a few minutes.' }} />
    </Phone>
  ),
};

export const InstallIphone: Story = {
  name: 'Add to Home Screen · iPhone steps',
  render: () => (
    <Phone>
      <InstallSheet open platform="ios" onClose={fn()} />
    </Phone>
  ),
};

export const InstallChrome: Story = {
  name: 'Add to Home Screen · Chrome install button',
  render: () => (
    <Phone>
      <InstallSheet open platform="android" onClose={fn()} onInstall={async () => undefined} />
    </Phone>
  ),
};

/** A shared #/thread/take/<id> link, opened cold, while the take and its bet load. */
export const SharedLinkLoading: Story = {
  name: 'Shared link · loading',
  render: () => (
    <PhoneFrame>
      <MissingScreen title="Comments" loading onBack={fn()} />
    </PhoneFrame>
  ),
};

export const SharedTakeNotAvailable: Story = {
  name: 'Shared link · take on a bet still being checked',
  render: () => (
    <PhoneFrame>
      <MissingScreen title="Comments" headline="This take isn’t available" body="The bet it’s on is still being checked. It shows up here once it’s confirmed." onBack={fn()} />
    </PhoneFrame>
  ),
};

export const SharedTakeGone: Story = {
  name: 'Shared link · take gone (or private)',
  render: () => (
    <PhoneFrame>
      <MissingScreen title="Comments" body="This conversation isn’t here anymore, or it’s private to the person who posted it." onBack={fn()} />
    </PhoneFrame>
  ),
};
