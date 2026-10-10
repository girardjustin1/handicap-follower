/**
 * Live scores and play-by-play, TheRundown → Supabase (`games`, `game_plays`): the one
 * implementation of a poll, shared by the two pollers.
 *
 *   * the cloud poller: the `live-games` Edge Function (supabase/functions/live-games),
 *     called by pg_cron every LIVE_INTERVAL_MS (2 minutes) — the primary.
 *   * the Mac poller: `pnpm live-games` (engine/src/live-games.ts), run by launchd every
 *     2 minutes with `--backup` — it polls only when the cloud has gone quiet.
 *
 * Pure TypeScript with no Node or Deno APIs: both import this file as is. Each passes in
 * a PostgREST client (`Db`, service role) and a TheRundown client (`Get`).
 *
 * Which games: TheRundown events of confirmed ideas' legs, from 30 minutes before kickoff
 * until the game is final (or cancelled / postponed). A game that is still not final 8
 * hours after kickoff is dropped. Finals are never asked about again.
 *
 * Cost (TheRundown bills per data point, header x-datapoints):
 *   * play-by-play is fetched with `after_sequence=<last stored seq>`: only new plays come
 *     back, billed one point each, and an empty answer costs nothing. Football (NFL,
 *     NCAAF) stores every play. Other sports ask for `limit=1` — just the newest play, for
 *     the score (not stored).
 *   * the event itself (status, clock, quarter scores, venue, TV) costs 3 and is read only
 *     the first time, every 10 minutes, at a new period or an end-of-period / game play.
 *   * no game due → no TheRundown call at all.
 *
 * Republished games: after a game ends TheRundown can republish its whole play-by-play
 * under new sequence numbers (FSU @ LOU: plays 1–172 came back as 173–345). So
 *   * a forced re-read of a game already final in `games` reads the event only (3 points)
 *     and never fetches plays;
 *   * a new play that repeats one already stored for the event — same (q, clock, team,
 *     type, text) — is a copy: dropped, not written, and counted in the log;
 *   * a fetch that was nothing but copies, of a game that is final or with at least
 *     REPUBLISH_MIN_COPIES of them, marks the game (live_game_state.plays_stopped_at) and
 *     later passes stop fetching its plays (event reads still update the score). A small
 *     re-send during a live game just has its copies dropped; plays keep being fetched.
 *
 * State lives in the database, so either poller can pick up where the other stopped:
 *   * live_game_state  per event: last stored play seq, last event read, period, status,
 *                      error backoff, team ids → abbreviations.
 *   * live_poller      one row: the lease (who may poll now), heartbeat_at (the cloud's
 *                      last successful pass), mac_heartbeat_at, next_wake, last_pass.
 * Writes are upserts on primary keys: idempotent.
 *
 * Never two pollers at once: a pass first claims the lease (`live_poll_claim`, atomic in
 * Postgres) and on finishing keeps it LIVE_HOLD_MS longer (`live_poll_release`), so the
 * other poller cannot poll within a minute of it. The same poller re-claims at once.
 */
import { displayAbbr } from './display-abbr.ts';

/**
 * How often each poller runs: pg_cron calls the Edge Function on this interval (the
 * migration's `*\/2 * * * *`, checked against this by a test) and launchd runs the Mac
 * backup on it (StartInterval 120). Also the error-backoff step.
 */
export const LIVE_INTERVAL_MS = 2 * 60 * 1000;
export const INTERVAL_MS = LIVE_INTERVAL_MS;
/** The pg_cron schedule for LIVE_INTERVAL_MS. */
export const CRON_SCHEDULE = `*/${LIVE_INTERVAL_MS / 60000} * * * *`;
/**
 * The cloud counts as healthy while its last successful pass is this recent: two cloud
 * intervals plus a minute (5 minutes), so one missed or slow run doesn't wake the Mac.
 */
