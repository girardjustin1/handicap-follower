import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { GameSignalsScreen, ProfileLeansScreen, SignalsScreen } from './SignalsConcept';
import { SIGNALS, SIGNALS_NOW } from './signalsData';
import { handicappers } from '../../fixtures';
import { screenMeta } from '../../screens/storyData';

export default {
  title: 'Explorations/Signals (Oct 20)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 20 (commit 8985f6c on the local branch signals-mockup; never merged, so nothing here shipped). ' +
          'What the shows say besides their picks — injury and starter news, weather, games they pass on, fade spots, public money — each tied to its game, ' +
          'with how the spread has moved since it was said and the markets it points at. Research leads, not picks. ' +
          'SAMPLE data (signalsData.ts): quotes in the first five are real transcript lines; the games, times and line moves are invented. ' +
          'In the real feature the engine extracts the signals with the picks and computes the line move from stored line snapshots.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

export const List: Story = { name: 'Signals · all (research list)', render: () => <SignalsScreen signals={SIGNALS} handicappers={handicappers} now={SIGNALS_NOW} onOpenGame={fn()} /> };
export const Starters: Story = { name: 'Signals · Starters', render: () => <SignalsScreen signals={SIGNALS} handicappers={handicappers} now={SIGNALS_NOW} initialFilter="starter" onOpenGame={fn()} /> };
export const Avoided: Story = { name: 'Signals · Avoided games', render: () => <SignalsScreen signals={SIGNALS} handicappers={handicappers} now={SIGNALS_NOW} initialFilter="avoided" onOpenGame={fn()} /> };
const bal = SIGNALS[0].game;
export const OnGame: Story = {
  name: 'Game page · Signals above the bets',
  render: () => <GameSignalsScreen game={bal} signals={SIGNALS.filter((s) => s.game.homeAbbr === bal.homeAbbr && s.game.awayAbbr === bal.awayAbbr)} ideas={[]} handicappers={handicappers} />,
};
export const Leans: Story = { name: 'Profile · picks vs leans record', render: () => <ProfileLeansScreen h={handicappers.find((h) => h.id === 'kostos')!} /> };
