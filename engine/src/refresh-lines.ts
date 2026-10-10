/**
 * Re-price upcoming bets at the four books, so the app's prices stay current and
 * line_snapshots keeps a history of how each line moved.
 *
 *   pnpm refresh-lines --dry-run        what would change (prints the moves, writes nothing)
 *   pnpm refresh-lines                  insert the changed prices; write out/line-moves-<time>.json
 *   pnpm refresh-lines --hours 24       window: games starting in the next N hours (default 72)
 *   pnpm refresh-lines --force          re-check games checked less than 2 hours ago too
 *   pnpm refresh-lines --multi          only parlays and teasers (each leg priced at each book)
 *
 * Which bets: confirmed, ungraded ideas (and their ungraded legs) with a TheRundown event
 * whose game starts within the window. Pricing is match.ts's (the selected team's own
 * participant, the stated line with its sign if a book offers it, else that book's main
 * line), from TheRundown's current main lines — the same call `match` makes for upcoming
 * games.
 *
 * What it writes: one new line_snapshots row (captured_at = now) for each leg and book
 * whose line or price differs from that book's newest stored row, or that had none. Nothing
 * else changes, so `current_lines` (newest row per idea and book) and the app's per-leg
 * "newest per book" read the new price, and older rows stay as history.
 *
 * Line moves: every changed book that had a price before is a move. They are printed and,
 * on a real run, written to out/line-moves-<time>.json for `pnpm notify` (the alerts agent):
 *   { generated_at, window_hours, events_checked, events_skipped, datapoints,
 *     moves: [{ idea_id, leg_id, book, from: {line, price}, to: {line, price}, selection,
 *               sport, matchup, starts_at, captured_at }] }
 * This script never creates notifications itself.
 *
 * TheRundown use is bounded: one call per event (all the markets it needs; props, if any,
 * in a second call), an event checked less than 2 hours ago is skipped (state in
 * out/cache/refresh-lines/state.json), and a response fetched in the last 15 minutes is
 * reused from out/cache/refresh-lines/responses/ — so `--dry-run` then a real run costs one
 * set of calls. Each call's data points go to out/cache/rundown/ledger.jsonl.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BOOKS, datapointsUsed, get, legKind, marketOf, pickLine, priceBooks, type BookLine, type RundownEvent } from './match.ts';
import { latestPerBook } from './snapshots.ts';
import { rest, selectAll } from './supabase.ts';

const OUT = new URL('../out/', import.meta.url);
const CACHE = new URL('../out/cache/refresh-lines/', import.meta.url);
const RESPONSES = new URL('responses/', CACHE);
const STATE = new URL('state.json', CACHE);
/** Don't ask TheRundown about the same event more often than this. */
export const MIN_RECHECK_MS = 2 * 3600 * 1000;
/** A response this fresh is reused instead of fetched again (dry run → real run). */
export const REUSE_MS = 15 * 60 * 1000;
const MAIN_LINE_MARKETS = [1, 2, 3];

export interface UpcomingLeg {
  id: string;
  idea_id: string;
  position: number;
  sport: string;
  away: string | null;
  home: string | null;
  away_abbr: string | null;
  home_abbr: string | null;
  starts_at: string;
  selection: string;
  stated_line: number | null;
  rundown_event_id: string;
  rundown_market_id: number | null;
  rundown_participant_id: string | null;
  bet_ideas: { bet_type: string };
}
export interface StoredSnap { id: number; idea_id: string; leg_id: string | null; book: string; line: number | null; price: number; captured_at: string }
export interface NewSnap { idea_id: string; leg_id: string; book: string; line: number | null; price: number; link_depth: string; link_url: string | null; captured_at: string }
export interface Move {
  idea_id: string; leg_id: string; book: string;
  from: { line: number | null; price: number }; to: { line: number | null; price: number };
  selection: string; sport: string; matchup: string; starts_at: string; captured_at: string;
}

const sameLine = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Number(a) === Number(b));

/**
 * New rows and moves for one leg: a book is written when its line or price differs from
 * its newest stored row (or it had none); a change from a stored price is a move.
 */
export function diffLeg(leg: UpcomingLeg, stored: StoredSnap[], books: Record<string, BookLine | null>, capturedAt: string) {
  const latest = new Map(latestPerBook(stored.filter((s) => s.leg_id === leg.id)).map((s) => [s.book, s]));
  const rows: NewSnap[] = [];
  const moves: Move[] = [];
  for (const book of Object.keys(BOOKS)) {
    const now = books[book];
    if (!now) continue; // not offered right now: nothing to store (a price can't be null)
    const was = latest.get(book);
    const price = Math.round(now.price);
    if (was && sameLine(was.line, now.line) && was.price === price) continue;
    rows.push({ idea_id: leg.idea_id, leg_id: leg.id, book, line: now.line, price, link_depth: now.link.depth, link_url: now.link.url, captured_at: capturedAt });
    if (was) {
      moves.push({
        idea_id: leg.idea_id, leg_id: leg.id, book,
        from: { line: was.line === null ? null : Number(was.line), price: was.price },
        to: { line: now.line, price },
        selection: leg.selection, sport: leg.sport,
        matchup: `${leg.away_abbr ?? leg.away ?? '?'} @ ${leg.home_abbr ?? leg.home ?? '?'}`,
        starts_at: leg.starts_at, captured_at: capturedAt,
      });
    }
  }
  return { rows, moves };
}

