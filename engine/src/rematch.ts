/**
 * Re-price stored line snapshots that the old `match.ts` got wrong, using the
 * fixed pricing in match.ts. Only the affected books on the affected legs are
 * rewritten; everything else is left as it is.
 *
 *   pnpm rematch --dry-run     list the bad snapshots and what they would become
 *   pnpm rematch               re-price them (replace those line_snapshots rows; fix
 *                              the leg's participant / idea's match_status if needed)
 *
 * Two kinds of bad snapshot (spreads and totals):
 *   wrong side  the stored line is exactly the stated line with the sign flipped (the
 *               old absolute-value fallback), or — when no line was said — the
 *               opposite sign of every other book's line for the same leg.
 *   off market  the old "newest line" fallback picked an alternate: the line is more
 *               than 3 points from most of the other books' lines, or a spread
 *               is priced beyond ±200. A book priced at the stated line is never
 *               flagged — that line is the bet, even when it is an alternate.
 * Re-running is safe: rows whose new price equals the stored one are left alone,
 * and closing lines come from the on-disk cache.
 *
 *   pnpm rematch --props --dry-run   player props the old matcher had no market for
 *   pnpm rematch --props             price them (insert their first line_snapshots rows)
 *
 * --props: legs of `ambiguous` ideas that were never priced (no snapshots) and whose
 * selection props.ts reads as a prop with a TheRundown market (receptions, "N+" ladders,
 * "To Score 2+ Touchdowns", rush + rec yards, longest reception, strikeouts, H+R+RBI,
 * points / rebounds…). One call per game for every market its legs need (closing prices
 * for games that have started, cached on disk; current prices otherwise). Each book is
 * priced as `match` would now price it — an "N+" only at its exact Over (N − 0.5) rung.
 * The leg gets its market and participant ids; the idea becomes `matched` once every leg
 * has a price. Legs no market prices (an either/or, a longest completion) are listed and
 * left alone.
 */
import { BOOKS, datapointsUsed, get, legKind, marketOf, pickLine, priceBooks, type BookLine, type RundownEvent } from './match.ts';
import { parseProp } from './props.ts';
import { latestPerBook } from './snapshots.ts';
import { rest, selectAll } from './supabase.ts';

export interface Snapshot { id?: number; book: string; line: number | null; price: number; link_depth: string; link_url: string | null; captured_at: string }
export interface StoredLeg {
  id: string;
  idea_id: string;
  selection: string;
  stated_line: number | null;
  starts_at: string;
  rundown_event_id: string | null;
  rundown_market_id: number | null;
  rundown_participant_id: string | null;
  bet_ideas: { bet_type: string; match_status: string };
  line_snapshots: Snapshot[];
}

const sign = (n: number | null) => (n === null || n === 0 ? 0 : n > 0 ? 1 : -1);

/** Books whose stored line is on the other side of the number, with why. */
export function wrongSided(leg: Pick<StoredLeg, 'stated_line' | 'line_snapshots'>) {
  const out: { book: string; line: number; why: string }[] = [];
  const stated = leg.stated_line === null ? null : Number(leg.stated_line);
  for (const s of leg.line_snapshots) {
    if (s.line === null) continue;
    const line = Number(s.line);
    if (stated !== null && stated !== 0) {
      if (line === -stated) out.push({ book: s.book, line, why: `stated ${stated > 0 ? '+' : ''}${stated}, stored ${line > 0 ? '+' : ''}${line}` });
    } else if (stated === null) {
      const others = leg.line_snapshots.filter((o) => o !== s && o.line !== null && Number(o.line) !== 0).map((o) => sign(Number(o.line)));
      if (others.length >= 2 && others.every((x) => x === others[0]) && sign(line) === -others[0]) {
        out.push({ book: s.book, line, why: `no stated line; other books all ${others[0] > 0 ? '+' : '-'}, stored ${line > 0 ? '+' : ''}${line}` });
      }
    }
  }
  return out;
}

export const OFF_MARKET_POINTS = 3;
export const OFF_MARKET_PRICE = 200;

const median = (xs: number[]) => {
  const v = [...xs].sort((x, y) => x - y);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};

