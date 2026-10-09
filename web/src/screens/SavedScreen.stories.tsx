import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SavedScreen, type SavedEntry, type SavedFilter } from './SavedScreen';
import { NOW, gameFeeds, handicappers, ideas, moments } from '../fixtures';
import { screenMeta } from './storyData';
import { realIdea } from '../live/sampleData';
import { gameKey } from '../domain/derive';
import type { Game } from '../domain/types';

export default { title: 'Screens/Account/Saved', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** A bit of everything, newest first. */
const SAVED: SavedEntry[] = [
  { kind: 'idea', id: 'i-ravens', savedAt: '2026-10-08T14:08:00Z' },
  { kind: 'capper', id: 'kostos', savedAt: '2026-10-08T14:05:00Z' },
  { kind: 'moment', id: 'm-props', savedAt: '2026-10-08T13:50:00Z' },
  { kind: 'game', id: 'bal-atl-2026-10-11', savedAt: '2026-10-08T13:40:00Z' },
  { kind: 'idea', id: 'i-teaser', savedAt: '2026-10-08T13:20:00Z' },
  { kind: 'game', id: 'tb-dal-2026-10-08', savedAt: '2026-10-08T13:00:00Z' },
  { kind: 'moment', id: 'm-ravens', savedAt: '2026-10-08T12:30:00Z' },
  { kind: 'capper', id: 'abebefe', savedAt: '2026-10-08T12:00:00Z' },
];

/** The screen with its own list, so unhearting (and Undo) work in Storybook. */
function Saved({ start = SAVED, filter, removed, realGames, note }: { start?: SavedEntry[]; filter?: SavedFilter; removed?: SavedEntry; realGames?: Record<string, Game>; note?: string }) {
  const [items, setItems] = useState(start);
  return (
    <SavedScreen
      items={items}
      ideas={ideas}
      moments={moments}
      handicappers={handicappers}
      games={gameFeeds}
      realGames={realGames}
      note={note}
      now={NOW}
      initialFilter={filter}
      initialRemoved={removed}
      onBack={fn()}
      onOpen={fn()}
      onUnsave={(e) => setItems((l) => l.filter((x) => !(x.kind === e.kind && x.id === e.id)))}
      onRestore={(e) => setItems((l) => [...l, e])}
    />
  );
}

export const All: Story = {
  name: 'All',
  render: () => <Saved />,
  parameters: {
    docs: {
      description: {
        story:
          'Everything you hearted, newest first, opened from Account › Saved. Signed in for real, it all follows your account: bets, moments and games in the Supabase saves table, handicappers as your Favorites. Hearts toggle here in memory.',
      },
    },
  },
};
export const Bets: Story = { name: 'Bets', render: () => <Saved filter="idea" /> };
export const Moments: Story = { name: 'Moments', render: () => <Saved filter="moment" /> };
export const Games: Story = { name: 'Games', render: () => <Saved filter="game" /> };
export const Handicappers: Story = { name: 'Handicappers', render: () => <Saved filter="capper" /> };
export const NoneInFilter: Story = {
  name: 'Filter with nothing in it',
  render: () => <Saved start={SAVED.filter((e) => e.kind !== 'game')} filter="game" />,
};
export const Empty: Story = { name: 'Empty', render: () => <Saved start={[]} /> };
export const AfterUnhearting: Story = {
  name: 'After unhearting (Undo)',
  render: () => <Saved start={SAVED.filter((e) => e.id !== 'i-ravens')} removed={SAVED[0]} />,
};

/** A real game with no score page (teams and kickoff only), hearted from its game page. */
const eagles = realIdea('9feff9e2').legs[0].game;
const EAGLES_KEY = gameKey(eagles);

export const SyncedToAccount: Story = {
  name: 'Signed in · saved to your account (with a real game)',
  render: () => (
    <Saved
      start={[{ kind: 'game', id: EAGLES_KEY, savedAt: '2026-10-08T14:09:00Z' }, ...SAVED]}
      realGames={{ [EAGLES_KEY]: eagles }}
      note="Saved to your account — the same list on every device you sign in on."
    />
  ),
};
