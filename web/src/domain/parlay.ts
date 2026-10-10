/**
 * Parlays, leg by leg: what each leg says in short, where it stands, and what the
 * ticket costs. Pure (no React): the parlay card (components/parlay) and its tests use it.
 *
 * A parlay settles leg by leg, and is dead as soon as one leg loses. Leg results come from
 * the grader (bet_legs.result); a game that's on comes from the live scores (`LegScore`).
 *
 * Prices: books store no parlay price, so the card leads with the price the capper stated,
 * and can show the legs multiplied at one book — always labelled as that. Multiplying
 * assumes the legs are independent; same-game legs aren't, so a book's SGP price differs.
 */
import type { BetIdea, BookId, Game, Leg, Line, Moment } from './types';
import { fmtKickoff } from './format.js';

/** The live-score chip for a game (live/games.ts `liveChip`): "Q3 7:12" + "DET 17–14 ARI", or the final. */
export type LegScore = { kind: 'live' | 'final'; label: string; score: string };
export type ScoreOf = (g: Game) => LegScore | null;

/** Parlays get the leg-by-leg card. Teasers keep their own layout (a teaser's price isn't the legs multiplied). */
export const isParlay = (i: Pick<BetIdea, 'betType' | 'legs'>) => i.betType === 'parlay' && i.legs.length > 1;

export type LegState = 'won' | 'lost' | 'push' | 'live' | 'upcoming' | 'ruling';

/** Same window derive.ts uses: a game counts as being played for 4.5 h after kickoff. */
const IN_PLAY_MS = 4.5 * 3600_000;

/** Graded legs by their result; then the live score if there is one; else by the clock. */
export function legState(leg: Leg, now: number, score?: LegScore | null): LegState {
  if (leg.result && leg.result !== 'pending') return leg.result;
  if (score?.kind === 'live') return 'live';
  if (score?.kind === 'final') return 'ruling';
  const start = Date.parse(leg.game.startsAt);
  if (start > now) return 'upcoming';
  return now < start + IN_PLAY_MS ? 'live' : 'ruling';
}

/** "Sun 4:25 PM", "Q3 7:12 · DET 17–14 ARI", "Final · won", "Final · grading". */
export function legWhen(leg: Leg, now: number, score?: LegScore | null): string {
  const s = legState(leg, now, score);
  if (s === 'upcoming') return fmtKickoff(leg.game.startsAt);
  if (s === 'live') return score ? `${score.label} · ${score.score}` : 'Live';
  if (s === 'ruling') return score ? `${score.label} · ${score.score} · grading` : 'Awaiting a ruling';
  return score?.kind === 'final' ? `Final · ${score.score}` : `Final · ${s}`;
}

// ---- what a leg says -----------------------------------------------------------------

const STATS: [RegExp, string][] = [
  [/rushing \+ receiving yards/gi, 'rush+rec yds'],
  [/receiving yards/gi, 'rec yds'],
  [/rushing yards/gi, 'rush yds'],
  [/passing yards/gi, 'pass yds'],
  [/passing touchdowns/gi, 'pass TDs'],
  [/hits \+ runs \+ rbis/gi, 'H+R+RBI'],
  [/receptions/gi, 'rec'],
  [/rebounds/gi, 'reb'],
  [/assists/gi, 'ast'],
  [/points/gi, 'pts'],
  [/strikeouts/gi, 'Ks'],
  [/touchdowns?/gi, 'TDs'],
];
/** "rush yds", "rec"…; two stats share one "yds": "30+ rush & 10+ rec yds, each half". */
const abbrStat = (s: string) => {
  let x = STATS.reduce((y, [re, r]) => y.replace(re, r), s).replace(/\s+and\s+/gi, ' & ');
  if (x.includes(' & ')) x = x.replace(/ yds &/g, ' &');
  return x.replace(/\s+in each half/i, ', each half').trim();
};
/** "Gibbs" from "Jahmyr Gibbs", "Walker" from "Kenneth Walker III". */
const lastName = (name: string) => {
  const w = name.trim().split(/\s+/);
  return w.length > 2 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w[w.length - 1]) ? w[w.length - 2] : w[w.length - 1];
};

/**
 * A leg in a few words, for a chip: "Saints +3", "Gibbs 30+ rush yds & 10+ rec yds each half",
 * "Tuten o49.5 rush yds", "Swift/Smith TD". Team bets are already short and stay as said.
 */
