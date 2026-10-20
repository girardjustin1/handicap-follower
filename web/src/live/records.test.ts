/**
 * capper_results rows, as the record code reads them: a row per published pick, credited in the
 * view to whoever it counts for. Built here from the recorded sample (live/__fixtures__) the way
 * the view builds them, the records must come out the same as from the full ideas.
 */
import { describe, expect, it } from 'vitest';
import sample from './__fixtures__/bets.sample.json';
import { assemble } from './bets';
import { toPick } from './records';
import type { RawBets } from './rows';
import { insights, recordBreakdown } from '../domain/derive';
import { streakOf } from '../domain/streak';
import { capperRows } from '../domain/capperList';
import { handicappers } from '../fixtures';
import type { BetIdea, PickLike } from '../domain/types';

const live = assemble(sample as unknown as RawBets);

/** What the view returns for an idea (null when it counts for no one: leans, unlinked guests). */
const viewRow = (i: BetIdea) => {
  if (i.attribution === 'lean' || (i.attribution !== 'own' && !i.guestId)) return null;
  const starts = i.legs.map((l) => l.game.startsAt).sort();
  return { slug: i.attribution === 'own' ? i.handicapperId : i.guestId!, idea_id: i.id, result: i.result, bet_type: i.betType, sport: i.legs[0].game.sport, decided_at: starts.at(-1) ?? null, first_start: starts[0] ?? null };
};
const rows = live.ideas.map(viewRow).filter((r) => r !== null);
const picks = rows.map(toPick);
const slugs = [...new Set(live.ideas.flatMap((i) => [i.handicapperId, i.guestId ?? []].flat()))];

describe('capper_results', () => {
  it('the sample has own picks and a guest credit', () => {
    expect(live.ideas.some((i) => i.attribution === 'own')).toBe(true);
    expect(live.ideas.some((i) => i.attribution !== 'own' && i.guestId)).toBe(true);
  });

  it('gives every capper the same record as the full ideas do', () => {
    for (const slug of slugs) {
      expect(insights(picks, slug)).toEqual(insights(live.ideas, slug));
      expect(recordBreakdown(picks, slug)).toEqual(recordBreakdown(live.ideas, slug));
    }
  });

  it('a guest credit counts for the guest, not the host', () => {
    const guest = live.ideas.find((i) => i.attribution !== 'own' && i.guestId && i.guestId !== i.handicapperId)!;
    const pick = picks.find((p) => p.id === guest.id)!;
    expect(pick.handicapperId).toBe(guest.guestId);
    expect(insights(picks, guest.handicapperId).total).toBe(insights(live.ideas, guest.handicapperId).total);
  });

  it('open bets read the same (first game not started)', () => {
    for (const now of live.ideas.flatMap((i) => i.legs.map((l) => Date.parse(l.game.startsAt) - 1))) {
      for (const slug of slugs) {
        const rows = (xs: PickLike[]) => capperRows([{ ...handicappers[0], id: slug }], xs, now).map((r) => [r.open, r.nextStart]);
        expect(rows(picks)).toEqual(rows(live.ideas));
      }
    }
  });

  it('streaks read the same', () => {
    for (const slug of slugs) expect(streakOf(picks, slug)).toEqual(streakOf(live.ideas, slug));
  });
});
