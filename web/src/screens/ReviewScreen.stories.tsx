import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, userEvent, within } from 'storybook/test';
import { ReviewScreen } from './ReviewScreen';
import { screenMeta } from './storyData';
import { handicappers } from '../fixtures';
import type { RejectReason } from '../domain/rejectReasons';
import { sampleReviewReport } from '../fixtures/reviewReport';
import { demoItem, demoReviewApi, DEMO_REVIEW_IDS, type DemoReviewSeed, type ReviewFilters } from '../live/review';

export default { title: 'Screens/Account/Review queue', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** The demo review API (fixtures, in memory): Confirm, Fix, Reject and Undo really work here. */
function Demo({ seed, first, editing, rejecting, reason, filters, report, reportOpen }: { seed?: DemoReviewSeed; first?: string; editing?: boolean; rejecting?: boolean; reason?: RejectReason; filters?: ReviewFilters; report?: boolean; reportOpen?: boolean }) {
  const [api] = useState(() => {
    const ids = first ? [first, ...DEMO_REVIEW_IDS.filter((x) => x !== first)] : [...DEMO_REVIEW_IDS];
    return demoReviewApi({ items: ids.map(demoItem), delayMs: 150, report: report ? sampleReviewReport : null, ...seed });
  });
  return <ReviewScreen api={api} handicappers={handicappers} onBack={fn()} initialEditing={editing} initialRejecting={rejecting} initialRejectReason={reason} initialFilters={filters} initialReportOpen={reportOpen} />;
}

export const Idea: Story = { name: 'A guest bet with a price', render: () => <Demo first="i-sea" /> };
export const Lean: Story = { name: 'A lean (opinion, not a bet)', render: () => <Demo first="i-dallas-lean" /> };
export const Teaser: Story = { name: 'A teaser (two legs)', render: () => <Demo first="i-teaser" /> };
export const Ambiguous: Story = { name: 'Ambiguous match (anytime vs first TD)', render: () => <Demo first="i-tucker" /> };
export const Unmatched: Story = { name: 'No game found', render: () => <Demo first="i-oregon-lean" /> };
export const Editing: Story = { name: 'Fix · editing', render: () => <Demo first="i-sea" editing /> };
export const EditingTeaser: Story = { name: 'Fix · editing a teaser', render: () => <Demo first="i-teaser" editing /> };
export const Rejecting: Story = { name: 'Reject · why? (no reason yet)', render: () => <Demo first="i-oregon-lean" rejecting /> };
export const RejectingPlayed: Story = { name: 'Reject · Already played picked', render: () => <Demo first="i-sea" rejecting reason="played" /> };
export const Filtered: Story = { name: 'Filtered · ambiguous only', render: () => <Demo filters={{ match: 'ambiguous' }} /> };
export const SaveFails: Story = {
  name: 'A save that fails',
  render: () => <Demo first="i-sea" seed={{ failWith: 'Couldn’t reach the server: Failed to fetch' }} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole('button', { name: 'Confirm' }));
    await c.findByText('Couldn’t reach the server: Failed to fetch');
  },
};
export const Empty: Story = { name: 'Empty · all caught up', render: () => <Demo seed={{ items: [] }} /> };
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ hang: true }} /> };
export const NotAdmin: Story = { name: 'Not an admin · Not available', render: () => <Demo seed={{ admin: false }} /> };
export const WithReport: Story = { name: 'Last week’s report · row (sample)', render: () => <Demo first="i-sea" report /> };
export const ReportOpen: Story = { name: 'Last week’s report · open (sample)', render: () => <Demo first="i-sea" report reportOpen /> };
