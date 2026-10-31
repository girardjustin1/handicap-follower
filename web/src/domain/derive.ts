import type { BetIdea, BetType, Episode, Game, Handicapper, Leg, Line, Notice, Sport, PickLike } from './types';
import { etDay, fmtDay, implied } from './format.js';
import { isParlay, parlayHeadline } from './parlay.js';

export type Movement = 'better' | 'same' | 'worse' | null;

/**
 * Is a line better or worse for the bettor than what was said?
 * Spreads: more points is better. Overs: lower is better. Unders: higher is better.
 */
export function movement(leg: Leg, betType: BetType, line: number | null): Movement {
  if (leg.statedLine === null || line === null) return null;
  if (line === leg.statedLine) return 'same';
  let higherIsBetter: boolean;
  if (betType === 'spread' || betType === 'teaser') higherIsBetter = true;
  else if (/\bunder\b/i.test(leg.selection)) higherIsBetter = true;
  else if (/\bover\b/i.test(leg.selection)) higherIsBetter = false;
  else return null;
  return line > leg.statedLine === higherIsBetter ? 'better' : 'worse';
}

/** Best line for the bettor, then best price. */
export function bestLine(idea: BetIdea): Line | null {
  const leg = idea.legs[0];
  if (!idea.lines.length) return null;
  const rank = (l: Line) => ({ better: 2, same: 1, worse: 0 })[movement(leg, idea.betType, l.line) ?? 'same'];
  return [...idea.lines].sort((a, b) => {
    const r = rank(b) - rank(a);
    if (r) return r;
    if (a.line !== null && b.line !== null && a.line !== b.line) {
      return movement({ ...leg, statedLine: b.line }, idea.betType, a.line) === 'better' ? -1 : 1;
    }
    return implied(a.price) - implied(b.price);
  })[0];
}

export const tailShare = (i: BetIdea) => (i.tails + i.fades ? i.tails / (i.tails + i.fades) : 0);

export const ideaTitle = (i: BetIdea) =>
  i.legs.length > 1
    ? `${i.teaserPoints ? `${i.teaserPoints}-pt teaser` : 'Parlay'}: ${i.legs.map((l) => l.selection).join(' + ')}`
    : i.legs[0].selection;

/** A bet in one line, for lists and chips: a parlay as "6-leg parlay: Saints +3 · Commanders ML · …". */
export const ideaHeadline = (i: BetIdea) => (isParlay(i) ? parlayHeadline(i) : ideaTitle(i));

export interface Share<K extends string> {
  key: K;
  count: number;
  pct: number;
}

function shares<K extends string>(keys: K[]): Share<K>[] {
  const counts = new Map<K, number>();
  keys.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count, pct: count / keys.length }))
    .sort((a, b) => b.count - a.count);
}

/**
 * A handicapper's own picks — including bets made as a guest on someone else's show (credited
 * to them by guestId, e.g. Ken Barkley's calls on You Better You Bet). Leans are left out
 * either way: an opinion said as a guest isn't a bet any more than the host's is.
 */
/** Who made the call: the guest, for a guest's pick (or lean) with a ROAR profile; else the show's handicapper. */
export const pickerOf = (i: Pick<BetIdea, 'handicapperId' | 'guestId'>) => i.guestId ?? i.handicapperId;

/** The bets you see on the Board and in the Feed: only calls made by people you follow (a guest's by the guest). */
export const followedIdeas = (ideas: BetIdea[], following: string[]) => {
  const on = new Set(following);
  return ideas.filter((i) => on.has(pickerOf(i)));
};

export const ownPicks = <T extends PickLike>(ideas: T[], handicapperId: string): T[] =>
  ideas.filter((i) => (i.handicapperId === handicapperId && i.attribution === 'own') || (i.guestId === handicapperId && i.attribution !== 'lean'));

/** The show an episode is from: its host's YouTube channel label ("You Better You Bet"), else the host's name. */
export function showNameOf(handicappers: Handicapper[], episode: Pick<Episode, 'handicapperId'>): string {
  const host = handicappers.find((h) => h.id === episode.handicapperId);
  return host?.sources.find((s) => s.kind === 'youtube')?.label ?? host?.name ?? 'the show';
}

/** Picks credited to this handicapper that were said on someone else's show. */
export const guestCredits = (ideas: BetIdea[], handicapperId: string) =>
  ideas.filter((i) => i.guestId === handicapperId && i.handicapperId !== handicapperId && i.attribution !== 'lean');

/** What a handicapper bets on — from their own picks only. */
export function insights(ideas: PickLike[], handicapperId?: string) {
  const own = handicapperId ? ownPicks(ideas, handicapperId) : ideas.filter((i) => i.attribution === 'own');
  return {
    total: own.length,
    sports: shares<Sport>(own.map((i) => i.legs[0].game.sport)),
    betTypes: shares<BetType>(own.map((i) => i.betType)),
    won: own.filter((i) => i.result === 'won').length,
    lost: own.filter((i) => i.result === 'lost').length,
    push: own.filter((i) => i.result === 'push').length,
    pending: own.filter((i) => i.result === 'pending').length,
  };
}

/** Won-lost-push for one slice of a record ("NFL", "spread"). `winPct` leaves pushes out; null with nothing graded. */
export interface RecordSlice<K extends string = string> {
  key: K;
  won: number;
  lost: number;
  push: number;
  graded: number;
  winPct: number | null;
}

type Graded = { result?: BetIdea['result'] };