/** Events due a check: not checked within MIN_RECHECK_MS (unless forced). */
export function dueEvents(eventIds: string[], state: { events: Record<string, string> }, now: number, force = false) {
  const due: string[] = [];
  const skipped: string[] = [];
  for (const id of eventIds) {
    const at = state.events[id];
    if (!force && at && now - Date.parse(at) < MIN_RECHECK_MS) skipped.push(id);
    else due.push(id);
  }
  return { due, skipped };
}

/** The market a leg is priced in (stored, or from its bet type / selection). */
export function marketFor(leg: Pick<UpcomingLeg, 'rundown_market_id' | 'selection' | 'bet_ideas'> & { sport?: string }) {
  if (leg.rundown_market_id) return leg.rundown_market_id;
  return marketOf(legKind(leg.bet_ideas, leg), leg);
}

// ---------------------------------------------------------------------------

function readJson<T>(url: URL, fallback: T): T {
  try {
    return JSON.parse(readFileSync(url, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** GET through match.ts's client (retries, ledger), reusing a response from the last 15 minutes. */
async function fetchFresh(path: string): Promise<{ events?: RundownEvent[] }> {
  const file = new URL(`${createHash('sha1').update(path).digest('hex')}.json`, RESPONSES);
  const hit = readJson<{ fetched_at: string; body: { events?: RundownEvent[] } } | null>(file, null);
  if (hit && Date.now() - Date.parse(hit.fetched_at) < REUSE_MS) return hit.body;
  const body = await get(path);
  mkdirSync(RESPONSES, { recursive: true });
  writeFileSync(file, JSON.stringify({ fetched_at: new Date().toISOString(), body }));
  return body;
}

/** One event with every market these legs need: main-line markets in one call, props in another. */
async function eventWithMarkets(eventId: string, marketIds: number[]) {
  const ids = Object.values(BOOKS).join(',');
  const main = marketIds.filter((m) => MAIN_LINE_MARKETS.includes(m));
  const props = marketIds.filter((m) => !MAIN_LINE_MARKETS.includes(m));
  let ev: RundownEvent | undefined;
  const markets: NonNullable<RundownEvent['markets']> = [];
  if (main.length) {
    const e = (await fetchFresh(`events/${eventId}?market_ids=${main.join(',')}&affiliate_ids=${ids}&main_line=true`)).events?.[0];
    ev = e;
    markets.push(...(e?.markets ?? []));
  }
  if (props.length) {
    const e = (await fetchFresh(`events/${eventId}?market_ids=${props.join(',')}&affiliate_ids=${ids}`)).events?.[0];
    ev ??= e;
    markets.push(...(e?.markets ?? []));
  }
  // If a combined call left a market out, ask for it on its own (as match.ts does).
  for (const m of main.length > 1 ? main : []) {
    if (markets.some((x) => x.market_id === m)) continue;
    const e = (await fetchFresh(`events/${eventId}?market_ids=${m}&affiliate_ids=${ids}&main_line=true`)).events?.[0];
    ev ??= e;
    markets.push(...(e?.markets ?? []).filter((x) => x.market_id === m));
  }
  return ev ? { ...ev, markets } : null;
}

/** "+3.5 -110" for a spread, "44.5 -110" for a total, "+120" for a moneyline. */
const fmtLine = (l: number | null, p: number, total: boolean) => `${l === null ? '' : `${l > 0 && !total ? '+' : ''}${l} `}${p > 0 ? '+' : ''}${p}`;

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry-run');
  const force = args.includes('--force');
  const multi = args.includes('--multi');
  const hi = args.indexOf('--hours');
  const hours = hi >= 0 ? Number(args[hi + 1]) : 72;
  if (!Number.isFinite(hours) || hours <= 0) throw new Error('--hours must be a positive number');
  const started = new Date();
  const capturedAt = started.toISOString();
  const until = new Date(started.getTime() + hours * 3600 * 1000).toISOString();

  const legs = await selectAll<UpcomingLeg>(
    'bet_legs?select=id,idea_id,position,sport,away,home,away_abbr,home_abbr,starts_at,selection,stated_line,rundown_event_id,rundown_market_id,rundown_participant_id,' +
      `bet_ideas!inner(bet_type)&bet_ideas.review_status=eq.confirmed&bet_ideas.result=eq.pending&result=eq.pending` +
      (multi ? '&bet_ideas.bet_type=in.(parlay,teaser)' : '') +
      `&rundown_event_id=not.is.null&starts_at=gt.${capturedAt}&starts_at=lt.${until}&order=starts_at,id`,
  );
  const stored: StoredSnap[] = [];
  const legIds = legs.map((l) => l.id);
  for (let i = 0; i < legIds.length; i += 80) {
    stored.push(...(await selectAll<StoredSnap>(`line_snapshots?leg_id=in.(${legIds.slice(i, i + 80).join(',')})&select=id,idea_id,leg_id,book,line,price,captured_at`)));
  }

  const byEvent = new Map<string, UpcomingLeg[]>();
  for (const l of legs) byEvent.set(l.rundown_event_id, [...(byEvent.get(l.rundown_event_id) ?? []), l]);
  const state = readJson<{ events: Record<string, string> }>(STATE, { events: {} });
  const { due, skipped } = dueEvents([...byEvent.keys()], state, started.getTime(), force);
  console.log(
    `${new Set(legs.map((l) => l.idea_id)).size} confirmed ungraded ${multi ? 'parlays and teasers' : 'ideas'} · ${legs.length} legs in the next ${hours}h · ${byEvent.size} games ` +
      `(${due.length} to check, ${skipped.length} checked < 2h ago)`,
  );

  const rows: NewSnap[] = [];
  const moves: Move[] = [];
  const problems: string[] = [];
  let unchanged = 0;
  for (const eventId of due) {
    const evLegs = byEvent.get(eventId)!;
    const marketIds = [...new Set(evLegs.map(marketFor).filter((m): m is number => m !== null))];
    let ev: Awaited<ReturnType<typeof eventWithMarkets>>;
    try {
      ev = marketIds.length ? await eventWithMarkets(eventId, marketIds) : null;
    } catch (e) {
      problems.push(`${evLegs[0].away_abbr ?? '?'} @ ${evLegs[0].home_abbr ?? '?'}: ${e instanceof Error ? e.message : e}`);
      continue;
    }
    for (const leg of evLegs) {
      const marketId = marketFor(leg);
      const market = ev?.markets?.find((m) => m.market_id === marketId);
      const kind = legKind(leg.bet_ideas, leg);
      const who = market && ev
        ? (leg.rundown_participant_id && market.participants.find((p) => String(p.id) === leg.rundown_participant_id)) || pickLine(market, kind, leg, ev)
        : null;
      if (!who) {
        problems.push(`${leg.selection} (${leg.away_abbr} @ ${leg.home_abbr}): ${market ? 'selection not found in the market' : 'market not offered'}`);
        continue;
      }
      const books = priceBooks(who, { selection: leg.selection, stated_line: leg.stated_line === null ? null : Number(leg.stated_line), sport: leg.sport }, leg.bet_ideas.bet_type, ev!);
      const d = diffLeg(leg, stored, books, capturedAt);
      if (!d.rows.length) unchanged++;
      rows.push(...d.rows);
      moves.push(...d.moves);
    }
    if (!dry) state.events[eventId] = capturedAt;
  }

  for (const m of moves) {
    console.log(`  moved  ${m.matchup.padEnd(11)} ${m.selection.padEnd(30)} ${m.book.padEnd(10)} ${fmtLine(m.from.line, m.from.price, /\b(over|under)\b/i.test(m.selection))} → ${fmtLine(m.to.line, m.to.price, /\b(over|under)\b/i.test(m.selection))}`);
  }
  for (const p of problems) console.log(`  skipped ${p}`);
  const added = rows.length - moves.length;
  console.log(
    `${dry ? 'dry run: would insert' : 'inserted'} ${rows.length} line snapshots (${moves.length} moves, ${added} books priced for the first time) · ` +
      `${unchanged} legs unchanged · TheRundown data points: ${datapointsUsed()}`,
  );
  if (dry) return;

  for (let i = 0; i < rows.length; i += 500) await rest('POST', 'line_snapshots', rows.slice(i, i + 500));
  mkdirSync(CACHE, { recursive: true });
  // Forget events whose games have started (they won't be asked about again).
  for (const [id, at] of Object.entries(state.events)) if (started.getTime() - Date.parse(at) > 7 * 86400000) delete state.events[id];
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  const summary = {
    generated_at: capturedAt, window_hours: hours, events_checked: due.length, events_skipped: skipped.length,
    datapoints: datapointsUsed(), snapshots_inserted: rows.length, moves,
  };
  const dest = new URL(`line-moves-${capturedAt.replace(/[:.]/g, '-')}.json`, OUT);
  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
  writeFileSync(dest, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ...summary, moves: `${moves.length} (see file)` }));
  console.log(`wrote ${dest.pathname}`);
}

if (import.meta.main) await main();
