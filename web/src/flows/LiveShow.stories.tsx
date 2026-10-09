import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Feed from '../screens/FeedScreen.stories';
import * as Thread from '../screens/ThreadScreen.stories';
import * as Idea from '../screens/BetIdeaScreen.stories';
import { flowMeta } from './flowMeta';

export default {
  title: 'Flows/Live show',
  ...flowMeta('While a show is on air, the Live tab transcribes it as it airs. Open a moment the moment it lands, then the bet idea pulled from it. Transcript and timestamps are real (Oct 8 episode).', [
    'Live tab, mid-show',
    'A moment as it airs',
    'The bet idea it named',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const LiveTab: Story = { ...Feed.FeedLive, name: '1 · Live tab, mid-show' };
export const Moment: Story = { ...Thread.ThreadMomentLive, name: '2 · A moment as it airs' };
export const IdeaFromMoment: Story = { ...Idea.IdeaLive, name: '3 · The bet idea it named' };
