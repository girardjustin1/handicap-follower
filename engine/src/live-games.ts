/**
 * Live scores and play-by-play for the games on the board, from TheRundown into
 * Supabase (`games`, `game_plays`), so the app's Game screen and Board update live.
 *
 *   pnpm live-games --once        one pass, then exit (what launchd runs every 2 minutes)
 *   pnpm live-games               keep polling every 2 minutes until nothing is live or near kickoff
 *   pnpm live-games --dry-run     fetch and print what would be written; write nothing (still billed)
 *   pnpm live-games --event <id>  one pass for just this board event, whatever its kickoff (a backfill / test)
 *
 * Which games: TheRundown events of confirmed ideas' legs, from 30 minutes before kickoff
 * until the game is final (or cancelled / postponed). A game that is still not final 8
 * hours after kickoff is dropped. Finals are never asked about again.
 *
 * Cost (TheRundown bills per data point, header x-datapoints):
 *   * play-by-play is fetched with `after_sequence=<last stored seq>`: only new plays come
 *     back, billed one point each, and an empty answer costs nothing. Football (NFL,
 *     NCAAF) stores every play. Other sports ask for `limit=1` — just the newest play, for
 *     the score (not stored) — since their play-by-play (every pitch, every basket) would
 *     cost hundreds of points a game.
 *   * the event itself (status, period, clock, down & distance, quarter scores, venue, TV)
 *     costs 3 and is fetched only when needed: the first time, every 10 minutes as a
 *     heartbeat, when a new period starts or a play looks like the end of a period / game,
 *     and pre-game at most every 10 minutes.
 *   * one football game ≈ its plays (~180) + ~25 event reads (~75) ≈ 250–300 points.
 * Each call's points go to out/cache/rundown/ledger.jsonl (shared with match.ts), each
 * run's to out/live-games/runs.jsonl, and the day's per-game totals to
 * out/live-games/day-YYYY-MM-DD.json.
 *
 * State (out/cache/live-games/state.json): per event, the last stored play sequence, when
 * the event was last read, its period and status, and an error backoff. Lost state is
 * rebuilt from the database (the newest stored play), so a run never refetches plays it
 * already has. Writes are upserts on the primary keys: idempotent, safe every 2 minutes.
 *
 * The launchd script (~/Library/Application Support/ROAR/live-games-run.sh) reads
 * out/cache/live-games/next-wake (epoch seconds of the next time a run is needed — now if
 * a game is live, else 30 minutes before the next kickoff) so it can exit without starting
 * node or calling anything when no game is near.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { displayAbbr } from './match.ts';
import { rest, selectAll } from './supabase.ts';

try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // Keys may come from the environment (tests need none).
}

const API = 'https://therundown.io/api/v2';
const OUT = new URL('../out/live-games/', import.meta.url);
const CACHE = new URL('../out/cache/live-games/', import.meta.url);
const STATE = new URL('state.json', CACHE);
const WAKE = new URL('next-wake', CACHE);
const LEDGER = new URL('../out/cache/rundown/ledger.jsonl', import.meta.url);

/** Start polling this long before kickoff. */
export const PRE_MS = 30 * 60 * 1000;
/** Give up on a game that is still not final this long after kickoff. */
export const MAX_GAME_MS = 8 * 3600 * 1000;
/** Re-read the event (status, clock, quarter scores) at least this often while live. */
export const HEARTBEAT_MS = 10 * 60 * 1000;
/** How often launchd runs us; also the loop interval without --once. */
export const INTERVAL_MS = 120 * 1000;
const FOOTBALL = new Set(['NFL', 'NCAAF']);
const DONE = /^STATUS_(FINAL|CANCELED|CANCELLED|POSTPONED|ABANDONED|FORFEIT)/;
export const isDone = (status: string | null | undefined) => !!status && DONE.test(status);
export const isFinal = (status: string | null | undefined) => !!status && /^STATUS_FINAL/.test(status);

// ---- TheRundown shapes -------------------------------------------------------------