/** Books whose stored line is an alternate far from the market (see header). */
export function offMarket(leg: Pick<StoredLeg, 'stated_line' | 'rundown_market_id' | 'line_snapshots'>) {
  const out: { book: string; line: number; why: string }[] = [];
  const stated = leg.stated_line === null ? null : Number(leg.stated_line);
  for (const s of leg.line_snapshots) {
    if (s.line === null) continue;
    const line = Number(s.line);
    // The line said on air is what the bet is, even when it's an alternate.
    if (line === stated) continue;
    const others = leg.line_snapshots.filter((o) => o !== s && o.line !== null).map((o) => Number(o.line));
    // Far from most of the other books (a majority, so one bad book can't drag a good one in).
    const far = others.filter((o) => Math.abs(line - o) > OFF_MARKET_POINTS).length;
    if (others.length >= 2 && far > others.length / 2) {
      out.push({ book: s.book, line, why: `stored ${line} (${s.price > 0 ? '+' : ''}${s.price}), other books' median ${median(others)}` });
      continue;
    }
    if (leg.rundown_market_id === 2 && Math.abs(s.price) > OFF_MARKET_PRICE) {
      out.push({ book: s.book, line, why: `spread priced ${s.price > 0 ? '+' : ''}${s.price} at ${line}, not the stated line` });
    }
  }
  return out;
}

/** Every bad snapshot on a leg, one entry per book. */
export function badBooks(leg: Pick<StoredLeg, 'stated_line' | 'rundown_market_id' | 'line_snapshots'>) {
  const bad = new Map<string, { book: string; line: number; why: string; kind: 'wrong side' | 'off market' }>();
  if (leg.rundown_market_id === 2) for (const b of wrongSided(leg)) bad.set(b.book, { ...b, kind: 'wrong side' });
  for (const b of offMarket(leg)) if (!bad.has(b.book)) bad.set(b.book, { ...b, kind: 'off market' });
  return [...bad.values()];
}

/** The new snapshot row for one book, keeping the stored link (a slip link pointed at the old outcome). */
function snapshotFor(book: string, b: BookLine, old: Snapshot | undefined, leg: StoredLeg) {
  const keepSlip = old?.link_depth === 'slip' && old.line === b.line;
  const url = old?.link_url ? (keepSlip ? old.link_url : old.link_url.replace(/\?outcomes=.*$/, '')) : null;
  return {
    idea_id: leg.idea_id,
    leg_id: leg.id,
    book,
    line: b.line,
    price: Math.round(b.price),
    link_depth: old ? (old.link_depth === 'slip' && !keepSlip ? 'event' : old.link_depth) : 'none',
    link_url: url,
    // Never older than the row it replaces, so it stays the book's current row.
    captured_at: [b.updated_at ?? new Date().toISOString(), old?.captured_at].filter((x): x is string => !!x).sort((x, y) => Date.parse(y) - Date.parse(x))[0],
  };
}

const fmt = (rows: { book: string; line: number | null; price: number }[]) =>
  rows.map((r) => `${r.book.slice(0, 3)} ${r.line === null ? '' : `${r.line > 0 ? '+' : ''}${r.line} `}${r.price > 0 ? '+' : ''}${r.price}`).join(' · ');

// ---- --props: price props that had no market -------------------------------------

export interface PropLeg {
  id: string;
  idea_id: string;
  position: number;
  sport: string;
  selection: string;
  stated_line: number | null;
  starts_at: string;
  rundown_event_id: string | null;
  rundown_market_id: number | null;
  rundown_participant_id: string | null;
  bet_ideas: { bet_type: string; match_status: string; market_label: string | null };
  line_snapshots: { id: number }[];
}

/** Which never-priced legs of ambiguous ideas `--props` can price now, and the market for each. */
export function propTodo(legs: PropLeg[]) {
  const todo: { leg: PropLeg; kind: string; market: number }[] = [];
  const skipped: { leg: PropLeg; why: string }[] = [];
  for (const leg of legs) {
    if (leg.bet_ideas.match_status !== 'ambiguous' || leg.line_snapshots.length || !leg.rundown_event_id) continue;
    const spec = parseProp(leg.selection, leg.sport);
    const kind = legKind(leg.bet_ideas, leg);
    if (!spec || (kind !== 'player_prop' && kind !== 'anytime_td')) continue;
    const market = marketOf(kind, leg);
    if (market === null) skipped.push({ leg, why: spec.players.length > 1 ? 'either/or — no market prices it' : `no TheRundown market for ${spec.stat}` });
    else todo.push({ leg, kind, market });
  }
  return { todo, skipped };
}

