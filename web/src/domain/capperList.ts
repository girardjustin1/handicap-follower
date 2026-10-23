/**
 * Sorting and filtering the Cappers list. Pure: each capper's numbers come from their own graded
 * picks (insights, the same record as their profile) and their streak (domain/streak.ts).
 *
 * Small samples sink: a capper with fewer than MIN_GRADED graded bets is ranked after everyone
 * with enough on the win-rate sorts, so 2-0 never outranks 40-25.
 */
import type { BetType, Handicapper, PickLike, Sport } from './types';
import { insights } from './derive';
import { streakOf, type Streak } from './streak';

export const MIN_GRADED = 10;
/** "Most active": bets on games in the last ACTIVE_DAYS. */
export const ACTIVE_DAYS = 14;

export type CapperSort = 'hot' | 'cold' | 'last10' | 'winPct' | 'wins' | 'active' | 'followers' | 'name';
export const SORTS: { key: CapperSort; label: string; hint: string }[] = [
  { key: 'hot', label: 'Hottest', hint: 'Longest current win streak first' },
  { key: 'cold', label: 'Coldest', hint: 'Longest current losing streak first' },
  { key: 'last10', label: 'Last 10', hint: 'Best hit rate over their last 10 bets' },
  { key: 'winPct', label: 'Win %', hint: `All-time win rate (${MIN_GRADED}+ graded bets)` },
  { key: 'wins', label: 'Most wins', hint: 'Wins minus losses' },
  { key: 'active', label: 'Most active', hint: `Most bets in the last ${ACTIVE_DAYS} days` },
  { key: 'followers', label: 'Most followed', hint: 'Most ROAR followers' },
  { key: 'name', label: 'A–Z', hint: 'By name' },
];

export type SportGroup = 'NBA' | 'NFL' | 'WNBA' | 'MLB' | 'NHL' | 'College';
export const SPORT_GROUPS: SportGroup[] = ['NBA', 'NFL', 'WNBA', 'MLB', 'NHL', 'College'];
const groupOf = (s: Sport): SportGroup => (s === 'NCAAF' ? 'College' : s);

/**
 * Kinds of open bet, for the Bet type chip. Straight = a side, moneyline or total on one game;
 * props = player props and anytime touchdowns; parlays include SGPs and pick'em slips.
 */
export type OpenKind = 'straight' | 'props' | 'parlays' | 'teasers';
export const OPEN_KINDS: { key: OpenKind; label: string; one: string; many: string; hint: string }[] = [
  { key: 'straight', label: 'Straight', one: 'straight bet', many: 'straight bets', hint: 'Spreads, moneylines and totals' },
  { key: 'props', label: 'Props', one: 'prop', many: 'props', hint: 'Player props and anytime touchdowns' },
  { key: 'parlays', label: 'Parlays', one: 'parlay', many: 'parlays', hint: 'Parlays, SGPs and pick’em slips' },
  { key: 'teasers', label: 'Teasers', one: 'teaser', many: 'teasers', hint: 'Spreads and totals teased 6 points or more' },
];
export const kindOf = (t: BetType): OpenKind =>
  t === 'parlay' ? 'parlays' : t === 'teaser' ? 'teasers' : t === 'player_prop' || t === 'anytime_td' ? 'props' : 'straight';

export interface CapperFilter {
  following: 'all' | 'following';
  sports: SportGroup[];
  source: 'any' | 'youtube' | 'x';
  streakOnly: boolean;
  /** Only cappers with a bet you can still make: pending, and its game hasn't started. */
  openOnly?: boolean;
  /** Only cappers on a losing streak (🧊). */
  coldOnly?: boolean;
  /** Only open bets of these kinds count (empty = any); choosing one implies Open bets. */
  betTypes?: OpenKind[];
  minGraded: boolean;
}
export const NO_FILTER: CapperFilter = { following: 'all', sports: [], source: 'any', streakOnly: false, openOnly: false, minGraded: false };
/** How many filters are on (the badge on the Filter button); "following" counts as one. */
export const activeFilters = (f: CapperFilter) =>
  (f.following !== 'all' ? 1 : 0) + f.sports.length + (f.source !== 'any' ? 1 : 0) + (f.streakOnly ? 1 : 0) + (f.openOnly ? 1 : 0) + (f.coldOnly ? 1 : 0) + (f.betTypes?.length ? 1 : 0) + (f.minGraded ? 1 : 0);

export interface CapperRow {
  h: Handicapper;
  stats: ReturnType<typeof insights>;
  streak: Streak;
  graded: number;
  winPct: number | null;
  last10Pct: number | null;
  recent: number;
  sports: SportGroup[];
  /** Bets still to play: pending, first game not started. */
  open: number;
  /** When the soonest of them starts (ISO), or null. */
  nextStart: string | null;
  /** Each open bet's kind and first start (ms), soonest first: for the Bet type filter. */
  openBets: { kind: OpenKind; start: number }[];
}

