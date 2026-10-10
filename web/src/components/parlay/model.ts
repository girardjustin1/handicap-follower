/**
 * EXPLORATION ONLY (Explorations/Parlay card). Nothing in the app imports this yet.
 *
 * The parlay maths and labels the three design directions share: what each leg
 * says in short, where it stands, and the parlay's prices.
 */
import type { BetIdea, BookId, Leg, Line } from '../../domain/types';
import { teamShort } from '../../domain/format';

/** A leg plus the design-only extras a parlay card wants. All optional: there's a fallback for each. */
export interface ParlayLeg extends Leg {
  /** Bold short line: "Jahmyr Gibbs 30+ Rush, 10+ Rec". Default: the selection. */
  short?: string;
  /** Even shorter, for a chip: "Gibbs 30/10 each half". Default: `short`. */
  chip?: string;
  /** The market line, small caps: "Each half · rush + rec yds". Default: worked out from the selection. */
  market?: string;
  /** SAMPLE live progress (stories only — ROAR has no live prop feed for these yet). */
  live?: { label: string; progress?: number };
  /** SAMPLE live state in a few words, for a chip: "Gibbs 12/30 rush · 2H", "NO 17–14 · Q3". */
  liveChip?: string;
  /** SAMPLE: is the live leg on course (covering, ahead of the pace) or not? */
  liveTrend?: 'ahead' | 'behind';
}

export interface ParlayIdea extends Omit<BetIdea, 'legs'> {
  legs: ParlayLeg[];
  /** The bet link the handicapper posted with it (Cody posts FanDuel share links). */
  capperLink?: { book: BookId; url: string };
}

export type LegState = 'won' | 'lost' | 'push' | 'live' | 'upcoming' | 'ruling';

/** Same window derive.ts uses: a game counts as being played for 4.5 h after kickoff. */
const IN_PLAY_MS = 4.5 * 3600_000;

export function legState(leg: Leg, now: number): LegState {
  if (leg.result && leg.result !== 'pending') return leg.result;
  const start = Date.parse(leg.game.startsAt);
  if (start > now) return 'upcoming';
  return now < start + IN_PLAY_MS ? 'live' : 'ruling';
}

/** "Moneyline", "Spread", "Total", "Anytime TD", "Receptions"… from the selection text. */
export function inferMarket(selection: string): string {
  if (/\bML\b|moneyline/i.test(selection)) return 'Moneyline';
  if (/^(over|under)\b/i.test(selection)) return 'Total';
  if (/anytime td/i.test(selection)) return 'Anytime TD';
  const stat = selection.match(/\d+\+\s+(.+)$/);
  if (stat) return stat[1];
  if (/[+-]\d+(\.\d+)?$/.test(selection)) return 'Spread';
  return 'Player prop';
}

/** Which team the leg is on, for the mini badges: away, home, or neither (totals, props). */
export function pickedSide(leg: Leg): 'away' | 'home' | null {
  const s = leg.selection.toLowerCase();
  const hit = (name: string, abbr: string) => s.startsWith(teamShort(name, leg.game.sport).toLowerCase()) || s.startsWith(`${abbr.toLowerCase()} `);
  if (hit(leg.game.away, leg.game.awayAbbr)) return 'away';
  if (hit(leg.game.home, leg.game.homeAbbr)) return 'home';
  return null;
}

/**
 * Is the book's line the one he said? "20+" is the same bet as over 19.5, so props
 * count N+ against N − 0.5.
 */
export function sameLine(leg: Leg, line: number | null): boolean {
  if (leg.statedLine === null || line === null) return true;
  const n = Number(line);
  return n === leg.statedLine || (/\d+\+/.test(leg.selection) && n === leg.statedLine - 0.5);
}

/** A line in the leg's own terms: a spread has a sign, a total or prop doesn't. */
export const lineKind = (leg: Leg): 'spread' | 'total' => (inferMarket(leg.selection) === 'Spread' ? 'spread' : 'total');

export const legShort = (l: ParlayLeg) => l.short ?? l.selection;
export const legChip = (l: ParlayLeg) => l.chip ?? legShort(l);
export const legMarket = (l: ParlayLeg) => l.market ?? inferMarket(l.selection);
export const legGame = (l: Leg) => `${l.game.awayAbbr} @ ${l.game.homeAbbr}`;

// ---- odds ------------------------------------------------------------------------

export const toDecimal = (american: number) => (american > 0 ? 1 + american / 100 : 1 + 100 / -american);
export const toAmerican = (decimal: number) => (decimal >= 2 ? Math.round((decimal - 1) * 100) : Math.round(-100 / (decimal - 1)));