export function legChip(selection: string): string {
  const sel = selection.trim();
  const td = sel.match(/^(.+?)\s+anytime\s+td$/i);
  if (td) return `${td[1].split(/\s+or\s+/i).map(lastName).join('/')} TD`;
  const ou = sel.match(/^(.+?\s.+?)\s+(over|under)\s+(\d+(?:\.\d+)?)\s+(.+?)(?:\s*\(\d+\+\))?$/i);
  if (ou) return `${lastName(ou[1])} ${ou[2][0].toLowerCase()}${ou[3]} ${abbrStat(ou[4])}`;
  const n = sel.match(/^(.+?\s.+?)\s+(?:to\s+(?:record|score)\s+)?(\d+\+)\s+(.+)$/i);
  if (n) return `${lastName(n[1])} ${n[2]} ${abbrStat(n[3])}`;
  return sel;
}

/** The market, in words: "Moneyline", "Spread", "Total", "Anytime TD", or the prop's stat ("Receptions"). */
export function legMarket(selection: string): string {
  if (/\bML\b|moneyline/i.test(selection)) return 'Moneyline';
  if (/^(over|under)\b/i.test(selection)) return 'Total';
  if (/anytime td/i.test(selection)) return 'Anytime TD';
  const ou = selection.match(/\b(?:over|under)\s+\d+(?:\.\d+)?\s+(.+?)(?:\s*\(\d+\+\))?$/i);
  if (ou) return ou[1];
  const stat = selection.match(/\d+\+\s+(.+)$/);
  if (stat) {
    // Two stats ("Rushing Yards and 10+ Receiving Yards in Each Half") read short: "Rush & rec yds, each half".
    if (!/\s+and\s+\d+\+\s+/i.test(stat[1])) return stat[1];
    const short = abbrStat(stat[1].replace(/\s+and\s+\d+\+\s+/i, ' and '));
    return short.charAt(0).toUpperCase() + short.slice(1);
  }
  if (/[+-]\d+(\.\d+)?$|\bpk\b/i.test(selection)) return 'Spread';
  return 'Player prop';
}

export const legGame = (l: Leg) => `${l.game.awayAbbr} @ ${l.game.homeAbbr}`;

/**
 * Is a book's line the one he said? "20+" is the same bet as over 19.5, so a ladder prop
 * counts N+ against N − 0.5.
 */
export function sameLine(leg: Leg, line: number | null): boolean {
  if (leg.statedLine === null || line === null) return true;
  const n = Number(line);
  return n === leg.statedLine || (/\d+\+/.test(leg.selection) && n === leg.statedLine - 0.5);
}

/** A line in the leg's own terms: a spread has a sign, a total or a prop doesn't. */
export const lineKind = (leg: Leg): 'spread' | 'total' => (legMarket(leg.selection) === 'Spread' ? 'spread' : 'total');

/** One line for lists ("6-leg parlay: Saints +3 · Commanders ML · …") instead of every selection in full. */
export const parlayHeadline = (i: Pick<BetIdea, 'legs'>) => `${i.legs.length}-leg ${isSameGame(i.legs) ? 'SGP' : 'parlay'}: ${i.legs.map((l) => legChip(l.selection)).join(' · ')}`;

// ---- prices -------------------------------------------------------------------------

export const toDecimal = (american: number) => (american > 0 ? 1 + american / 100 : 1 + 100 / -american);
export const toAmerican = (decimal: number) => (decimal >= 2 ? Math.round((decimal - 1) * 100) : Math.round(-100 / (decimal - 1)));

/** The independent-legs price: each leg's decimal odds multiplied. Not a book's same-game price. */
export const multiply = (americans: number[]) => toAmerican(americans.reduce((d, p) => d * toDecimal(p), 1));

export interface Combined {
  book: BookId;
  price: number;
  /** Each leg's price at that book, in leg order. */
  legPrices: number[];
  /** That book's line differs from the stated one on some leg (Saints +2.5, not +3). */
  linesDiffer: boolean;
}

/** Legs multiplied at each book that prices every leg (null where a leg is missing). */
export function perBook(idea: Pick<BetIdea, 'legs' | 'legLines'>, books: BookId[]): (number | null)[] {
  return books.map((b) => {
    const ps = idea.legs.map((_, k) => idea.legLines?.[k]?.find((l) => l.book === b)?.price);
    return ps.every((p) => p !== undefined) ? multiply(ps as number[]) : null;
  });
}

