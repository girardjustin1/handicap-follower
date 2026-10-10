import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FeedScreen } from './FeedScreen';
import { LIVE_NOW, NOW, feed, liveFeed } from '../fixtures';
import { feedData, screenMeta } from './storyData';
import { PARLAY_NOW } from '../fixtures/parlays';

export default { title: 'Screens/Feed/Feed', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const FeedFollowing: Story = {
  name: 'Following',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} onOpenIdea={fn()} onOpenHandicapper={fn()} onOpenThread={fn()} onSearch={fn()} onNavigate={fn()} />,
};
export const FeedLive: Story = {
  name: 'Live (mid-show)',
  render: () => <FeedScreen {...feedData} items={liveFeed} now={LIVE_NOW} initialTab="live" onOpenIdea={fn()} />,
};
export const FeedNobodyLive: Story = {
  name: 'Live (nobody live)',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} initialTab="live" />,
};
export const FeedBetIdeas: Story = {
  name: 'Bet ideas',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} initialTab="ideas" onOpenIdea={fn()} />,
};
export const FeedTrending: Story = {
  name: 'Trending',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} initialTab="trending" onOpenIdea={fn()} />,
};
/** Following Cody Brown: his real 3-leg parlay as one card, leg chips and Show legs (Saturday Oct 10). */
export const FeedParlay: Story = {
  name: 'Following · a parlay',
  render: () => <FeedScreen {...feedData} items={feed} now={PARLAY_NOW} following={['kostos', 'abebefe', 'codybrown']} />,
};

export const FeedNotFollowing: Story = {
  name: 'Not following anyone',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} following={[]} />,
};

// Sunday Oct 11, 2 PM ET: Thursday's TB @ DAL calls are over, so they drop out of Following,
// Bet ideas and Trending (they stay on profiles and in My bets).
const SUNDAY = new Date('2026-10-11T18:00:00Z').getTime();
// A week later every sample game is over: nothing open.
const NEXT_WEEK = new Date('2026-10-20T18:00:00Z').getTime();
export const FeedFollowingSunday: Story = {
  name: 'Following · Sunday (graded calls drop out)',
  render: () => <FeedScreen {...feedData} items={feed} now={SUNDAY} onOpenIdea={fn()} />,
};
export const FeedBetIdeasSunday: Story = {
  name: 'Bet ideas · Sunday',
  render: () => <FeedScreen {...feedData} items={feed} now={SUNDAY} initialTab="ideas" onOpenIdea={fn()} />,
};
export const FeedTrendingSunday: Story = {
  name: 'Trending · Sunday (open calls by engagement)',
  render: () => <FeedScreen {...feedData} items={feed} now={SUNDAY} initialTab="trending" onOpenIdea={fn()} />,
};
export const FeedNoOpenCalls: Story = {
  name: 'Bet ideas · no open calls',
  render: () => <FeedScreen {...feedData} items={feed} now={NEXT_WEEK} initialTab="ideas" />,
};

export const FeedRefreshing: Story = {
  name: 'Following · pull to refresh (refreshing)',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} onOpenIdea={fn()} onRefresh={fn()} refreshing />,
};
