import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import { BottomNav, FeedTopBar, HeadlineTabs, PhoneFrame, PillTabs, ProfileTopBar, type NavKey } from './chrome';
import { ToastBanner, HandoffSheet } from '../prototype/overlays';
import { FeedbackButton, WelcomeSheet } from '../prototype/Welcome';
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

const TABS: NavKey[] = ['feed', 'board', 'cappers', 'inbox', 'bets'];

export const BottomNavAllTabs: Story = {
  name: 'Bottom nav · each tab selected',
  render: () => (
    <Stack spacing={0}>
      {TABS.map((t) => (
        <Strip key={t} label={`${t} selected`}>
          <BottomNav value={t} onChange={fn()} />
        </Strip>
      ))}
    </Stack>
  ),
};

export const BottomNavUnread: Story = {
  name: 'Bottom nav · unread alerts',
  render: () => (
    <Strip label="red dot on Inbox when there are unread alerts">
      <BottomNav value="feed" inbox={3} onChange={fn()} />
    </Strip>
  ),
};

export const BottomNavInteractive: Story = {
  name: 'Bottom nav · interactive',
  render: function Render() {
    const [tab, setTab] = useState<NavKey>('feed');
    return (
      <Strip label={`tap a tab — now: ${tab}`}>
        <BottomNav value={tab} onChange={setTab} inbox={1} />
      </Strip>
    );
  },
};

// ---- Top bars ----------------------------------------------------------------

export const TopBars: Story = {
  name: 'Top bars',
  render: () => (
    <Stack>
      <Strip label="Tab screens (Feed, Board, Cappers, Inbox) — search opens Search">
        <FeedTopBar onSearch={fn()} onEngine={fn()} />
      </Strip>
      <Strip label="Pushed screens with a title (Bet idea, Comments)">
        <ProfileTopBar subtitle="Comments" onBack={fn()} />
      </Strip>
      <Strip label="Profile after scrolling past the header">
        <ProfileTopBar person={handicappers[0]} subtitle={handicappers[0].tagline} onBack={fn()} />
      </Strip>
    </Stack>
  ),
};

export const Tabs: Story = {
  name: 'Tabs · pills and headlines',
  render: function Render() {
    const [pill, setPill] = useState('following');
    const [head, setHead] = useState('bets');
    return (
      <Stack>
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
                { key: 'saved', label: 'Saved' },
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
      <ToastBanner toast={{ id: 't', title: 'Nick Kostos named a bet', body: ideaTitle(ravens), ideaId: ravens.id }} onClose={fn()} onOpen={fn()} />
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
