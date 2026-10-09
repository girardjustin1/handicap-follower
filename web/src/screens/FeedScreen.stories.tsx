import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FeedScreen } from './FeedScreen';
import { LIVE_NOW, NOW, feed, liveFeed } from '../fixtures';
import { feedData, screenMeta } from './storyData';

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
export const FeedNotFollowing: Story = {
  name: 'Not following anyone',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} following={[]} />,
};
