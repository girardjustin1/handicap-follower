import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SortFilterConcept, type ListStyle } from './SortFilterConcept';
import { handicappers } from '../../fixtures';
import { LIST_NOW, listIdeas } from '../../fixtures/capperList';
import { screenMeta } from '../../screens/storyData';

export default {
  title: 'Explorations/Sort & filter (Oct 20)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 20 (commit 8aebf03): three ways to sort and filter the Cappers list: A a row of chips, B tabs with a filter sheet, C a leaderboard. ' +
          'A shipped in 0.30.0; the commit that shipped it (fb7af98) says “B and C removed”. What shipped, and what the chip row has grown into since, is Screens/Cappers/Cappers › Sort & filter. ' +
          'Every story is interactive. SAMPLE records for every capper (fixtures/capperList.ts). ' +
          'The rows under the controls use today’s streak stream, and “Coldest” (added in 0.41.0) is left out of the sorts, as on Oct 20.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const list = (listStyle: ListStyle, extra: Partial<Parameters<typeof SortFilterConcept>[0]> = {}): Story => ({
  render: () => <SortFilterConcept handicappers={handicappers} ideas={listIdeas} now={LIST_NOW} following={['kostos', 'abebefe', 'allin', 'codybrown', 'hedginghenry']} listStyle={listStyle} onToggleFollow={fn()} onOpen={fn()} {...extra} />,
});
/** One row of chips: Sort ▾ first, then Following, On a streak and the sports. Shipped in 0.30.0. */
export const AChips: Story = { ...list('chips'), name: 'A · Chips (shipped)' };
export const AChipsSortSheet: Story = { ...list('chips', { initialSheet: 'sort' }), name: 'A · Chips · sort sheet open' };
/** All / Following / 🔥 Hot tabs, with Sort and Filter buttons under them. Did not ship. */
export const BTabs: Story = { ...list('tabs'), name: 'B · Tabs + filter sheet' };
export const BTabsFilterSheet: Story = { ...list('tabs', { initialSheet: 'filter', initialFilter: { following: 'all', sports: ['NBA'], source: 'any', streakOnly: false, minGraded: true } }), name: 'B · Filter sheet open (NBA, 10+ bets)' };
/** The sorts as big tabs, a rank number on every row, sports as chips. Did not ship. */
export const CLeaderboard: Story = { ...list('board', { initialSort: 'winPct' }), name: 'C · Leaderboard (Win %)' };
export const CLeaderboardNba: Story = { ...list('board', { initialSort: 'last10', initialFilter: { following: 'all', sports: ['NBA'], source: 'any', streakOnly: false, minGraded: false } }), name: 'C · Leaderboard · NBA, last 10' };