export interface RawPlay {
  sequence: number;
  team_id?: number;
  period: number;
  type: string;
  description?: string;
  scoring_play?: boolean;
  score_away_after?: number;
  score_home_after?: number;
  display_clock?: string;
  occurred_at?: string;
  participants?: { name: string; role: string; team_id?: number }[];
  football?: { stat_yardage?: number; start_down_distance_text?: string };
}
export interface PlaysBody { plays?: RawPlay[]; latest_sequence?: number }
export interface RawTeam { team_id: number; name: string; mascot: string; abbreviation: string; is_away: boolean; is_home: boolean }
export interface RawEvent {
  event_id: string;
  event_date: string;
  teams?: RawTeam[];
  teams_normalized?: RawTeam[];
  score?: {
    event_status?: string;
    score_away?: number;
    score_home?: number;
    score_away_by_period?: number[];
    score_home_by_period?: number[];
    venue_name?: string;
    venue_location?: string;
    broadcast?: string;
    display_clock?: string;
    game_period?: number;
  };
  live_game_state?: { period?: number; display_clock?: string; football?: { down_distance_text?: string } } | null;
}

// ---- database rows -----------------------------------------------------------------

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
  by_period: { away: number[]; home: number[] };
  venue: string | null;
  broadcast: string | null;
  updated_at: string;
}
export interface PlayRow {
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
  players: { name: string; role: string }[];
}
/** What the board says about one event (from its legs). */
export interface BoardGame { event_id: string; sport: string; away: string | null; home: string | null; away_abbr: string | null; home_abbr: string | null; starts_at: string }

export interface EventState {
  last_seq: number;
  /** When the event itself was last read. */
  event_at: string | null;
  period: number | null;
  status: string | null;
  errors: number;
  retry_at: string | null;
  /** TheRundown team id → display abbreviation, from the last event read. */
  teams?: Record<string, string>;
}
export interface State { events: Record<string, EventState> }
const fresh = (): EventState => ({ last_seq: 0, event_at: null, period: null, status: null, errors: 0, retry_at: null });

// ---- pure pieces (tested) ----------------------------------------------------------

const teamsOf = (ev: RawEvent) => ev.teams_normalized?.length ? ev.teams_normalized : (ev.teams ?? []);

/** Display abbreviations by TheRundown team id — the board's (the bets') when it has them. */
export function abbrsFor(ev: RawEvent, board: Pick<BoardGame, 'sport' | 'away_abbr' | 'home_abbr'>) {
  const t = teamsOf(ev);
  const away = t.find((x) => x.is_away);
  const home = t.find((x) => x.is_home);
  return {
    away: away ? { id: away.team_id, name: `${away.name} ${away.mascot}`.trim(), abbr: board.away_abbr ?? displayAbbr(board.sport, away.abbreviation) } : null,
    home: home ? { id: home.team_id, name: `${home.name} ${home.mascot}`.trim(), abbr: board.home_abbr ?? displayAbbr(board.sport, home.abbreviation) } : null,
  };
}

export function toPlayRow(eventId: string, p: RawPlay, abbrOf: (teamId?: number) => string | null): PlayRow {
  return {
    event_id: eventId,
    seq: p.sequence,
    q: p.period,
    clock: p.display_clock ?? null,
    team: abbrOf(p.team_id),
    type: p.type,
    text: p.description ?? '',
    scoring: !!p.scoring_play,
    score_away: p.score_away_after ?? 0,
    score_home: p.score_home_after ?? 0,
    at: p.occurred_at ?? null,
    yards: p.football?.stat_yardage ?? null,
    situation: p.football?.start_down_distance_text ?? null,
    players: (p.participants ?? []).map((x) => ({ name: x.name, role: x.role })),
  };
}

/**
 * Quarter scores carried forward by new plays: each play's points (its score minus the
 * running score) go to its period. Used between event reads; an event read replaces it.
 */
export function advanceByPeriod(prev: { away: number[]; home: number[] }, prevScore: [number, number], plays: Pick<PlayRow, 'q' | 'score_away' | 'score_home'>[]) {
  const away = [...prev.away];
  const home = [...prev.home];
  let [a, h] = prevScore;
  for (const p of plays) {
    while (away.length < p.q) away.push(0);
    while (home.length < p.q) home.push(0);
    away[p.q - 1] += p.score_away - a;
    home[p.q - 1] += p.score_home - h;
    a = p.score_away;
    h = p.score_home;
  }
  return { away, home };
}