export const CLOUD_HEALTHY_MS = 2 * LIVE_INTERVAL_MS + 60 * 1000;
/** After a pass, the lease is kept this long: the other poller can't start within a minute. */
export const LIVE_HOLD_MS = 60 * 1000;
/** A claim lasts at most this long if the pass never releases it (crash, timeout). */
export const RUN_CAP_MS: Record<Holder, number> = { cloud: 140 * 1000, mac: 115 * 1000 };
/** Start polling this long before kickoff. */
export const PRE_MS = 30 * 60 * 1000;
/** Give up on a game that is still not final this long after kickoff. */
export const MAX_GAME_MS = 8 * 3600 * 1000;
/** Re-read the event (status, clock, quarter scores) at least this often while live. */
export const HEARTBEAT_MS = 10 * 60 * 1000;
/**
 * A fetch of nothing but copies stops a live game's plays fetches only when it held at
 * least this many (a republished game); fewer is a re-send, dropped and polled on.
 */
export const REPUBLISH_MIN_COPIES = 20;
/** Forget a game's state this long after its last event read (finals are in `games`). */
export const FORGET_MS = 3 * 86400 * 1000;
export const API = 'https://therundown.io/api/v2';
const FOOTBALL = new Set(['NFL', 'NCAAF']);
const DONE = /^STATUS_(FINAL|CANCELED|CANCELLED|POSTPONED|ABANDONED|FORFEIT)/;
export const isDone = (status: string | null | undefined) => !!status && DONE.test(status);
export const isFinal = (status: string | null | undefined) => !!status && /^STATUS_FINAL/.test(status);

export type Holder = 'cloud' | 'mac';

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
  /** Set when a whole plays fetch was copies of stored plays: no more plays fetches. */
  plays_stopped_at?: string | null;
}
export interface State { events: Record<string, EventState> }
export const fresh = (): EventState => ({ last_seq: 0, event_at: null, period: null, status: null, errors: 0, retry_at: null });

/** A live_game_state row ⇄ EventState. */
export interface StateRow extends Omit<EventState, 'teams' | 'plays_stopped_at'> { event_id: string; teams: Record<string, string> | null; plays_stopped_at?: string | null; updated_at?: string }
export const stateFromRow = (r: StateRow): EventState => ({
  last_seq: r.last_seq, event_at: r.event_at, period: r.period, status: r.status, errors: r.errors, retry_at: r.retry_at, ...(r.teams ? { teams: r.teams } : {}),
  ...(r.plays_stopped_at ? { plays_stopped_at: r.plays_stopped_at } : {}),
});
export const rowFromState = (event_id: string, s: EventState, now: string): StateRow => ({
  event_id, last_seq: s.last_seq, event_at: s.event_at, period: s.period, status: s.status, errors: s.errors, retry_at: s.retry_at, teams: s.teams ?? null,
  plays_stopped_at: s.plays_stopped_at ?? null, updated_at: now,
});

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

/** What makes two plays the same play, whatever their sequence numbers. */
export type PlayKey = Pick<PlayRow, 'q' | 'clock' | 'team' | 'type' | 'text'>;
const keyOf = (p: PlayKey) => JSON.stringify([p.q, p.clock ?? null, p.type, p.text]);

/**
 * New plays minus copies: a play that repeats one already stored (or an earlier one in
 * this fetch) on (q, clock, team, type, text) is dropped. A team not known on one side
 * (null: no event read yet) matches any team. `allCopies`: the fetch had plays and every
 * one was a copy — TheRundown republished the game.
 */
export function dropCopies(plays: PlayRow[], stored: PlayKey[]) {
  const teams = new Map<string, Set<string | null>>();
  const add = (p: PlayKey) => {
    const k = keyOf(p);
    if (!teams.has(k)) teams.set(k, new Set());
    teams.get(k)!.add(p.team ?? null);
  };
  const isCopy = (p: PlayKey) => {
    const t = teams.get(keyOf(p));
    return !!t && (p.team == null || t.has(null) || t.has(p.team));
  };
  stored.forEach(add);
  const kept: PlayRow[] = [];
  for (const p of plays) {
    if (isCopy(p)) continue;
    add(p);
    kept.push(p);
  }
  return { kept, copies: plays.length - kept.length, allCopies: plays.length > 0 && kept.length === 0 };
}

