import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ProfileScreen } from './ProfileScreen';
import { NOW, handicappers, ideas, moments } from '../fixtures';
import { episodes, femi, nick, screenMeta, videoAtEp } from './storyData';

const allIn = handicappers.find((h) => h.id === 'allin')!;

export default { title: 'Screens/Cappers/Profile', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const profile = (h = nick, tab: 'bets' | 'posts' | 'insights' = 'bets', collapsed = false, isFollowing = true) => () => (
  <ProfileScreen
    handicapper={h}
    ideas={[...ideas]}
    moments={moments}
    episodes={episodes}
    videoAt={videoAtEp}
    now={NOW}
    initialTab={tab}
    collapsed={collapsed}
    isFollowing={isFollowing}
    onBack={fn()}
    onFollow={fn()}
    onOpenIdea={fn()}
  />
);

export const ProfileTop: Story = { name: 'Nick (top of profile)', render: profile(nick, 'bets', false, false) };
export const ProfileFollowed: Story = { name: 'Nick (just followed)', render: profile(nick, 'bets', false, true) };
export const ProfileBets: Story = { name: 'Nick · Bets', render: profile(nick, 'bets', true) };
export const ProfilePosts: Story = { name: 'Nick · Posts', render: profile(nick, 'posts', true) };
export const ProfileInsights: Story = { name: 'Nick · Insights', render: profile(nick, 'insights', true) };
export const ProfileFemi: Story = { name: 'Femi (X only, sample)', render: profile(femi, 'bets', false) };
export const ProfileAllIn: Story = { name: 'All In Sports (YouTube, no sample bets yet)', render: profile(allIn, 'bets', false) };
