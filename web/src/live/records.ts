/**
 * Every published pick, credited to the capper whose record it counts on (the capper_results
 * view): a few columns each, so records, streaks and the Cappers list are built from the whole
 * history rather than the feed's page of recent posts.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BetType, PickLike, Sport } from '../domain/types';
import { LiveDataError } from './bets';

const COLS = 'slug, idea_id, result, bet_type, sport, decided_at, first_start';

/** PostgREST returns at most this many rows per request; the rest come in further ranges. */
const RANGE = 1000;

interface ResultRow { slug: string; idea_id: string; result: PickLike['result']; bet_type: BetType; sport: Sport; decided_at: string | null; first_start?: string | null }

/** A view row as the record code's pick: credited to `slug` as their own (credit is resolved in the view). */
export const toPick = (r: ResultRow): PickLike => ({
  id: r.idea_id,
  handicapperId: r.slug,
  guestId: undefined,
  attribution: 'own',
  result: r.result,
  betType: r.bet_type,
  // The first game and the last: "open" reads the first (not started), streaks the last (decided).
  legs: [r.first_start ?? r.decided_at, r.decided_at].map((t) => ({ game: { sport: r.sport, startsAt: t ?? new Date(0).toISOString() } })),
});

export async function fetchCapperResults(sb: SupabaseClient): Promise<PickLike[]> {
  const out: PickLike[] = [];
  for (let from = 0; ; from += RANGE) {
    const { data, error } = await sb.from('capper_results').select(COLS).order('idea_id').range(from, from + RANGE - 1);
    if (error) throw new LiveDataError('other', `Couldn’t load the cappers’ records (${error.message}).`);
    const rows = (data ?? []) as ResultRow[];
    out.push(...rows.map(toPick));
    if (rows.length < RANGE) return out;
  }
}