// ---- the lease and the Mac backup's decision (tested) ------------------------------

/** The live_poller row, as the pollers read it. */
export interface PollerRow {
  holder: Holder | null;
  lease_until: string | null;
  run_until: string | null;
  heartbeat_at: string | null;
  mac_heartbeat_at: string | null;
  cloud_waiting_at: string | null;
  next_wake: string | null;
}

/**
 * Should the Mac backup poll this run? Only when the cloud has gone quiet: no successful
 * cloud pass for CLOUD_HEALTHY_MS. And when the cloud is back and waiting for the Mac's
 * lease, the Mac stands aside for a run so the cloud can take over.
 */
export function backupDecision(row: PollerRow | null, now: number): { poll: boolean; reason: string } {
  const ago = (t: string | null) => (t ? now - Date.parse(t) : Infinity);
  const secs = (ms: number) => `${Math.round(ms / 1000)} s`;
  if (!row) return { poll: true, reason: 'no live_poller row: polling' };
  const hb = ago(row.heartbeat_at);
  if (hb < CLOUD_HEALTHY_MS) return { poll: false, reason: `cloud poller healthy (last pass ${secs(hb)} ago)` };
  if (row.holder === 'mac' && ago(row.cloud_waiting_at) < LIVE_INTERVAL_MS + LIVE_HOLD_MS) {
    return { poll: false, reason: 'cloud poller is back and waiting for the lease: standing aside' };
  }
  return { poll: true, reason: hb === Infinity ? 'cloud poller has never passed: polling' : `cloud poller quiet for ${secs(hb)}: polling` };
}

/** Did a pass succeed (for heartbeat_at)? It finished, and not every game it polled failed. */
export const passOk = (polled: number, errors: number) => polled === 0 || errors < polled;

// ---- clients the pollers pass in ---------------------------------------------------

/** PostgREST with the service role: `rest(method, 'table?query', body, prefer)`. */
export type Db = <T = unknown>(method: string, path: string, body?: unknown, prefer?: string) => Promise<T>;
/** A TheRundown GET (path after /api/v2/), with what it cost. */
export type Get = <T>(path: string) => Promise<{ body: T; points: number }>;
export type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

/**
 * The TheRundown client: retries 429s (Retry-After, else 1, 2, 4, 8 s), reports each
 * call's data points, and fails on other errors with the path only — never the key.
 */
export function rundownClient(key: string | undefined, f: Fetch, opts: { sleep?: (ms: number) => Promise<void>; onCall?: (c: { path: string; status: number; points: number }) => void } = {}): Get {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return async <T,>(path: string) => {
    if (!key) throw new Error('THERUNDOWN_API_KEY is not set');
    let res: Response;
    for (let attempt = 0; ; attempt++) {
      res = await f(`${API}/${path}`, { headers: { 'X-TheRundown-Key': key }, signal: AbortSignal.timeout(20000) });
      if (res.status !== 429 || attempt >= 4) break;
      await res.body?.cancel();
      await sleep(Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt);
    }
    const points = Number(res.headers.get('x-datapoints') ?? 0);
    opts.onCall?.({ path, status: res.status, points });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
    }
    return { body: (await res.json()) as T, points };
  };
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

