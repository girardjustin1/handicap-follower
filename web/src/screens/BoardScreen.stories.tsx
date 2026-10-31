import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { BoardScreen } from './BoardScreen';
import { feedIdFor, gradedSamples, handicappers, ideaById, ideas } from '../fixtures';
import { screenMeta } from './storyData';
import { realConfirmed } from '../live/sampleData';
import { sampleGameRows } from '../live/sampleGames';
import { liveChip, rowFor } from '../live/games';

export default { title: 'Screens/Board/Board', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const tailed = [ideaById('i-teaser'), ideaById('i-ravens'), ideaById('i-ferguson'), ...gradedSamples];
// Sunday Oct 11, 2 PM ET: Thursday's TB @ DAL is final, HOU @ TEN is on, the night games are to come.
const SUNDAY = new Date('2026-10-11T18:00:00Z').getTime();
const board = (view: 'games' | 'mine', mine = tailed, status?: 'upcoming' | 'live' | 'final') => () => (
  <BoardScreen ideas={ideas} tailed={mine} view={view} handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} now={SUNDAY} initialStatus={status} />
);

export const Board: Story = { name: 'All games · opens on Live while games are on', render: board('games') };
export const BoardUpcoming: Story = { name: 'All games · Upcoming', render: board('games', tailed, 'upcoming') };
const NOTHING_ON = new Date('2026-10-11T08:00:00Z').getTime();
export const BoardNothingLive: Story = {
  name: 'All games · nothing on: Live stays first, opens on Upcoming',
  render: () => <BoardScreen ideas={ideas} tailed={tailed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} now={NOTHING_ON} />,
};
export const BoardLive: Story = { name: 'All games · Live (games on now)', render: board('games', tailed, 'live') };
export const BoardFinal: Story = { name: 'All games · Final (graded)', render: board('games', tailed, 'final') };
export const BoardMyBets: Story = { name: 'My bets (tailing 3, 2 settled)', render: board('mine') };
export const BoardMyBetsEmpty: Story = { name: 'My bets (none yet)', render: board('mine', []) };

/** Real games from the recorded snapshot: full names shortened to fit, upcoming first, then earlier games with grades. */
export const BoardReal: Story = {
  name: 'All games · real data',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T16:00:00Z')} />
  ),
};
export const BoardRefreshing: Story = {
  name: 'All games · pull to refresh (refreshing)',
  render: () => <BoardScreen ideas={ideas} tailed={tailed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} onRefresh={fn()} refreshing />,
};

/** Live scores on the Board: TB @ DAL final from the `games` rows the engine wrote. */
export const BoardRealLive: Story = {
  name: 'All games · real data · Final pill with the engine’s final score',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T02:00:00Z')} initialStatus="final"
      scoreOf={(g) => liveChip(rowFor(g, sampleGameRows))} />
  ),
};
/** A game in progress on the Board (the TB @ DAL row as it read at halftime). */
export const BoardLiveGame: Story = {
  name: 'All games · real data · Live pill with the live score',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T01:40:00Z')} initialStatus="live"
      scoreOf={(g) => liveChip(rowFor(g, sampleGameRows.map((r) => (r.away_abbr === 'TB' ? { ...r, status: 'STATUS_HALFTIME', score_away: 7, score_home: 10, period: 2, clock: '0:00' } : r))))} />
  ),
};

// Guard: the page never slides sideways, even with very long pick names (SAMPLE titles).
const LONG = ideas.map((i) => ({ ...i, legs: i.legs.map((l) => ({ ...l, selection: `${l.selection} Alternate Receiving Yards Ladder Over 74.5 (75+) First Half` })) }));
export const BoardLongNames: Story = {
  name: 'All games · very long pick names (no sideways scroll)',
  render: () => <BoardScreen ideas={LONG} tailed={tailed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} />,
  play: async ({ canvasElement }) => {
    const scrollers = [...canvasElement.querySelectorAll<HTMLElement>('*')].filter((e) => getComputedStyle(e).overflowY === 'auto');
    const page = scrollers.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    await expect(getComputedStyle(page).overflowX).toBe('hidden');
  },
};

// Filters like the Cappers list (owner, 2026-10-31): Status ▾ · ★ Following · Bet type ▾ · sports.
// SAMPLE: following Nick Kostos and Cody Brown; Following off shows everyone, with + Follow.
const FOLLOWING = ['kostos', 'codybrown'];
const filtered = (extra: Partial<Parameters<typeof BoardScreen>[0]> = {}) => () => (
  <BoardScreen ideas={ideas} following={FOLLOWING} onFollow={fn()} tailed={tailed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} now={SUNDAY} initialStatus="upcoming" {...extra} />
);
export const FiltersFollowing: Story = { name: 'Filters · ★ Following on (default)', render: filtered() };
export const FiltersEveryone: Story = { name: 'Filters · Following off: everyone, with + Follow', render: filtered({ initialFollowingOnly: false }) };
export const FiltersStatusSheet: Story = { name: 'Filters · Games sheet (Live / Upcoming / Final)', render: filtered({ initialSheet: 'status' }) };
export const FiltersBetTypeSheet: Story = { name: 'Filters · Bet type sheet', render: filtered({ initialSheet: 'types' }) };
export const FiltersEveryoneProps: Story = { name: 'Filters · everyone + Props only', render: filtered({ initialFollowingOnly: false, initialTypes: ['props'] }) };
export const FiltersNothing: Story = { name: 'Filters · nothing matches (Clear filters)', render: filtered({ initialTypes: ['teasers'], initialSports: ['MLB'] }) };
export const FiltersFollowsNone: Story = {
  name: 'Filters · following nobody: everyone, with Find cappers',
  render: filtered({ following: [], followsNone: true, onFindCappers: fn() }),
};
