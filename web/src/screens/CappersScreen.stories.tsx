import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CappersScreen } from './CappersScreen';
import type { BetIdea } from '../domain/types';
import { handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';
import { streakIdeas } from '../fixtures/streaks';
import { LIST_NOW, listIdeas } from '../fixtures/capperList';

export default { title: 'Screens/Cappers/Cappers', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Cappers: Story = {
  name: 'Following Nick',
  render: () => <CappersScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggleFollow={fn()} onOpen={fn()} />,
};
export const CappersNone: Story = {
  name: 'Following nobody',
  render: () => <CappersScreen handicappers={handicappers} ideas={ideas} following={[]} onToggleFollow={fn()} onOpen={fn()} />,
};

// Each row's record ("2-2 (50%)") once a capper has graded bets. SAMPLE results: the fixtures'
// calls are mostly ungraded, so these are spread so each capper shows a different record.
const RESULTS: BetIdea['result'][] = ['won', 'lost', 'won', 'lost', 'lost', 'push', 'won', 'pending'];
const graded = ideas.map((i, k) => ({ ...i, result: RESULTS[(k * 3 + i.handicapperId.length) % RESULTS.length] }));
export const CappersRecords: Story = {
  name: 'With records (sample results)',
  render: () => <CappersScreen handicappers={handicappers} ideas={graded} following={['kostos', 'abebefe', 'allin', 'codybrown']} onToggleFollow={fn()} onOpen={fn()} />,
};

// Each capper's last 10 (SAMPLE streaks, fixtures/streaks.ts): Nick 🔥 W5 · 8-2, Femi 7-3 (no
// streak: lost the latest), Cody 🔥 W4, All In cold (L4), Ken nothing graded, Cowherd W1.
export const CappersStreaks: Story = {
  name: 'Streaks · last 10 (sample)',
  render: () => <CappersScreen handicappers={handicappers} ideas={streakIdeas} following={['kostos', 'abebefe', 'allin', 'codybrown']} onToggleFollow={fn()} onOpen={fn()} />,
};

// Sort & filter, design exploration: every capper with SAMPLE records (fixtures/capperList.ts).
const list = (listStyle: 'chips' | 'tabs' | 'board', name: string, extra: Partial<Parameters<typeof CappersScreen>[0]> = {}): Story => ({
  name,
  render: () => <CappersScreen handicappers={handicappers} ideas={listIdeas} now={LIST_NOW} following={['kostos', 'abebefe', 'allin', 'codybrown', 'hedginghenry']} listStyle={listStyle} onToggleFollow={fn()} onOpen={fn()} {...extra} />,
});
export const SortChips = list('chips', 'Sort & filter · A chips');
export const SortChipsSheet = list('chips', 'Sort & filter · A chips · sort sheet open', { initialSheet: 'sort' });
export const SortTabs = list('tabs', 'Sort & filter · B tabs + filter sheet');
export const SortTabsFilter = list('tabs', 'Sort & filter · B filter sheet open (NBA, 10+ bets)', { initialSheet: 'filter', initialFilter: { following: 'all', sports: ['NBA'], source: 'any', streakOnly: false, minGraded: true } });
export const SortBoard = list('board', 'Sort & filter · C leaderboard (Win %)', { initialSort: 'winPct' });
export const SortBoardNba = list('board', 'Sort & filter · C leaderboard · NBA, last 10', { initialSort: 'last10', initialFilter: { following: 'all', sports: ['NBA'], source: 'any', streakOnly: false, minGraded: false } });