/** GET every row of a select, 1000 at a time. */
export async function selectAll<T>(db: Db, path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const sep = path.includes('?') ? '&' : '?';
    const page = await db<T[]>('GET', `${path}${sep}limit=1000&offset=${from}`, undefined, '');
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

// ---- one pass ----------------------------------------------------------------------

interface LegRow { sport: string; away: string | null; home: string | null; away_abbr: string | null; home_abbr: string | null; starts_at: string; rundown_event_id: string }

export async function boardGames(db: Db, now: number, only?: string): Promise<BoardGame[]> {
  const from = new Date(now - MAX_GAME_MS - 3600 * 1000).toISOString();
  const to = new Date(now + 36 * 3600 * 1000).toISOString();
  const legs = await selectAll<LegRow>(db,
    'bet_legs?select=sport,away,home,away_abbr,home_abbr,starts_at,rundown_event_id,bet_ideas!inner(review_status)&bet_ideas.review_status=eq.confirmed' +
      `&rundown_event_id=not.is.null${only ? `&rundown_event_id=eq.${encodeURIComponent(only)}` : `&starts_at=gt.${from}&starts_at=lt.${to}`}&order=starts_at`,
  );
  const by = new Map<string, BoardGame>();
  for (const l of legs) {
    if (!by.has(l.rundown_event_id)) by.set(l.rundown_event_id, { event_id: l.rundown_event_id, sport: l.sport, away: l.away, home: l.home, away_abbr: l.away_abbr, home_abbr: l.home_abbr, starts_at: l.starts_at });
  }
  return [...by.values()];
}

export interface PollResult { event_id: string; matchup: string; points: number; event_read: boolean; new_plays: number; copies_dropped: number; status: string | null; score: string; error?: string }
export interface PassSummary {
  at: string; holder: Holder; dry_run: boolean; board_games: number; polled: number; errors: number; new_plays: number; event_reads: number; datapoints: number; next_wake: string;
}
export interface PassOptions {
  holder: Holder;
  /** Fetch and report, write nothing (TheRundown still bills). */
  dry?: boolean;
  /** Just this board event, whatever its kickoff (a backfill / test). */
  only?: string;
  /** With `only`: poll it even if it is already final here. */
  force?: boolean;
  /** Is the TheRundown key there? Without it a due game is not polled (and not backed off). */
  haveKey: boolean;
  now?: number;
  /** One line per notable thing in a pass (copies dropped); the pollers print or log it. */
  log?: (line: string) => void;
}

/** One pass, without the lease: what `live-games --once` did, state from the database. */
export async function pass(db: Db, rundown: Get, opts: PassOptions): Promise<{ summary: PassSummary; results: PollResult[]; anyLive: boolean }> {
  const now = opts.now ?? Date.now();
  const nowIso = new Date(now).toISOString();
  const { dry = false, only } = opts;
  const board = await boardGames(db, now, only);
  const ids = board.map((g) => g.event_id);
  const rows = new Map<string, GameRow>();
  const state: State = { events: {} };
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80).join(',');
    for (const r of await selectAll<GameRow>(db, `games?rundown_event_id=in.(${chunk})&select=*`)) rows.set(r.rundown_event_id, r);
    for (const r of await selectAll<StateRow>(db, `live_game_state?event_id=in.(${chunk})&select=*`)) state.events[r.event_id] = stateFromRow(r);
  }
  // With `only`, poll it whatever its kickoff (a backfill), unless it is already final here.
  const due = only ? board.filter((g) => opts.force || !isDone(rows.get(g.event_id)?.status)) : dueGames(board, rows, state, now);
  // No key: poll nothing (and back nothing off), so the other poller isn't kept waiting.
  if (due.length && !opts.haveKey) throw new Error(`THERUNDOWN_API_KEY is not set (${due.length} game(s) due)`);
  const results: PollResult[] = [];
  const changed: Record<string, EventState> = {};

  for (const g of due) {
    const st0 = state.events[g.event_id] ?? fresh();
    const prev = rows.get(g.event_id) ?? null;
    const football = FOOTBALL.has(g.sport);
    const kickoff = Date.parse(g.starts_at);
    const res: PollResult = { event_id: g.event_id, matchup: `${g.away_abbr ?? '?'} @ ${g.home_abbr ?? '?'}`, points: 0, event_read: false, new_plays: 0, copies_dropped: 0, status: prev?.status ?? null, score: '' };
    let st = st0;
    try {
      // Lost state: start after the newest stored play, never from scratch.
      if (!state.events[g.event_id] && prev) {
        const top = await db<{ seq: number }[]>('GET', `game_plays?event_id=eq.${g.event_id}&select=seq&order=seq.desc&limit=1`, undefined, '');
        st = { ...st, last_seq: top[0]?.seq ?? 0, status: prev.status, period: prev.period };
      }
      const get = async <T,>(p: string) => {
        const r = await rundown<T>(p);
        res.points += r.points;
        return r.body;
      };
      // No plays fetch for a final re-read (TheRundown may have republished the game) or
      // for a game whose last fetch was nothing but copies.
      const finalReread = !!(only && opts.force && isDone(prev?.status));
      const fetchPlays = !finalReread && !st.plays_stopped_at && (only || now >= kickoff - 5 * 60 * 1000);
      const raw = fetchPlays ? await newPlays(g.event_id, st.last_seq, football, get) : [];
      let ev: RawEvent | null = null;
      if ((only && opts.force) || needsEvent(st, now, { kickoff, newPlays: raw, haveRow: !!prev })) {
        ev = (await get<{ events?: RawEvent[] }>(`events/${g.event_id}?affiliate_ids=0`)).events?.[0] ?? null;
        res.event_read = true;
      }
      const base = ev ? rowFromEvent(ev, g, prev, nowIso) : prev;
      if (!base) throw new Error('event not found at TheRundown');
      const ab = ev ? abbrsFor(ev, g) : null;
      const abbrOf = (id?: number) => (ab && id !== undefined ? (id === ab.away?.id ? ab.away.abbr : id === ab.home?.id ? ab.home.abbr : null) : null);
      const known = st.teams ?? {};
      const fetched = raw.map((p) => toPlayRow(g.event_id, p, ev ? abbrOf : (id) => (id === undefined ? null : (known[String(id)] ?? null))));
      // Copies of plays already stored (a republished game) are dropped, never written.
      const storedKeys = football && fetched.length && prev
        ? await selectAll<PlayKey>(db, `game_plays?event_id=eq.${g.event_id}&select=q,clock,team,type,text`)
        : [];
      const { kept: plays, copies, allCopies } = football ? dropCopies(fetched, storedKeys) : { kept: fetched, copies: 0, allCopies: false };
      res.copies_dropped = copies;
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
      // Stop fetching plays only for a real republish: no new plays, and the game is final
      // or the copies are many. A small re-send mid-game is dropped and polling goes on.
      const stopPlays = allCopies && (isDone(row.status) || copies >= REPUBLISH_MIN_COPIES);
      if (copies) opts.log?.(`${res.matchup}: dropped ${copies} cop${copies === 1 ? 'y' : 'ies'} of stored plays (TheRundown re-sent them), kept ${plays.length} new${stopPlays ? '; no more plays fetches for this game' : ''}`);
      res.new_plays = plays.length;
      res.status = row.status;
      res.score = `${row.away_abbr} ${row.score_away ?? '-'}–${row.score_home ?? '-'} ${row.home_abbr}`;
      // Nothing new (no plays, no event read): no write, so Realtime stays quiet too.
      if (!dry && (ev || plays.length || !prev)) {
        await db('POST', 'games?on_conflict=rundown_event_id', [row], 'resolution=merge-duplicates,return=minimal');
        for (let i = 0; i < stored.length; i += 500) await db('POST', 'game_plays?on_conflict=event_id,seq', stored.slice(i, i + 500), 'resolution=merge-duplicates,return=minimal');
      }
      rows.set(g.event_id, row);
      st = {
        // Past the copies too, so the next fetch doesn't pay for them again.
        last_seq: Math.max(st.last_seq, ...fetched.map((p) => p.seq)),
        event_at: ev ? nowIso : st.event_at,
        period: row.period,
        status: row.status,
        errors: 0,
        retry_at: null,
        teams: ab?.away && ab.home ? { [String(ab.away.id)]: ab.away.abbr, [String(ab.home.id)]: ab.home.abbr } : st.teams,
        ...(stopPlays || st.plays_stopped_at ? { plays_stopped_at: st.plays_stopped_at ?? nowIso } : {}),
      };
    } catch (e) {
      res.error = e instanceof Error ? e.message : String(e);
      st = backoff(st, now);
    }
    state.events[g.event_id] = st;
    changed[g.event_id] = st;
    results.push(res);
  }

  if (!dry) {
    const up = Object.entries(changed).map(([id, s]) => rowFromState(id, s, nowIso));
    if (up.length) await db('POST', 'live_game_state?on_conflict=event_id', up, 'resolution=merge-duplicates,return=minimal');
    // Forget events off the board whose last event read is long past (finals are in `games`).
    if (!only) await db('DELETE', `live_game_state?event_at=lt.${new Date(now - FORGET_MS).toISOString()}${ids.length ? `&event_id=not.in.(${ids.join(',')})` : ''}`);
  }
  const wake = nextWake(board, rows, state, now);
  const summary: PassSummary = {
    at: nowIso, holder: opts.holder, dry_run: dry, board_games: board.length, polled: results.length, errors: results.filter((r) => r.error).length,
    new_plays: results.reduce((n, r) => n + r.new_plays, 0), event_reads: results.filter((r) => r.event_read).length,
    datapoints: results.reduce((n, r) => n + r.points, 0), next_wake: new Date(wake * 1000).toISOString(),
  };
  return { summary, results, anyLive: due.some((g) => !isDone(rows.get(g.event_id)?.status)) };
}