/** Does this poll need the event read (3 points) as well as the plays? */
export function needsEvent(st: EventState, now: number, opts: { kickoff: number; newPlays: Pick<RawPlay, 'period' | 'type'>[]; haveRow: boolean }) {
  if (!opts.haveRow || !st.event_at) return true;
  const age = now - Date.parse(st.event_at);
  if (age >= HEARTBEAT_MS) return true;
  if (now < opts.kickoff) return false; // pre-game: the heartbeat is enough
  if (opts.newPlays.length && (!st.status || st.status === 'STATUS_SCHEDULED')) return true; // it just started
  if (opts.newPlays.some((p) => st.period !== null && p.period !== st.period)) return true;
  if (opts.newPlays.some((p) => /end|final|game_over/i.test(p.type))) return true;
  return false;
}

/** After a failed call: wait 2, 4, 8 … minutes (at most 30) before asking about that event again. */
export function backoff(st: EventState, now: number): EventState {
  const errors = st.errors + 1;
  const wait = Math.min(30 * 60 * 1000, INTERVAL_MS * 2 ** (errors - 1));
  return { ...st, errors, retry_at: new Date(now + wait).toISOString() };
}

/** Which board games to poll now: from 30 minutes before kickoff to final, never past 8 hours. */
export function dueGames(board: BoardGame[], rows: Map<string, Pick<GameRow, 'status'>>, state: State, now: number) {
  return board.filter((g) => {
    const k = Date.parse(g.starts_at);
    if (now < k - PRE_MS || now > k + MAX_GAME_MS) return false;
    const st = state.events[g.event_id];
    if (isDone(rows.get(g.event_id)?.status ?? st?.status)) return false;
    if (st?.retry_at && Date.parse(st.retry_at) > now) return false;
    return true;
  });
}

/** Epoch seconds of the next time a run is needed: now while anything is due, else 30 minutes before the next kickoff. */
export function nextWake(board: BoardGame[], rows: Map<string, Pick<GameRow, 'status'>>, state: State, now: number) {
  const open = board.filter((g) => !isDone(rows.get(g.event_id)?.status ?? state.events[g.event_id]?.status) && now <= Date.parse(g.starts_at) + MAX_GAME_MS);
  if (!open.length) return Math.floor((now + 6 * 3600 * 1000) / 1000);
  const t = Math.min(...open.map((g) => Math.max(now, Date.parse(g.starts_at) - PRE_MS)));
  return Math.floor(t / 1000);
}

/** The plays call: only plays after the last stored one; outside football, just the newest. */
export const playsPath = (eventId: string, afterSeq: number, football: boolean, before?: number) =>
  `events/${eventId}/plays?limit=${football ? 500 : 1}${afterSeq > 0 ? `&after_sequence=${afterSeq}` : ''}${before ? `&before_sequence=${before}` : ''}`;

/** The games row from an event read (and the board's names for the teams). */
export function rowFromEvent(ev: RawEvent, board: BoardGame, prev: GameRow | null, now: string): GameRow {
  const { away, home } = abbrsFor(ev, board);
  const s = ev.score ?? {};
  const live = ev.live_game_state ?? null;
  return {
    rundown_event_id: ev.event_id,
    sport: board.sport,
    away_name: away?.name ?? board.away ?? prev?.away_name ?? 'Away',
    home_name: home?.name ?? board.home ?? prev?.home_name ?? 'Home',
    away_abbr: away?.abbr ?? board.away_abbr ?? prev?.away_abbr ?? 'AWAY',
    home_abbr: home?.abbr ?? board.home_abbr ?? prev?.home_abbr ?? 'HOME',
    starts_at: ev.event_date ?? board.starts_at,
    status: s.event_status ?? prev?.status ?? null,
    score_away: typeof s.score_away === 'number' ? s.score_away : (prev?.score_away ?? null),
    score_home: typeof s.score_home === 'number' ? s.score_home : (prev?.score_home ?? null),
    // Before the start TheRundown says period 0; baseball has no clock ("0.00").
    period: (live?.period ?? s.game_period ?? prev?.period) || null,
    clock: board.sport === 'MLB' ? null : (live?.display_clock ?? s.display_clock ?? prev?.clock ?? null),
    situation: isDone(s.event_status) ? null : (live?.football?.down_distance_text ?? null),
    by_period: { away: s.score_away_by_period ?? prev?.by_period.away ?? [], home: s.score_home_by_period ?? prev?.by_period.home ?? [] },
    venue: s.venue_name ? `${s.venue_name}${s.venue_location ? `, ${s.venue_location}` : ''}` : (prev?.venue ?? null),
    broadcast: s.broadcast ?? prev?.broadcast ?? null,
    updated_at: now,
  };
}