/** The independent-legs price: multiply each leg's decimal odds. Not what a book quotes for a same-game parlay. */
export const multiply = (americans: number[]) => toAmerican(americans.reduce((d, p) => d * toDecimal(p), 1));

export interface Combined {
  book: BookId;
  price: number;
  /** Each leg's price at that book, in leg order. */
  legPrices: number[];
  /** A book's line differs from the stated one on some leg (Saints +2.5, not +3). */
  linesDiffer: boolean;
}

/**
 * The best multiplied price at any one book that prices every leg, or null.
 * Graded legs still count: this is the price the whole ticket would have had.
 */
export function combinedPrice(idea: Pick<ParlayIdea, 'legs' | 'legLines'>): Combined | null {
  const legLines = idea.legLines ?? [];
  if (legLines.length < idea.legs.length) return null;
  const books = new Set(legLines.flatMap((ls) => ls.map((l) => l.book)));
  let best: Combined | null = null;
  for (const book of books) {
    const picks = idea.legs.map((_, k) => legLines[k]?.find((l) => l.book === book));
    if (picks.some((p) => !p)) continue;
    const ls = picks as Line[];
    const price = multiply(ls.map((l) => l.price));
    if (!best || toDecimal(price) > toDecimal(best.price)) {
      best = { book, price, legPrices: ls.map((l) => l.price), linesDiffer: ls.some((l, k) => !sameLine(idea.legs[k], l.line)) };
    }
  }
  return best;
}

/** How many legs have a price at some book. */
export const pricedLegs = (idea: Pick<ParlayIdea, 'legs' | 'legLines'>) => idea.legs.filter((_, k) => (idea.legLines?.[k]?.length ?? 0) > 0).length;

/** Every leg on one game: books price it as a same-game parlay, with its own (correlated) odds. */
export const isSameGame = (legs: Leg[]) => new Set(legs.map((l) => `${l.game.awayAbbr}-${l.game.homeAbbr}-${l.game.startsAt}`)).size === 1;

// ---- where the ticket stands ------------------------------------------------------

export interface Tally {
  won: number;
  lost: number;
  push: number;
  live: number;
  open: number;
  /** A parlay is dead as soon as one leg loses. */
  dead: boolean;
  /** Settled: graded, or dead. */
  overall: 'won' | 'lost' | 'push' | 'pending';
}

export function tally(idea: Pick<ParlayIdea, 'legs' | 'result'>, now: number): Tally {
  const states = idea.legs.map((l) => legState(l, now));
  const n = (s: LegState) => states.filter((x) => x === s).length;
  const t = { won: n('won'), lost: n('lost'), push: n('push'), live: n('live'), open: n('upcoming') + n('ruling') };
  const dead = t.lost > 0;
  return { ...t, dead, overall: idea.result !== 'pending' ? idea.result : dead ? 'lost' : 'pending' };
}

/** "1 won · 2 live · 3 to play", "3 of 4 legs hit", "All 3 legs hit". */
export function tallyText(idea: Pick<ParlayIdea, 'legs' | 'result'>, now: number): string {
  const t = tally(idea, now);
  const total = idea.legs.length;
  // Settled: the WON / LOST badge sits next to this, so no "Lost ·" here.
  if (t.overall === 'won') return `All ${total} legs hit`;
  if (t.overall === 'lost' && t.live + t.open === 0) return t.won === 0 ? `No legs hit · 0 of ${total}` : t.lost === 1 && !t.push ? `Lost by 1 leg · ${t.won} of ${total} hit` : `${t.won} of ${total} legs hit`;
  if (t.overall === 'lost') return `Leg ${idea.legs.findIndex((l) => legState(l, now) === 'lost') + 1} lost · ${t.live + t.open} still to play`;
  if (t.overall === 'push') return 'Every leg pushed';
  const parts = [t.won && `${t.won} won`, t.push && `${t.push} push`, t.live && `${t.live} live`, t.open && `${t.open} to play`].filter(Boolean);
  return parts.join(' · ');
}

/** The first kickoff still to come, for "Sun 1:00 PM". */
export const firstKickoff = (legs: Leg[], now: number) => {
  const next = legs.map((l) => l.game.startsAt).filter((s) => Date.parse(s) > now).sort()[0];
  return next ?? null;
};

export const gameCount = (legs: Leg[]) => new Set(legs.map((l) => `${l.game.awayAbbr}-${l.game.homeAbbr}-${l.game.startsAt}`)).size;
