/**
 * Live games from Supabase: the engine (`pnpm live-games`) polls TheRundown while a game
 * on the board is on and writes `games` (score, status, clock, quarter scores) and
 * `game_plays` (the play-by-play). The app reads them as signed-in users and follows
 * Realtime, so the Game screen and the Board move without a reload.
 *
 * The rows become a GameFeed (domain/game.ts) with `live` set, so the Game screen keeps
 * using stateAt / trackLeg exactly as it does for the saved fixtures. Demo and Storybook
 * never call this (no network there): they use the fixtures, or rows passed in directly.
 */
import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Game } from '../domain/types';
import type { GameFeed, Play, SpreadPoint } from '../domain/game';
import { isFinalStatus } from '../domain/game';
import { supabase, supabaseConfigured } from './supabase';

/** A `games` row. */
export interface GameRow {
  rundown_event_id: string;
  sport: string;
  away_name: string;
  home_name: string;
  away_abbr: string;
  home_abbr: string;
  starts_at: string;
  status: string | null;
  score_away: number | null;
  score_home: number | null;
  period: number | null;
  clock: string | null;
  situation: string | null;
  by_period: { away: number[]; home: number[] } | null;
  venue: string | null;
  broadcast: string | null;
  spread_history: { book: string; side: string; points: SpreadPoint[] } | null;
  updated_at: string;
}

/** A `game_plays` row. */
export interface GamePlayRow {
  event_id: string;
  seq: number;
  q: number;
  clock: string | null;
  team: string | null;
  type: string;
  text: string;
  scoring: boolean;
  score_away: number;
  score_home: number;
  at: string | null;
  yards: number | null;
  situation: string | null;
  players: { name: string; role: string }[] | null;
}

export const GAME_COLS =
  'rundown_event_id, sport, away_name, home_name, away_abbr, home_abbr, starts_at, status, score_away, score_home, period, clock, situation, by_period, venue, broadcast, spread_history, updated_at';
const PLAY_COLS = 'event_id, seq, q, clock, team, type, text, scoring, score_away, score_home, at, yards, situation, players';

export const rowToPlay = (r: GamePlayRow): Play => ({
  seq: r.seq,
  q: r.q,
  clock: r.clock ?? '',
  team: r.team,
  type: r.type,
  text: r.text,
  scoring: r.scoring,
  score: [r.score_away, r.score_home],
  // Postgres says +00:00; the saved feeds (and TheRundown) say Z.
  at: r.at ? new Date(r.at).toISOString().replace(/\.000Z$/, 'Z') : '',
  yards: r.yards,
  situation: r.situation,
  players: r.players ?? [],
});

/**
 * The Game screen's feed from the rows. `game` (the bets' own view of the game) keeps the
 * names, abbreviations and kickoff the legs use, so isOnGame() lines the bets up with it.
 */
/** Sports whose whole play-by-play the engine stores (elsewhere it keeps the score only). */
export const PLAY_BY_PLAY_SPORTS = new Set(['NFL', 'NCAAF']);

export function feedFromRows(row: GameRow, plays: GamePlayRow[], game?: Game): GameFeed {
  // Outside football any play rows are partial (the engine reads only the newest play there).
  if (!PLAY_BY_PLAY_SPORTS.has(row.sport)) plays = [];
  const score = row.score_away === null || row.score_home === null ? null : { away: row.score_away, home: row.score_home };
  return {
    source: 'TheRundown',
    event_id: row.rundown_event_id,
    fetched_at: row.updated_at,
    sport: row.sport,
    away: { name: game?.away ?? row.away_name, abbr: game?.awayAbbr ?? row.away_abbr },
    home: { name: game?.home ?? row.home_name, abbr: game?.homeAbbr ?? row.home_abbr },
    starts_at: game?.startsAt ?? row.starts_at,
    venue: row.venue,
    broadcast: row.broadcast,
    status: row.status,
    final: { away: score?.away ?? null, home: score?.home ?? null },
    by_period: row.by_period ?? { away: [], home: [] },
    spread_history: row.spread_history ?? { book: 'draftkings', side: game?.homeAbbr ?? row.home_abbr, points: [] },
    plays: [...plays].sort((a, b) => a.seq - b.seq).map(rowToPlay),
    live: {
      status: row.status,
      score,
      period: row.period,
      clock: row.clock,
      situation: row.situation,
      byPeriod: row.by_period ?? { away: [], home: [] },
      updatedAt: row.updated_at,
    },
  };
}

/** Kickoffs can drift a little between the bets and TheRundown; a doubleheader is hours apart. */
const SAME_GAME_MS = 6 * 3600 * 1000;