/** The games row moved forward by new plays alone (no event read this poll). */
export function rowFromPlays(prev: GameRow, plays: PlayRow[], now: string): GameRow {
  if (!plays.length) return prev;
  const last = [...plays].sort((a, b) => a.seq - b.seq).at(-1)!;
  const prevScore: [number, number] = [prev.score_away ?? 0, prev.score_home ?? 0];
  return {
    ...prev,
    status: prev.status && !isDone(prev.status) && prev.status !== 'STATUS_SCHEDULED' ? prev.status : 'STATUS_IN_PROGRESS',
    score_away: last.score_away,
    score_home: last.score_home,
    period: last.q,
    clock: prev.sport === 'MLB' ? null : (last.clock ?? prev.clock),
    // The down & distance read with the event is out of date once a new play is in.
    situation: null,
    by_period: advanceByPeriod(prev.by_period, prevScore, plays),
    updated_at: now,
  };
}

// ---- TheRundown client (never cached: live data) -----------------------------------

let datapoints = 0;
export const datapointsUsed = () => datapoints;
export type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

export async function rundown<T>(path: string, f: Fetch = fetch, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<{ body: T; points: number }> {
  const key = process.env.THERUNDOWN_API_KEY;
  if (!key) throw new Error('THERUNDOWN_API_KEY is not set');
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await f(`${API}/${path}`, { headers: { 'X-TheRundown-Key': key }, signal: AbortSignal.timeout(20000) });
    if (res.status !== 429 || attempt >= 4) break;
    await sleep(Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt);
  }
  const points = Number(res.headers.get('x-datapoints') ?? 0);
  datapoints += points;
  // A local ledger of what each real call cost (path only, never the key).
  if (f === fetch) try {
    mkdirSync(new URL('./', LEDGER), { recursive: true });
    appendFileSync(LEDGER, `${JSON.stringify({ at: new Date().toISOString(), path, status: res.status, datapoints: points })}\n`);
  } catch {
    // The ledger is a convenience.
  }
  if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
  return { body: (await res.json()) as T, points };
}

/** New plays since `afterSeq`. Football pages back if more than 500 came in since the last poll. */
export async function newPlays(eventId: string, afterSeq: number, football: boolean, get: <T>(p: string) => Promise<T>) {
  const first = await get<PlaysBody>(playsPath(eventId, afterSeq, football));
  const out = [...(first.plays ?? [])];
  if (football) {
    let batch = first.plays ?? [];
    while (batch.length === 500) {
      const low = Math.min(...batch.map((p) => p.sequence));
      if (low <= afterSeq + 1) break;
      batch = (await get<PlaysBody>(playsPath(eventId, afterSeq, true, low))).plays ?? [];
      out.push(...batch);
    }
  }
  const seen = new Set<number>();
  return out.filter((p) => p.sequence > afterSeq && !seen.has(p.sequence) && (seen.add(p.sequence), true)).sort((a, b) => a.sequence - b.sequence);
}

// ---- one pass ----------------------------------------------------------------------