function sliceOf<K extends string>(key: K, items: Graded[]): RecordSlice<K> {
  const won = items.filter((i) => i.result === 'won').length;
  const lost = items.filter((i) => i.result === 'lost').length;
  const push = items.filter((i) => i.result === 'push').length;
  return { key, won, lost, push, graded: won + lost + push, winPct: won + lost ? won / (won + lost) : null };
}

/** The record split by `keyOf`, most graded first. Pending bets are left out; slices with nothing graded are dropped. */
export function recordBy<T extends Graded, K extends string>(items: T[], keyOf: (i: T) => K): RecordSlice<K>[] {
  const groups = new Map<K, T[]>();
  for (const i of items) {
    if (!i.result || i.result === 'pending') continue;
    const k = keyOf(i);
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return [...groups].map(([k, g]) => sliceOf(k, g)).sort((a, b) => b.graded - a.graded || a.key.localeCompare(b.key));
}

/** A handicapper's own record overall, by league, by bet type, and each one within the other (bet types in a league, leagues for a bet type). */
export function recordBreakdown(ideas: PickLike[], handicapperId: string) {
  const own = ownPicks(ideas, handicapperId);
  const sportOf = (i: PickLike) => i.legs[0].game.sport;
  const sports = recordBy(own, sportOf);
  const betTypes = recordBy(own, (i) => i.betType);
  return {
    overall: sliceOf('all', own),
    sports,
    betTypes,
    typesBySport: Object.fromEntries(sports.map((s) => [s.key, recordBy(own.filter((i) => sportOf(i) === s.key), (i) => i.betType)])) as Partial<Record<Sport, RecordSlice<BetType>[]>>,
    sportsByType: Object.fromEntries(betTypes.map((t) => [t.key, recordBy(own.filter((i) => i.betType === t.key), sportOf)])) as Partial<Record<BetType, RecordSlice<Sport>[]>>,
  };
}
export type RecordBreakdown = ReturnType<typeof recordBreakdown>;

/**
 * Why a bet has no result yet. `upcoming`: no leg has kicked off. `in_play`: a game is on
 * (or a later leg is still to come). `ruling`: every game is long over but it couldn't be
 * graded yet — usually a player prop where the player may not have played.
 */
export type PendingKind = 'upcoming' | 'in_play' | 'ruling';

/** How long after a leg's kickoff its game still counts as being played. */
const IN_PLAY_MS = 4.5 * 3600_000;

export function pendingKind(i: Pick<BetIdea, 'legs'>, now: number): PendingKind {
  const starts = i.legs.map((l) => Date.parse(l.game.startsAt));
  if (Math.min(...starts) > now) return 'upcoming';
  if (Math.max(...starts) + IN_PLAY_MS > now) return 'in_play';
  return 'ruling';
}

/** A handicapper's own ungraded picks, grouped by why they're pending; soonest kickoff first. */
export function pendingPicks(ideas: BetIdea[], handicapperId: string, now: number) {
  const groups: Record<PendingKind, BetIdea[]> = { upcoming: [], in_play: [], ruling: [] };
  const kickoff = (i: BetIdea) => Math.min(...i.legs.map((l) => Date.parse(l.game.startsAt)));
  for (const i of ownPicks(ideas, handicapperId).filter((x) => x.result === 'pending').sort((a, b) => kickoff(a) - kickoff(b))) {
    groups[pendingKind(i, now)].push(i);
  }
  return groups;
}

/**
 * One id per real game: sport, teams and kickoff (the same two teams meet on
 * several days in a baseball series, and "PHI" is an NFL and an MLB team).
 * Safe in a URL: `nfl-tb-dal-202610090015`.
 */
export const gameKey = (g: Game) =>
  `${g.sport}-${g.awayAbbr}-${g.homeAbbr}-${new Date(g.startsAt).toISOString().slice(0, 16).replace(/\D/g, '')}`.toLowerCase();

/** Every game a list of ideas has a leg on, by gameKey, with the ideas on it. */
export function gamesOf(ideas: BetIdea[]): Map<string, { game: Game; ideas: BetIdea[] }> {
  const out = new Map<string, { game: Game; ideas: BetIdea[] }>();
  for (const i of ideas) {
    for (const leg of i.legs) {
      const key = gameKey(leg.game);
      const g = out.get(key) ?? { game: leg.game, ideas: [] };
      if (!g.ideas.includes(i)) g.ideas.push(i);
      out.set(key, g);
    }
  }
  return out;
}

/** Inbox sections: newest first, one per US-Eastern day ("Today", "Yesterday", "Mon, Oct 6"). */
export function noticesByDay(notices: Notice[], now: number): { day: string; label: string; notices: Notice[] }[] {
  const out: { day: string; label: string; notices: Notice[] }[] = [];
  for (const n of [...notices].sort((a, b) => b.postedAt.localeCompare(a.postedAt))) {
    const day = etDay(new Date(n.postedAt).getTime());
    const last = out.at(-1);
    if (last?.day === day) last.notices.push(n);
    else out.push({ day, label: fmtDay(n.postedAt, now), notices: [n] });
  }
  return out;
}

/**
 * Tail / fade close at kickoff: once any leg's game has started, or the bet is graded.
 * The database enforces the same rule (private.takes_lock_votes); this is what the
 * buttons show. `now` is ms since the epoch.
 */
export const votingClosed = (i: Pick<BetIdea, 'result' | 'legs'>, now: number) =>
  i.result !== 'pending' || i.legs.some((l) => Date.parse(l.game.startsAt) <= now);
