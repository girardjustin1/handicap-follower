import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CappersScreen } from './CappersScreen';
import { NO_FILTER } from '../domain/capperList';
import type { BetIdea } from '../domain/types';
import { handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';
import { streakIdeas } from '../fixtures/streaks';
import { LIST_NOW, listIdeas, openIdeas } from '../fixtures/capperList';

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

// Sort & filter (SAMPLE records for every capper, fixtures/capperList.ts).
const list = (name: string, extra: Partial<Parameters<typeof CappersScreen>[0]> = {}): Story => ({
  name,
  render: () => <CappersScreen handicappers={handicappers} ideas={listIdeas} now={LIST_NOW} following={['kostos', 'abebefe', 'allin', 'codybrown', 'hedginghenry']} onToggleFollow={fn()} onOpen={fn()} {...extra} />,
});
export const SortHottest = list('Sort & filter · Hottest (default)');
export const SortSheetOpen = list('Sort & filter · Sort sheet', { initialSortOpen: true });
export const SortNbaLast10 = list('Sort & filter · NBA, Last 10', { initialSort: 'last10', initialFilter: { following: 'all', sports: ['NBA'], source: 'any', streakOnly: false, minGraded: false } });
export const SortFollowingStreak = list('Sort & filter · Following + On a streak', { initialFilter: { following: 'following', sports: [], source: 'any', streakOnly: true, minGraded: false } });
export const SortNoMatch = list('Sort & filter · nothing matches', { initialFilter: { following: 'following', sports: ['NHL'], source: 'any', streakOnly: true, minGraded: false } });

// Open bets: cappers with a bet you can still make (pending, game not started). SAMPLE open picks
// on top of the sort fixtures (fixtures/capperList.ts openIdeas); Hold The Phone's is underway.
const open = (name: string, extra: Partial<Parameters<typeof CappersScreen>[0]> = {}): Story => ({
  name,
  render: () => <CappersScreen handicappers={handicappers} ideas={openIdeas} now={LIST_NOW} following={['kostos', 'abebefe', 'allin', 'codybrown', 'hedginghenry']} onToggleFollow={fn()} onOpen={fn()} {...extra} />,
});
export const OpenBetsList = open('Open bets · on the cards (Hottest)');
export const OpenBetsOnly = open('Open bets · filter on', { initialFilter: { ...NO_FILTER, openOnly: true } });
export const OpenBetsStreak = open('Open bets · On a streak + Open bets', { initialFilter: { ...NO_FILTER, streakOnly: true, openOnly: true } });