/** The `games` row for a game on the board: same sport and teams, the nearest kickoff within 6 hours. */
export function rowFor(game: Game, rows: GameRow[]): GameRow | undefined {
  const t = Date.parse(game.startsAt);
  let best: GameRow | undefined;
  for (const r of rows) {
    if (r.sport !== game.sport || r.away_abbr !== game.awayAbbr || r.home_abbr !== game.homeAbbr) continue;
    const d = Math.abs(Date.parse(r.starts_at) - t);
    if (d <= SAME_GAME_MS && (!best || d < Math.abs(Date.parse(best.starts_at) - t))) best = r;
  }
  return best;
}

export type LiveChip = { kind: 'live' | 'final'; label: string; score: string };

/** The Board's chip for a game: "LIVE · Q3 7:12 · FSU 14–10 LOU", or the final. Nothing before kickoff. */
export function liveChip(row: GameRow | undefined): LiveChip | null {
  if (!row || row.score_away === null || row.score_home === null) return null;
  const score = `${row.away_abbr} ${row.score_away}–${row.score_home} ${row.home_abbr}`;
  if (isFinalStatus(row.status)) return { kind: 'final', label: row.status === 'STATUS_FINAL_OT' ? 'Final/OT' : 'Final', score };
  if (!row.status || row.status === 'STATUS_SCHEDULED' || /CANCELED|CANCELLED|POSTPONED/.test(row.status)) return null;
  const p = row.period;
  const period = !p ? '' : row.sport === 'MLB' ? `Inn ${p}` : row.sport === 'NHL' ? (p <= 3 ? `P${p}` : 'OT') : p <= 4 ? `Q${p}` : 'OT';
  const label = row.status === 'STATUS_HALFTIME' ? 'Half' : [period, row.sport === 'MLB' ? '' : (row.clock ?? '')].filter(Boolean).join(' ');
  return { kind: 'live', label: label || 'Live', score };
}

/** Upsert rows by key: an incoming row replaces the one it matches unless `older` says it is stale. */
export function mergeRows<T>(rows: T[], incoming: T[], key: (r: T) => string, older: (a: T, b: T) => boolean = () => false): T[] {
  const by = new Map(rows.map((r) => [key(r), r]));
  for (const r of incoming) {
    const had = by.get(key(r));
    if (!had || !older(r, had)) by.set(key(r), r);
  }
  return [...by.values()];
}

const gameId = (r: GameRow) => r.rundown_event_id;
/** A fetched row must not overwrite a newer one that Realtime already delivered. */
const olderGame = (a: GameRow, b: GameRow) => Date.parse(a.updated_at) < Date.parse(b.updated_at);

// ---- Supabase ------------------------------------------------------------------------

/** Games from the last two weeks and the coming days (the Board's range). */
export async function fetchGames(sb: SupabaseClient, now = Date.now()): Promise<GameRow[]> {
  const since = new Date(now - 14 * 86400000).toISOString();
  const { data, error } = await sb.from('games').select(GAME_COLS).gte('starts_at', since).order('starts_at').limit(1000);
  if (error) throw new Error(`games: ${error.message}`);
  return (data ?? []) as GameRow[];
}

