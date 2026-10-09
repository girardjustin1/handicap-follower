/**
 * Real bets for Storybook, with no network: the recorded Supabase snapshot in
 * __fixtures__/bets.sample.json, run through the same mappers the app uses.
 * The snapshot was recorded before grading; `withGrades` puts on the grades the
 * database holds now for those ideas (checked against bet_ideas / bet_legs).
 */
import sample from './__fixtures__/bets.sample.json';
import { assemble, type LiveIdea } from './bets';
import type { RawBets } from './rows';
import type { Episode, Moment } from '../domain/types';

export const realSample = assemble(sample as unknown as RawBets);

/** An idea from the snapshot by the start of its UUID. */
export const realIdea = (idStart: string): LiveIdea => {
  const i = realSample.ideas.find((x) => x.id.startsWith(idStart));
  if (!i) throw new Error(`No idea ${idStart} in the snapshot`);
  return i;
};
export const realMomentOf = (i: { momentId: string }): Moment => realSample.moments.find((m) => m.id === i.momentId)!;
export const realEpisodeOf = (m: Moment): Episode | undefined =>
  m.source.kind === 'youtube' ? realSample.episodes.find((e) => e.id === (m.source as { episodeId: string }).episodeId) : undefined;

/** Grades in the database as of Oct 9, 2026, for snapshot ideas that have one. */
const GRADES: Record<string, { result: LiveIdea['result']; legs?: NonNullable<LiveIdea['legs'][number]['result']>[] }> = {
  '6c4ad2f2': { result: 'lost', legs: ['lost', 'pending'] },
  'ec26289a': { result: 'lost', legs: ['lost', 'won'] },
  'fc6458ab': { result: 'won', legs: ['won'] },
};

export function withGrades(i: LiveIdea): LiveIdea {
  const g = GRADES[i.id.slice(0, 8)];
  if (!g) return i;
  return { ...i, result: g.result, legs: i.legs.map((l, k) => ({ ...l, result: g.legs?.[k] ?? l.result })) };
}

/** The confirmed ideas friends see, graded. */
export const realConfirmed = realSample.ideas.filter((i) => i.reviewStatus === 'confirmed').map(withGrades);