// ---- the lease around a pass -------------------------------------------------------

export interface ClaimResult { claimed: boolean; holder: Holder | null; lease_until: string | null; heartbeat_at: string | null }

export const claimLease = async (db: Db, holder: Holder, runId: string) =>
  (await db<ClaimResult>('POST', 'rpc/live_poll_claim', { p_holder: holder, p_run_id: runId, p_run_seconds: RUN_CAP_MS[holder] / 1000 }, ''));

export const releaseLease = (db: Db, runId: string, ok: boolean, nextWakeIso: string | null, summary: unknown) =>
  db('POST', 'rpc/live_poll_release', { p_run_id: runId, p_hold_seconds: LIVE_HOLD_MS / 1000, p_ok: ok, p_next_wake: nextWakeIso, p_summary: summary }, '');

export type PollOutcome =
  | { ran: false; reason: string; claim: ClaimResult }
  | { ran: true; ok: boolean; summary: PassSummary; results: PollResult[]; anyLive: boolean }
  | { ran: true; ok: false; error: string };

/**
 * Claim the lease, run one pass, release it (keeping it LIVE_HOLD_MS). A successful
 * pass by the cloud moves heartbeat_at; by the Mac, mac_heartbeat_at. A dry run, or a
 * poller without the TheRundown key, never moves a heartbeat.
 */
export async function poll(db: Db, rundown: Get, opts: PassOptions & { runId: string }): Promise<PollOutcome> {
  const claim = await claimLease(db, opts.holder, opts.runId);
  if (!claim.claimed) return { ran: false, reason: `${claim.holder ?? 'another'} poller holds the lease until ${claim.lease_until}`, claim };
  try {
    const r = await pass(db, rundown, opts);
    // Without the key a pass with nothing due still "works", but the poller couldn't poll a
    // game: no heartbeat, so the other poller stays on.
    const ok = !opts.dry && opts.haveKey && passOk(r.summary.polled, r.summary.errors);
    await releaseLease(db, opts.runId, ok, opts.dry || opts.only ? null : r.summary.next_wake, r.summary);
    return { ran: true, ok, ...r };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await releaseLease(db, opts.runId, false, null, { at: new Date().toISOString(), holder: opts.holder, error }).catch(() => {});
    return { ran: true, ok: false, error };
  }
}
