import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CappersRecordConcept, type RecordStyle } from './CappersRecordConcept';
import type { BetIdea } from '../../domain/types';
import { handicappers, ideas } from '../../fixtures';
import { screenMeta } from '../../screens/storyData';

export default {
  title: 'Explorations/Record on the Cappers row (Oct 14)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 14 (commit a200412): three ways to show each capper’s won-lost-push record on a row of the Cappers list. ' +
          'A (inline) shipped the same day in 0.25.0; the commit that shipped it (8c22df4) says “B and C dropped”. ' +
          'What shipped is under Screens/Cappers/Cappers. SAMPLE results: the fixtures’ calls are mostly ungraded, so results are spread so each capper shows a different record. ' +
          'The list is today’s fixture cappers, more than there were on Oct 14.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

// SAMPLE results (the fixtures' calls are mostly ungraded), spread so each capper shows a different record.
const RESULTS: BetIdea['result'][] = ['won', 'lost', 'won', 'lost', 'lost', 'push', 'won', 'pending'];
const graded = ideas.map((i, k) => ({ ...i, result: RESULTS[(k * 3 + i.handicapperId.length) % RESULTS.length] }));
const design = (recordStyle: RecordStyle): Story => ({
  render: () => <CappersRecordConcept handicappers={handicappers} ideas={graded} following={['kostos', 'abebefe', 'allin', 'codybrown']} recordStyle={recordStyle} onToggleFollow={fn()} onOpen={fn()} />,
});
/** The record leads the stats line under the name. Shipped in 0.25.0. */
export const AInline: Story = { ...design('inline'), name: 'A · Inline, leading the stats line (shipped)' };
/** The record and win rate sit under the Follow button. Did not ship. */
export const BPillUnderFollow: Story = { ...design('pill'), name: 'B · Pill under the Follow button' };
/** Losses left in red, wins right in green, as on the profile. Did not ship. */
export const CSplitBar: Story = { ...design('bar'), name: 'C · Split bar (as on the profile)' };
