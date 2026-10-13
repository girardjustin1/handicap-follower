/**
 * EXPLORATION ONLY (Explorations/Parlay card): the labels and numbers the three
 * directions share (no components here).
 */
import type { Theme } from '@mui/material/styles';
import { alpha } from '@mui/material/styles';
import type { BookId } from '../../domain/types';
import { BOOKS, fmtKickoff, fmtPrice } from '../../domain/format';
import { combinedPrice, sameLine, isSameGame, legState, pricedLegs, type LegState, type ParlayIdea, type ParlayLeg } from './model';

/** Long parlays in the feed show this many legs, then "N more". */
export const FEED_LEGS = 3;
/** …but only once there are more than this (a 4-leg parlay just shows all four). */
export const COLLAPSE_OVER = 4;

export const STATE_COLOR: Record<LegState, string> = {
  won: 'tail.main',
  lost: 'fade.main',
  push: 'text.secondary',
  live: 'fade.main',
  upcoming: 'text.disabled',
  ruling: 'pending.main',
};

/** Card frame, like the live BetIdeaCard. */
export const cardSx = (t: Theme) => ({
  mt: 1.25, borderRadius: 3, border: 1, overflow: 'hidden', position: 'relative' as const,
  borderColor: alpha(t.palette.primary.main, 0.25),
  bgcolor: alpha(t.palette.primary.main, 0.035),
});

/** "Sun 4:25 PM", "Final · won", "Live", "Awaiting a ruling". */
export function legWhen(leg: ParlayLeg, now: number) {
  const s = legState(leg, now);
  if (s === 'upcoming') return fmtKickoff(leg.game.startsAt);
  if (s === 'live') return 'Live';
  if (s === 'ruling') return 'Awaiting a ruling';
  return `Final · ${s}`;
}

/** The price a leg has at the book the combined price uses, else at its first book. */
export function legPrice(idea: ParlayIdea, k: number): { book: BookId; price: number; line: number | null; moved: boolean } | null {
  const c = combinedPrice(idea);
  const lines = idea.legLines?.[k] ?? [];
  const l = (c && lines.find((x) => x.book === c.book)) ?? lines[0];
  if (!l) return null;
  return { book: l.book, price: l.price, line: l.line, moved: !sameLine(idea.legs[k], l.line) };
}

/** Can it still be placed as one ticket? Only before the first leg kicks off. */
export const placeable = (idea: ParlayIdea, now: number) => idea.result === 'pending' && idea.legs.every((l) => legState(l, now) === 'upcoming');

/** The big number: the stated price if he gave one, else the multiplied one. And its label. */
export function headline(idea: ParlayIdea, capper: string): { price: number; label: string } | null {
  if (idea.statedPrice !== null) return { price: idea.statedPrice, label: `${capper}’s price` };
  const c = combinedPrice(idea);
  return c ? { price: c.price, label: `≈ at ${BOOKS[c.book].short}` } : null;
}

/**
 * The second price line, always labelled: the legs multiplied at one book (with the
 * same-game caveat), or why there isn't one.
 */
export function priceNote(idea: ParlayIdea): string {
  const c = combinedPrice(idea);
  const n = pricedLegs(idea);
  if (!c) return n ? `${n} of ${idea.legs.length} legs priced · no combined price${idea.result === 'pending' ? ' yet' : ''}` : `No book prices for these legs${idea.result === 'pending' ? ' yet' : ''}`;
  const lead = idea.statedPrice === null ? 'Legs multiplied' : `${fmtPrice(c.price)} at ${BOOKS[c.book].short} if you multiply the legs`;
  return `${lead}${c.linesDiffer ? ' (today’s lines)' : ''}${isSameGame(idea.legs) ? ' · same-game parlays price lower' : ''}`;
}
