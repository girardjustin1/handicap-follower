import type { Meta, StoryObj } from '@storybook/react-vite';
import * as Board from '../screens/BoardScreen.stories';
import * as Game from '../screens/GameScreen.stories';
import { flowMeta } from './flowMeta';

export default {
  title: 'Flows/Watch a game',
  ...flowMeta('From the Board, open a game: before kickoff it shows the bets on it and the line now; during the game every followed bet is tracked play by play; at the final whistle each bet is graded. Pre-game is BAL @ ATL; live and final are TB @ DAL. Scores, plays and line history are real TheRundown data.', [
    'Board',
    'Game · pre-game',
    'Game · live (replaying real plays)',
    'Game · final, bets graded',
  ]),
  // Literal so Storybook's indexer sees it: gives each flow a Docs page listing its steps.
  tags: ['autodocs'],
} satisfies Meta;
type Story = StoryObj;

export const OpenBoard: Story = { ...Board.Board, name: '1 · Board' };
export const Pregame: Story = { ...Game.GamePregame, name: '2 · Game · pre-game' };
export const Live: Story = { ...Game.GameLive, name: '3 · Game · live (replaying real plays)' };
export const Final: Story = { ...Game.GameFinal, name: '4 · Game · final, bets graded' };