/** The open bets that count under a Bet type filter (all of them when none is chosen). */
export function openOf(r: CapperRow, kinds: OpenKind[] = []): { count: number; next: string | null; kinds: OpenKind[] } {
  const bets = kinds.length ? r.openBets.filter((b) => kinds.includes(b.kind)) : r.openBets;
  return { count: bets.length, next: bets.length ? new Date(bets[0].start).toISOString() : null, kinds: [...new Set(bets.map((b) => b.kind))] };
}

/** When a pick's first game starts. */
const firstStart = (i: PickLike) => Math.min(...i.legs.map((l) => Date.parse(l.game.startsAt)));
/** A bet you can still make: not graded yet, and none of its games has started. */
export const isOpen = (i: PickLike, now: number) => i.result === 'pending' && firstStart(i) > now;

export function capperRows(handicappers: Handicapper[], ideas: PickLike[], now: number): CapperRow[] {
  const since = now - ACTIVE_DAYS * 86_400_000;
  return handicappers.map((h) => {
    const stats = insights(ideas, h.id);
    const streak = streakOf(ideas, h.id);
    const graded = stats.won + stats.lost + stats.push;
    const own = ideas.filter((i) => (i.handicapperId === h.id && i.attribution === 'own') || (i.guestId === h.id && i.attribution !== 'lean'));
    const recent = own.filter((i) => i.legs.some((l) => Date.parse(l.game.startsAt) >= since)).length;
    const openBets = own.filter((i) => isOpen(i, now)).map((i) => ({ kind: kindOf(i.betType), start: firstStart(i) })).sort((a, b) => a.start - b.start);
    const open = openBets.map((b) => b.start);
    return {
      h, stats, streak, graded,
      winPct: stats.won + stats.lost ? stats.won / (stats.won + stats.lost) : null,
      last10Pct: streak.lastN.won + streak.lastN.lost ? streak.lastN.won / (streak.lastN.won + streak.lastN.lost) : null,
      recent,
      sports: [...new Set(stats.sports.map((s) => groupOf(s.key)))],
      open: open.length,
      nextStart: open.length ? new Date(open[0]).toISOString() : null,
      openBets,
    };
  });
}

export function filterCappers(rows: CapperRow[], f: CapperFilter, following: string[]): CapperRow[] {
  return rows.filter((r) =>
    (f.following === 'all' || following.includes(r.h.id))
    && (!f.sports.length || r.sports.some((s) => f.sports.includes(s)))
    && (f.source === 'any' || r.h.sources.some((s) => s.kind === f.source))
    && (!f.streakOnly || r.streak.hot)
    && (!f.openOnly || r.open > 0)
    && (!f.coldOnly || r.streak.cold)
    && (!f.betTypes?.length || openOf(r, f.betTypes).count > 0)
    && (!f.minGraded || r.graded >= MIN_GRADED));
}

const byNum = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);
const enough = (r: CapperRow) => (r.graded >= MIN_GRADED ? 1 : 0);
const runOf = (r: CapperRow) => (r.streak.run?.kind === 'won' ? r.streak.run.length : 0);
const lossRunOf = (r: CapperRow) => (r.streak.run?.kind === 'lost' ? r.streak.run.length : 0);
/** Worst first; nothing graded sinks to the bottom. */
const byWorst = (a: number | null, b: number | null) => (a ?? 2) - (b ?? 2);

export function sortCappers(rows: CapperRow[], sort: CapperSort): CapperRow[] {
  const cmp: Record<CapperSort, (a: CapperRow, b: CapperRow) => number> = {
    hot: (a, b) => runOf(b) - runOf(a) || byNum(a.last10Pct, b.last10Pct) || b.graded - a.graded,
    cold: (a, b) => lossRunOf(b) - lossRunOf(a) || byWorst(a.last10Pct, b.last10Pct) || b.graded - a.graded,
    last10: (a, b) => (b.streak.last.length >= 5 ? 1 : 0) - (a.streak.last.length >= 5 ? 1 : 0) || byNum(a.last10Pct, b.last10Pct) || b.graded - a.graded,
    winPct: (a, b) => enough(b) - enough(a) || byNum(a.winPct, b.winPct) || b.graded - a.graded,
    wins: (a, b) => (b.stats.won - b.stats.lost) - (a.stats.won - a.stats.lost) || b.stats.won - a.stats.won,
    active: (a, b) => b.recent - a.recent || b.stats.total - a.stats.total,
    followers: (a, b) => b.h.followers - a.h.followers,
    name: (a, b) => a.h.name.localeCompare(b.h.name),
  };
  return [...rows].sort((a, b) => cmp[sort](a, b) || a.h.name.localeCompare(b.h.name));
}