/** The best legs-multiplied price at any one book that prices every leg, or null. */
export function combinedPrice(idea: Pick<BetIdea, 'legs' | 'legLines'>): Combined | null {
  const legLines = idea.legLines ?? [];
  if (legLines.length < idea.legs.length) return null;
  const books = [...new Set(legLines.flatMap((ls) => ls.map((l) => l.book)))];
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

/** A leg's price at the book the combined price uses, else at its first book; with the line if it moved. */
export function legPrice(idea: Pick<BetIdea, 'legs' | 'legLines'>, k: number): { book: BookId; price: number; line: number | null; moved: boolean } | null {
  const c = combinedPrice(idea);
  const lines = idea.legLines?.[k] ?? [];
  const l = (c && lines.find((x) => x.book === c.book)) ?? lines[0];
  return l ? { book: l.book, price: l.price, line: l.line, moved: !sameLine(idea.legs[k], l.line) } : null;
}

/** How many legs have a price at some book. */
export const pricedLegs = (idea: Pick<BetIdea, 'legs' | 'legLines'>) => idea.legs.filter((_, k) => (idea.legLines?.[k]?.length ?? 0) > 0).length;

const gameId = (g: Game) => `${g.sport}-${g.awayAbbr}-${g.homeAbbr}-${g.startsAt}`;
/** Every leg on one game: a same-game parlay, which books price with their own (correlated) odds. */
export const isSameGame = (legs: Leg[]) => legs.length > 1 && new Set(legs.map((l) => gameId(l.game))).size === 1;
export const gameCount = (legs: Leg[]) => new Set(legs.map((l) => gameId(l.game))).size;
/** The first kickoff still to come. */
export const firstKickoff = (legs: Leg[], now: number) => legs.map((l) => l.game.startsAt).filter((s) => Date.parse(s) > now).sort()[0] ?? null;

// ---- where the ticket stands ----------------------------------------------------------

export interface Tally { won: number; lost: number; push: number; live: number; open: number; overall: BetIdea['result'] }

export function tally(idea: Pick<BetIdea, 'legs' | 'result'>, now: number, scoreOf?: ScoreOf): Tally {
  const states = idea.legs.map((l) => legState(l, now, scoreOf?.(l.game)));
  const n = (s: LegState) => states.filter((x) => x === s).length;
  const t = { won: n('won'), lost: n('lost'), push: n('push'), live: n('live'), open: n('upcoming') + n('ruling') };
  // A parlay is dead the moment a leg loses, before the grader settles the whole ticket.
  return { ...t, overall: idea.result !== 'pending' ? idea.result : t.lost ? 'lost' : 'pending' };
}

/** "1 won · 2 live · 3 to play", "Won · All 3 legs hit", "Lost by 1 leg · 3 of 4 hit", "No legs hit · 0 of 6", "Lost · 2 of 6 hit", "Leg 2 lost · 4 still to play". */
export function tallyText(idea: Pick<BetIdea, 'legs' | 'result'>, now: number, scoreOf?: ScoreOf): string {
  const t = tally(idea, now, scoreOf);
  const total = idea.legs.length;
  if (t.overall === 'won') return `Won · All ${total} legs hit`;
  if (t.overall === 'lost' && t.live + t.open === 0) return t.won === 0 ? `No legs hit · 0 of ${total}` : t.lost === 1 && !t.push ? `Lost by 1 leg · ${t.won} of ${total} hit` : `Lost · ${t.won} of ${total} hit`;
  if (t.overall === 'lost') return `Leg ${idea.legs.findIndex((l) => legState(l, now, scoreOf?.(l.game)) === 'lost') + 1} lost · ${t.live + t.open} still to play`;
  if (t.overall === 'push') return 'Push · stake back';
  return [t.won && `${t.won} won`, t.push && `${t.push} push`, t.live && `${t.live} live`, t.open && `${t.open} to play`].filter(Boolean).join(' · ');
}

/** It can still be placed as one ticket: ungraded, and no leg has kicked off. */
export const placeable = (idea: Pick<BetIdea, 'legs' | 'result'>, now: number, scoreOf?: ScoreOf) =>
  idea.result === 'pending' && idea.legs.every((l) => legState(l, now, scoreOf?.(l.game)) === 'upcoming');

// ---- the capper's own bet link ------------------------------------------------------------

const BOOK_NAMES: [RegExp, BookId][] = [[/fan\s?duel/i, 'fanduel'], [/draft\s?kings/i, 'draftkings'], [/bet\s?mgm/i, 'betmgm'], [/caesars/i, 'caesars']];

/**
 * The bet link a capper posted with the bet ("🔗 Tail on FanDuel: https://bit.ly/…"): the first
 * link in an X or Discord post that isn't to X itself, and the book when the post names exactly
 * one. Transcripts have no links. What the link loads is the book's business: we don't promise
 * a full slip.
 */
export function capperLink(moment: Pick<Moment, 'source' | 'text'> | undefined): { url: string; book: BookId | null } | null {
  if (!moment || moment.source.kind === 'youtube') return null;
  const url = moment.text.match(/https?:\/\/[^\s)]+/g)?.find((u) => !/^https?:\/\/(www\.)?(x|twitter|t)\.co(m)?\//i.test(u) && !/youtube\.com|youtu\.be/i.test(u));
  if (!url) return null;
  const books = BOOK_NAMES.filter(([re]) => re.test(moment.text)).map(([, b]) => b);
  return { url: url.replace(/[.,!…]+$/, ''), book: books.length === 1 ? books[0] : null };
}
