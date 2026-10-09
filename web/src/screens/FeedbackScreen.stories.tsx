import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FeedbackScreen } from './FeedbackScreen';
import { screenMeta } from './storyData';
import { DEMO_FEEDBACK, demoFeedbackApi } from '../live/feedback';
import { NOW } from '../fixtures';

export default { title: 'Screens/Account/Feedback (owner)', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** The demo feedback API (sample notes in memory). The real one reads public.feedback, admins only. */
function Demo(seed: Parameters<typeof demoFeedbackApi>[0]) {
  const [api] = useState(() => demoFeedbackApi({ delayMs: 150, ...seed }));
  return <FeedbackScreen api={api} now={NOW} onBack={fn()} onOpenRoute={fn()} />;
}

export const List: Story = { name: 'Notes from friends', render: () => <Demo items={DEMO_FEEDBACK} /> };
export const Empty: Story = { name: 'Nothing yet', render: () => <Demo items={[]} /> };
export const NotAdmin: Story = { name: 'Not an admin · not available', render: () => <Demo admin={false} /> };
export const LoadFails: Story = { name: 'Couldn’t load', render: () => <Demo fail="Couldn’t reach the server. Check your connection." /> };