export async function fetchPlays(sb: SupabaseClient, eventId: string): Promise<GamePlayRow[]> {
  const out: GamePlayRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('game_plays').select(PLAY_COLS).eq('event_id', eventId).order('seq').range(from, from + 999);
    if (error) throw new Error(`plays: ${error.message}`);
    out.push(...((data ?? []) as GamePlayRow[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Follow Realtime on a table (RLS applies), after refreshing its token from the Clerk session. */
function follow<T>(sb: SupabaseClient, table: 'games' | 'game_plays', filter: string | undefined, onRow: (r: T) => void, onStatus?: (s: string) => void) {
  let closed = false;
  const channel = sb
    .channel(`${table}:${filter ?? 'all'}:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table, ...(filter ? { filter } : {}) }, (p) => onRow(p.new as T))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table, ...(filter ? { filter } : {}) }, (p) => onRow(p.new as T));
  void sb.realtime
    .setAuth()
    .catch(() => undefined)
    .then(() => {
      if (!closed) channel.subscribe((status) => onStatus?.(status));
    });
  return () => {
    closed = true;
    void sb.removeChannel(channel);
  };
}

export const subscribeGames = (sb: SupabaseClient, onRow: (r: GameRow) => void, onStatus?: (s: string) => void) => follow<GameRow>(sb, 'games', undefined, onRow, onStatus);
export const subscribePlays = (sb: SupabaseClient, eventId: string, onRow: (r: GamePlayRow) => void, onStatus?: (s: string) => void) =>
  follow<GamePlayRow>(sb, 'game_plays', `event_id=eq.${eventId}`, onRow, onStatus);

// ---- hooks ---------------------------------------------------------------------------

/**
 * Bumps when the app comes back: the tab is visible again, the page is restored from the back/forward
 * cache, or the network returns. A phone pauses Realtime in the background and never replays what it
 * missed, so the hooks below refetch (and rejoin) on every bump — a game that went final while the
 * phone slept shows Final, not the score it had when you left.
 */
/** Calls `bump` when the app comes back (see useResumeTick). Returns the cleanup. */
export function watchResume(
  doc: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>,
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  bump: () => void,
): () => void {
  const onVisible = () => {
    if (!doc.hidden) bump();
  };
  const onShow = (e: Event) => {
    if ((e as PageTransitionEvent).persisted) bump();
  };
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('pageshow', onShow);
  win.addEventListener('online', bump);
  return () => {
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('pageshow', onShow);
    win.removeEventListener('online', bump);
  };
}

export function useResumeTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    return watchResume(document, window, () => setTick((t) => t + 1));
  }, []);
  return tick;
}

/**
 * Every recent `games` row, kept current by Realtime. Idle (no network) unless `active`.
 * Refetches when the app resumes and whenever `refreshKey` changes (pull to refresh, opening a game).
 */
export function useLiveGames(active: boolean, refreshKey: number | string = 0) {
  const on = active && supabaseConfigured;
  const resumed = useResumeTick();
  const [rows, setRows] = useState<GameRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    const sb = supabase();
    let alive = true;
    fetchGames(sb)
      .then((r) => alive && setRows((cur) => mergeRows(cur, r, gameId, olderGame)))
      .catch((e: Error) => alive && setError(e.message));
    const stop = subscribeGames(sb, (r) => alive && setRows((cur) => mergeRows(cur, [r], gameId, olderGame)));
    return () => {
      alive = false;
      stop();
    };
  }, [on, resumed, refreshKey]);
  return { rows: on ? rows : [], error };
}

/** One game's plays, kept current by Realtime. Idle without an event id. Refetches like useLiveGames. */
export function useLivePlays(eventId: string | null, refreshKey = 0) {
  const resumed = useResumeTick();
  const [state, setState] = useState<{ id: string | null; rows: GamePlayRow[]; loaded: boolean }>({ id: null, rows: [], loaded: false });
  useEffect(() => {
    if (!eventId || !supabaseConfigured) return;
    const sb = supabase();
    let alive = true;
    const key = (r: GamePlayRow) => String(r.seq);
    // Rows for another game (the previous route) are dropped, never merged.
    const mine = (s: typeof state) => (s.id === eventId ? s.rows : []);
    const stop = subscribePlays(sb, eventId, (r) => alive && setState((s) => ({ id: eventId, rows: mergeRows(mine(s), [r], key), loaded: s.id === eventId && s.loaded })));
    fetchPlays(sb, eventId)
      .then((rows) => alive && setState((s) => ({ id: eventId, rows: mergeRows(rows, mine(s), key), loaded: true })))
      .catch(() => alive && setState((s) => ({ id: eventId, rows: mine(s), loaded: true })));
    return () => {
      alive = false;
      stop();
    };
  }, [eventId, resumed, refreshKey]);
  const rows = useMemo(() => (state.id === eventId ? state.rows : []), [state, eventId]);
  return { rows, loading: !!eventId && !(state.id === eventId && state.loaded) };
}

const subscribePlaysIn = (sb: SupabaseClient, eventIds: string[], onRow: (r: GamePlayRow) => void) =>
  follow<GamePlayRow>(sb, 'game_plays', `event_id=in.(${eventIds.join(',')})`, onRow);

/**
 * Several games' plays at once — the Feed's Live tab, one entry per event id — kept current by
 * Realtime and refetched like useLivePlays. Idle with no ids.
 */
export function useLivePlaysFor(eventIds: string[], refreshKey: number | string = 0): Record<string, GamePlayRow[]> {
  const resumed = useResumeTick();
  const key = [...new Set(eventIds)].sort().join(',');
  const [byEvent, setByEvent] = useState<Record<string, GamePlayRow[]>>({});
  useEffect(() => {
    if (!key || !supabaseConfigured) return;
    const ids = key.split(',');
    const sb = supabase();
    let alive = true;
    const add = (rows: GamePlayRow[]) =>
      setByEvent((cur) => {
        const next: Record<string, GamePlayRow[]> = {};
        for (const id of ids) next[id] = cur[id] ?? [];
        for (const id of ids) {
          const mine = rows.filter((r) => r.event_id === id);
          if (mine.length) next[id] = mergeRows(next[id], mine, (r) => String(r.seq));
        }
        return next;
      });
    const stop = subscribePlaysIn(sb, ids, (r) => alive && add([r]));
    void Promise.all(ids.map((id) => fetchPlays(sb, id).catch(() => [] as GamePlayRow[]))).then((all) => alive && add(all.flat()));
    return () => {
      alive = false;
      stop();
    };
  }, [key, resumed, refreshKey]);
  return useMemo(() => Object.fromEntries((key ? key.split(',') : []).map((id) => [id, byEvent[id] ?? []])), [byEvent, key]);
}
