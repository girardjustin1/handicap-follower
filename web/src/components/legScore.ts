/**
 * The live score for a game, for the parlay card's per-leg status. App provides it from the
 * engine's `games` rows (live/games.ts `liveChip`) on live data; stories pass sample scores.
 * Without a provider, a leg's status comes from its result and the clock only.
 */
import { createContext, useContext } from 'react';
import type { ScoreOf } from '../domain/parlay';

export const LegScoreContext = createContext<ScoreOf | null>(null);

export const useScoreOf = (): ScoreOf => useContext(LegScoreContext) ?? (() => null);