function readJson<T>(url: URL, fallback: T): T {
  try {
    return JSON.parse(readFileSync(url, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

interface LegRow { sport: string; away: string | null; home: string | null; away_abbr: string | null; home_abbr: string | null; starts_at: string; rundown_event_id: string }

async function boardGames(now: number, only?: string): Promise<BoardGame[]> {
  const from = new Date(now - MAX_GAME_MS - 3600 * 1000).toISOString();
  const to = new Date(now + 36 * 3600 * 1000).toISOString();
  const legs = await selectAll<LegRow>(
    'bet_legs?select=sport,away,home,away_abbr,home_abbr,starts_at,rundown_event_id,bet_ideas!inner(review_status)&bet_ideas.review_status=eq.confirmed' +
      `&rundown_event_id=not.is.null${only ? `&rundown_event_id=eq.${only}` : `&starts_at=gt.${from}&starts_at=lt.${to}`}&order=starts_at`,
  );
  const by = new Map<string, BoardGame>();
  for (const l of legs) {
    if (!by.has(l.rundown_event_id)) by.set(l.rundown_event_id, { event_id: l.rundown_event_id, sport: l.sport, away: l.away, home: l.home, away_abbr: l.away_abbr, home_abbr: l.home_abbr, starts_at: l.starts_at });
  }
  return [...by.values()];
}

export interface PollResult { event_id: string; matchup: string; points: number; event_read: boolean; new_plays: number; status: string | null; score: string; error?: string }

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry-run');
  const once = args.includes('--once') || dry || args.includes('--event');
  const ei = args.indexOf('--event');
  const only = ei >= 0 ? args[ei + 1] : undefined;
  if (ei >= 0 && !only) throw new Error('--event needs a TheRundown event id');

  for (;;) {
    const anyDue = await pass(dry, only);
    if (once || !anyDue) break;
    await new Promise((r) => setTimeout(r, INTERVAL_MS));
  }
}

async function pass(dry: boolean, only?: string) {
  const started = new Date();
  const now = started.getTime();
  const nowIso = started.toISOString();
  const before = datapoints;
  const state = readJson<State>(STATE, { events: {} });
  const board = await boardGames(now, only);
  const ids = board.map((g) => g.event_id);
  const rows = new Map<string, GameRow>();
  for (let i = 0; i < ids.length; i += 80) {
    for (const r of await selectAll<GameRow>(`games?rundown_event_id=in.(${ids.slice(i, i + 80).join(',')})&select=*`)) rows.set(r.rundown_event_id, r);
  }
  // With --event, poll it whatever its kickoff (a backfill), unless it is already final here.
  const due = only ? board.filter((g) => !isDone(rows.get(g.event_id)?.status)) : dueGames(board, rows, state, now);
  const results: PollResult[] = [];

  for (const g of due) {
    const st0 = state.events[g.event_id] ?? fresh();
    const prev = rows.get(g.event_id) ?? null;
    const football = FOOTBALL.has(g.sport);
    const kickoff = Date.parse(g.starts_at);
    const res: PollResult = { event_id: g.event_id, matchup: `${g.away_abbr ?? '?'} @ ${g.home_abbr ?? '?'}`, points: 0, event_read: false, new_plays: 0, status: prev?.status ?? null, score: '' };
    let st = st0;
    try {
      // Lost state: start after the newest stored play, never from scratch.
      if (!state.events[g.event_id] && prev) {
        const top = await rest<{ seq: number }[]>('GET', `game_plays?event_id=eq.${g.event_id}&select=seq&order=seq.desc&limit=1`, undefined, '');
        st = { ...st, last_seq: top[0]?.seq ?? 0, status: prev.status, period: prev.period };
      }
      const get = async <T,>(p: string) => {
        const r = await rundown<T>(p);
        res.points += r.points;
        return r.body;
      };
      const raw = only || now >= kickoff - 5 * 60 * 1000 ? await newPlays(g.event_id, st.last_seq, football, get) : [];
      let ev: RawEvent | null = null;
      if (needsEvent(st, now, { kickoff, newPlays: raw, haveRow: !!prev })) {
        ev = (await get<{ events?: RawEvent[] }>(`events/${g.event_id}?affiliate_ids=0`)).events?.[0] ?? null;
        res.event_read = true;
      }
      const base = ev ? rowFromEvent(ev, g, prev, nowIso) : prev;
      if (!base) throw new Error('event not found at TheRundown');
      const ab = ev ? abbrsFor(ev, g) : null;
      const abbrOf = (id?: number) => (ab && id !== undefined ? (id === ab.away?.id ? ab.away.abbr : id === ab.home?.id ? ab.home.abbr : null) : null);
      const known = st.teams ?? {};
      const plays = raw.map((p) => toPlayRow(g.event_id, p, ev ? abbrOf : (id) => (id === undefined ? null : (known[String(id)] ?? null))));
      // Outside football only the newest play is fetched, for the score: it is not stored
      // (a one-play "play-by-play" would mislead), but its sequence is remembered.
      const stored = football ? plays : [];
      // Score and clock: the event when it was read (it is the authority), else the newest play.
      let row = ev ? base : rowFromPlays(base, plays, nowIso);
      if (ev && plays.length) {
        const last = plays.at(-1)!;
        // A play newer than the event's clock: keep the event's status but the play's score.
        if (!isDone(row.status)) row = { ...row, score_away: Math.max(row.score_away ?? 0, last.score_away), score_home: Math.max(row.score_home ?? 0, last.score_home) };
      }
      res.new_plays = plays.length;
      res.status = row.status;
      res.score = `${row.away_abbr} ${row.score_away ?? '-'}–${row.score_home ?? '-'} ${row.home_abbr}`;
      // Nothing new (no plays, no event read): no write, so Realtime stays quiet too.
      if (!dry && (ev || plays.length || !prev)) {
        await rest('POST', 'games?on_conflict=rundown_event_id', [row], 'resolution=merge-duplicates,return=minimal');
        for (let i = 0; i < stored.length; i += 500) await rest('POST', 'game_plays?on_conflict=event_id,seq', stored.slice(i, i + 500), 'resolution=merge-duplicates,return=minimal');
      }
      rows.set(g.event_id, row);
      st = {
        last_seq: Math.max(st.last_seq, ...plays.map((p) => p.seq)),
        event_at: ev ? nowIso : st.event_at,
        period: row.period,
        status: row.status,
        errors: 0,
        retry_at: null,
        teams: ab?.away && ab.home ? { [String(ab.away.id)]: ab.away.abbr, [String(ab.home.id)]: ab.home.abbr } : st.teams,
      };
    } catch (e) {
      res.error = e instanceof Error ? e.message : String(e);
      st = backoff(st, now);
    }
    if (!dry) state.events[g.event_id] = st;
    results.push(res);
  }

  const used = datapoints - before;
  for (const r of results) {
    console.log(`  ${r.matchup.padEnd(12)} ${r.error ? `error: ${r.error}` : `${r.score.padEnd(18)} ${String(r.status ?? '').padEnd(20)} +${r.new_plays} plays${r.event_read ? ' · event read' : ''}`} · ${r.points} pts`);
  }
  const wake = nextWake(board, rows, state, now);
  const summary = {
    at: nowIso, dry_run: dry, board_games: board.length, polled: results.length, errors: results.filter((r) => r.error).length,
    new_plays: results.reduce((n, r) => n + r.new_plays, 0), event_reads: results.filter((r) => r.event_read).length, datapoints: used,
    next_wake: new Date(wake * 1000).toISOString(),
  };
  console.log(`${dry ? 'dry run · ' : ''}${summary.board_games} games on the board · ${summary.polled} polled · ${summary.new_plays} new plays · ${summary.event_reads} event reads · TheRundown data points: ${used} · next run needed ${summary.next_wake}`);
  if (dry) return results.length > 0;

  mkdirSync(CACHE, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  // Forget events whose kickoff is long past (finals are in the database).
  for (const id of Object.keys(state.events)) if (!board.some((g) => g.event_id === id) && state.events[id].event_at && now - Date.parse(state.events[id].event_at!) > 3 * 86400000) delete state.events[id];
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  // A single-event backfill doesn't see the whole board: leave the schedule to the full runs.
  if (!only) writeFileSync(WAKE, `${wake}\n`);
  appendFileSync(new URL('runs.jsonl', OUT), `${JSON.stringify(summary)}\n`);
  // The day's totals per game (US Eastern game day).
  const day = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const dayFile = new URL(`day-${day}.json`, OUT);
  const totals = readJson<{ day: string; datapoints: number; runs: number; games: Record<string, { matchup: string; datapoints: number; plays: number; event_reads: number; status: string | null }> }>(dayFile, { day, datapoints: 0, runs: 0, games: {} });
  totals.datapoints += used;
  totals.runs += 1;
  for (const r of results) {
    const t = (totals.games[r.event_id] ??= { matchup: r.matchup, datapoints: 0, plays: 0, event_reads: 0, status: null });
    t.datapoints += r.points;
    t.plays += r.new_plays;
    t.event_reads += r.event_read ? 1 : 0;
    t.status = r.status;
  }
  writeFileSync(dayFile, JSON.stringify(totals, null, 2));
  return due.some((g) => !isDone(rows.get(g.event_id)?.status));
}


if (import.meta.main) await main();
