import type { BetType, BookId } from './types';

export const fmtPrice = (p: number) => (p > 0 ? `+${p}` : `${p}`);

/** Spreads carry a sign (+3.5); totals and props don't (47, 27.5). */
export const fmtLine = (l: number | null, betType?: BetType) =>
  l === null ? '' : betType === 'total' || betType === 'player_prop' ? `${l}` : l > 0 ? `+${l}` : `${l}`;

export const fmtTimestamp = (t: number) => {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
};

export const fmtCount = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : `${n}`;

const ET = 'America/New_York';

export const fmtKickoff = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: ET });

export const fmtAgo = (iso: string, now: number) => {
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h`;
  return new Date(iso).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', timeZone: ET });
};

export const BOOKS: Record<BookId, { name: string; short: string; color: string }> = {
  draftkings: { name: 'DraftKings', short: 'DK', color: '#53D337' },
  fanduel: { name: 'FanDuel', short: 'FD', color: '#1493FF' },
  betmgm: { name: 'BetMGM', short: 'MGM', color: '#B9975B' },
  caesars: { name: 'Caesars', short: 'CZR', color: '#1F6F5C' },
};

export const BET_TYPE_LABEL: Record<BetType, string> = {
  spread: 'Spread',
  moneyline: 'Moneyline',
  total: 'Total',
  player_prop: 'Player prop',
  anytime_td: 'Anytime TD',
  teaser: 'Teaser',
  parlay: 'Parlay',
};

export const implied = (p: number) => (p > 0 ? 100 / (p + 100) : -p / (-p + 100));