async function props(dry: boolean) {
  const legs = await selectAll<PropLeg>(
    'bet_legs?select=id,idea_id,position,sport,selection,stated_line,starts_at,rundown_event_id,rundown_market_id,rundown_participant_id,' +
      'bet_ideas!inner(bet_type,match_status,market_label),line_snapshots(id)&bet_ideas.match_status=eq.ambiguous&order=starts_at,id',
  );
  const { todo, skipped } = propTodo(legs);
  console.log(`${legs.length} legs in ambiguous ideas · ${todo.length} never-priced props with a market · ${skipped.length} props no market prices`);
  for (const s of skipped) console.log(`  not priceable: ${s.leg.selection} (${s.why})`);

  const byEvent = new Map<string, typeof todo>();
  for (const t of todo) byEvent.set(t.leg.rundown_event_id!, [...(byEvent.get(t.leg.rundown_event_id!) ?? []), t]);
  const ids = Object.values(BOOKS).join(',');
  const now = new Date().toISOString();
  const touched = new Set<string>();
  let priced = 0;
  let books = 0;
  for (const [eventId, ts] of byEvent) {
    const markets = [...new Set(ts.map((t) => t.market))].sort((a, b) => a - b);
    const started = Date.parse(ts[0].leg.starts_at) < Date.now();
    // One call per market: the same paths (and on-disk cache) as `match` uses.
    const byMarket = new Map<number, RundownEvent | undefined>();
    let ev: RundownEvent | undefined;
    for (const m of markets) {
      const path = started
        ? `events/${eventId}/closing?market_ids=${m}&affiliate_ids=${ids}`
        : `events/${eventId}?market_ids=${m}&affiliate_ids=${ids}`;
      try {
        const e = (await get(path, { persist: started })).events?.[0];
        byMarket.set(m, e);
        ev ??= e;
      } catch (e) {
        console.log(`  ${eventId} market ${m}: ${e instanceof Error ? e.message : e}`);
      }
    }
    console.log(`\n${ev ? ev.teams.map((t) => t.abbreviation).join(' @ ') : eventId} · ${started ? 'closing' : 'current'} · markets ${markets.join(',')}`);
    for (const { leg, kind, market: marketId } of ts) {
      const mev = byMarket.get(marketId);
      const market = mev?.markets?.find((m) => m.market_id === marketId);
      const who = market && mev ? pickLine(market, kind, leg, mev) : null;
      if (!who) {
        console.log(`  ${leg.selection}: ${market ? 'player not in the market' : `market ${marketId} not offered`}`);
        continue;
      }
      const b = priceBooks(who, { selection: leg.selection, stated_line: leg.stated_line === null ? null : Number(leg.stated_line), sport: leg.sport }, leg.bet_ideas.bet_type, mev!);
      const rows = Object.entries(b)
        .filter((e): e is [string, BookLine] => !!e[1])
        .map(([book, v]) => ({ idea_id: leg.idea_id, leg_id: leg.id, book, line: v.line, price: Math.round(v.price), link_depth: v.link.depth, link_url: v.link.url, captured_at: v.updated_at ?? now }));
      const fmtd = rows.map((r) => `${r.book.slice(0, 3)} ${r.line === null ? '' : `${r.line} `}${r.price > 0 ? '+' : ''}${r.price}`).join(' · ');
      console.log(`  ${leg.selection} → ${who.name} (${who.id}) · ${market!.name} · ${fmtd || 'no book offers this line'}`);
      if (rows.length) {
        priced++;
        books += rows.length;
      }
      if (dry) continue;
      await rest('PATCH', `bet_legs?id=eq.${leg.id}`, { rundown_market_id: marketId, rundown_participant_id: String(who.id) });
      if (rows.length) await rest('POST', 'line_snapshots', rows);
      if (leg.position === 0 && !leg.bet_ideas.market_label) await rest('PATCH', `bet_ideas?id=eq.${leg.idea_id}&market_label=is.null`, { market_label: market!.name });
      touched.add(leg.idea_id);
    }
  }

  // An idea is matched once every leg found its game and has a price.
  let nowMatched = 0;
  if (!dry && touched.size) {
    const ideas = await selectAll<{ id: string; match_status: string; bet_legs: { rundown_event_id: string | null; line_snapshots: { id: number }[] }[] }>(
      `bet_ideas?select=id,match_status,bet_legs(rundown_event_id,line_snapshots(id))&id=in.(${[...touched].join(',')})`,
    );
    for (const i of ideas) {
      if (i.match_status === 'ambiguous' && i.bet_legs.every((l) => l.rundown_event_id && l.line_snapshots.length)) {
        await rest('PATCH', `bet_ideas?id=eq.${i.id}`, { match_status: 'matched' });
        nowMatched++;
      }
    }
  }
  console.log(`\n${dry ? 'dry run: would price' : 'priced'} ${priced} legs (${books} book lines) · ${dry ? '' : `${nowMatched} ideas now matched · `}TheRundown data points: ${datapointsUsed()}`);
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  if (process.argv.includes('--props')) return props(dry);
  const select =
    'bet_legs?select=id,idea_id,selection,stated_line,starts_at,rundown_event_id,rundown_market_id,rundown_participant_id,' +
    'bet_ideas(bet_type,match_status),line_snapshots(id,book,line,price,link_depth,link_url,captured_at)&rundown_market_id=in.(2,3)&order=starts_at';
  // Only each book's current row is judged (and replaced); older rows are refresh-lines history.
  const legs = (await selectAll<StoredLeg>(select)).map((l) => ({ ...l, line_snapshots: latestPerBook(l.line_snapshots) }));
  const affected = legs.map((l) => ({ leg: l, bad: badBooks(l) })).filter((x) => x.bad.length);
  const tally = (xs: typeof affected) => {
    const rows = xs.flatMap((x) => x.bad);
    return `${xs.length} legs, ${rows.length} book lines (${rows.filter((r) => r.kind === 'wrong side').length} wrong side, ${rows.filter((r) => r.kind === 'off market').length} off market)`;
  };
  console.log(`${legs.length} stored spread/total legs · bad: ${tally(affected)}`);

  const ids = Object.values(BOOKS).join(',');
  let written = 0;
  let unchanged = 0;
  for (const { leg, bad } of affected) {
    const marketId = leg.rundown_market_id!;
    console.log(`\n${leg.selection} (${leg.bet_ideas.bet_type}, leg ${leg.id}, idea ${leg.idea_id})`);
    for (const b of bad) console.log(`  ${b.kind}: ${b.book} — ${b.why}`);
    console.log(`  before: ${fmt(leg.line_snapshots)}`);
    if (!leg.rundown_event_id) {
      console.log('  skipped: no TheRundown event');
      continue;
    }
    const finished = Date.parse(leg.starts_at) < Date.now();
    const path = finished
      ? `events/${leg.rundown_event_id}/closing?market_ids=${marketId}&affiliate_ids=${ids}`
      : `events/${leg.rundown_event_id}?market_ids=${marketId}&affiliate_ids=${ids}&main_line=true`;
    const ev = (await get(path, { persist: finished })).events?.[0];
    const market = ev?.markets?.find((m) => m.market_id === marketId);
    const kind = marketId === 3 ? 'total' : legKind(leg.bet_ideas, leg);
    const who = market && ev ? pickLine(market, kind, leg, ev) : null;
    if (!who) {
      console.log('  skipped: could not find the selection in the market');
      continue;
    }
    if (marketId === 2 && leg.rundown_participant_id !== null && String(who.id) !== leg.rundown_participant_id) {
      console.log(`  participant: ${leg.rundown_participant_id} → ${who.id} (${who.name})`);
    }
    const books = priceBooks(who, { selection: leg.selection, stated_line: leg.stated_line === null ? null : Number(leg.stated_line) }, leg.bet_ideas.bet_type, {});

    // Only the bad books are rewritten.
    const changes = bad.map(({ book }) => {
      const old = leg.line_snapshots.find((s) => s.book === book)!;
      const b = books[book];
      const row = b ? { ...snapshotFor(book, b, old, leg), source: b.line_source } : null;
      const same = !!row && Number(old.line) === row.line && old.price === row.price;
      return { book, old, row, same };
    });
    console.log(`  after:  ${changes.map((c) => (c.row ? `${fmt([c.row])}${c.row.source === 'main' && leg.stated_line !== null ? ' (main)' : ''}` : `${c.book.slice(0, 3)} not offered → removed`)).join(' · ')}`);
    const todo = changes.filter((c) => !c.same);
    if (!todo.length) {
      unchanged++;
      console.log('  unchanged');
      continue;
    }
    if (dry) continue;

    for (const c of todo) {
      // Replace this book's snapshot; put the old one back if the insert fails.
      await rest('DELETE', `line_snapshots?id=eq.${c.old.id}`);
      if (!c.row) continue;
      const { source: _s, ...row } = c.row;
      try {
        await rest('POST', 'line_snapshots', [row]);
      } catch (e) {
        const { id: _id, ...old } = c.old;
        await rest('POST', 'line_snapshots', [{ ...old, idea_id: leg.idea_id, leg_id: leg.id }]);
        throw e;
      }
    }
    if (marketId === 2 && String(who.id) !== leg.rundown_participant_id) {
      await rest('PATCH', `bet_legs?id=eq.${leg.id}`, { rundown_participant_id: String(who.id) });
    }
    const left = leg.line_snapshots.length - todo.filter((c) => !c.row).length;
    if (!left && leg.bet_ideas.match_status === 'matched') {
      await rest('PATCH', `bet_ideas?id=eq.${leg.idea_id}`, { match_status: 'ambiguous' });
    }
    written++;
    console.log('  written');
  }

  console.log(`\n${dry ? 'dry run: would re-price' : 're-priced'} ${dry ? affected.length - unchanged : written} legs (${unchanged} already right) · TheRundown data points: ${datapointsUsed()}`);
  if (!dry) {
    const after = await selectAll<StoredLeg>(select);
    console.log(`after: bad ${tally(after.map((l) => ({ leg: l, bad: badBooks(l) })).filter((x) => x.bad.length))}`);
  }
}

if (import.meta.main) await main();
