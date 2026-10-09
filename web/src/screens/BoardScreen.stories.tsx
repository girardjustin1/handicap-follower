import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BoardScreen } from './BoardScreen';
import { feedIdFor, gradedSamples, handicappers, ideaById, ideas } from '../fixtures';
import { screenMeta } from './storyData';
import { realConfirmed } from '../live/sampleData';
import { sampleGameRows } from '../live/sampleGames';
import { liveChip, rowFor } from '../live/games';

export default { title: 'Screens/Board/Board', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const tailed = [ideaById('i-teaser'), ideaById('i-ravens'), ideaById('i-ferguson'), ...gradedSamples];
const board = (view: 'games' | 'mine', mine = tailed) => () => (
  <BoardScreen ideas={ideas} tailed={mine} view={view} handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={(g) => !!feedIdFor(g)} onNavigate={fn()} />
);

export const Board: Story = { name: 'All games', render: board('games') };
export const BoardMyBets: Story = { name: 'My bets (tailing 3, 2 settled)', render: board('mine') };
export const BoardMyBetsEmpty: Story = { name: 'My bets (none yet)', render: board('mine', []) };

/** Real games from the recorded snapshot: full names shortened to fit, upcoming first, then earlier games with grades. */
export const BoardReal: Story = {
  name: 'All games · real data',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T16:00:00Z')} />
  ),
};

/** Live scores on the Board: TB @ DAL final from the `games` rows the engine wrote. */
export const BoardRealLive: Story = {
  name: 'All games · real data · live scores',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T02:00:00Z')}
      statusOf={(g) => liveChip(rowFor(g, sampleGameRows))} />
  ),
};
/** A game in progress on the Board (the TB @ DAL row as it read at halftime). */
export const BoardLiveGame: Story = {
  name: 'All games · real data · a game in progress',
  render: () => (
    <BoardScreen ideas={realConfirmed} view="games" handicappers={handicappers} onOpenIdea={fn()} onOpenGame={fn()} hasGame={() => true} onNavigate={fn()} now={Date.parse('2026-10-09T01:40:00Z')}
      statusOf={(g) => liveChip(rowFor(g, sampleGameRows.map((r) => (r.away_abbr === 'TB' ? { ...r, status: 'STATUS_HALFTIME', score_away: 7, score_home: 10, period: 2, clock: '0:00' } : r))))} />
  ),
};
