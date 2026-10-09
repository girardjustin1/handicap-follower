/**
 * Re-price stored spread legs that `match.ts` priced on the wrong side of the
 * number (the old absolute-value fallback: "Eagles -3" stored at the Eagles +3),
 * using the fixed pricing in match.ts. Only the affected legs are touched.
 *
 *   pnpm rematch --dry-run     list the wrong-sided legs and what they would become
 *   pnpm rematch               re-price them: replace their line_snapshots, fix the
 *                              leg's participant and the idea's match_status if needed
 *
 * A leg is wrong-sided when a book's stored line is exactly the stated line with
 * the sign flipped, or — when no line was said — the opposite sign of every other
 * book's line for the same leg. Re-running is safe: legs whose new prices equal
 * the stored ones are left alone, and closing lines come from the on-disk cache.
 */
import { BOOKS, datapointsUsed, get, legKind, pickLine, priceBooks, type BookLine } from './match.ts';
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
    captured_at: b.updated_at ?? new Date().toISOString(),
  };
}

const fmt = (rows: { book: string; line: number | null; price: number }[]) =>
  rows.map((r) => `${r.book.slice(0, 3)} ${r.line === null ? '' : `${r.line > 0 ? '+' : ''}${r.line} `}${r.price > 0 ? '+' : ''}${r.price}`).join(' · ');

async function main() {
  const dry = process.argv.includes('--dry-run');
  const legs = await selectAll<StoredLeg>(
    'bet_legs?select=id,idea_id,selection,stated_line,starts_at,rundown_event_id,rundown_market_id,rundown_participant_id,' +
      'bet_ideas(bet_type,match_status),line_snapshots(id,book,line,price,link_depth,link_url,captured_at)&rundown_market_id=eq.2&order=starts_at',
  );
  const affected = legs.map((l) => ({ leg: l, bad: wrongSided(l) })).filter((x) => x.bad.length);
  console.log(`${legs.length} stored spread legs · ${affected.length} wrong-sided (${affected.reduce((n, x) => n + x.bad.length, 0)} book lines)`);

  const ids = Object.values(BOOKS).join(',');
  let fixed = 0;
  for (const { leg, bad } of affected) {
    console.log(`\n${leg.selection} (${leg.bet_ideas.bet_type}, leg ${leg.id}, idea ${leg.idea_id})`);
    console.log(`  wrong: ${bad.map((b) => `${b.book}: ${b.why}`).join('; ')}`);
    console.log(`  before: ${fmt(leg.line_snapshots)}`);
    if (!leg.rundown_event_id) {
      console.log('  skipped: no TheRundown event');
      continue;
    }
    const finished = Date.parse(leg.starts_at) < Date.now();
    const path = finished
      ? `events/${leg.rundown_event_id}/closing?market_ids=2&affiliate_ids=${ids}`
      : `events/${leg.rundown_event_id}?market_ids=2&affiliate_ids=${ids}&main_line=true`;
    const ev = (await get(path, { persist: finished })).events?.[0];
    const market = ev?.markets?.find((m) => m.market_id === 2);
    const kind = legKind(leg.bet_ideas, leg);
    const who = market && ev ? pickLine(market, kind, leg, ev) : null;
    if (!who) {
      console.log('  skipped: could not find the selected team in the market');
      continue;
    }
    if (leg.rundown_participant_id !== null && String(who.id) !== leg.rundown_participant_id) {
      console.log(`  participant: ${leg.rundown_participant_id} → ${who.id} (${who.name})`);
    }
    const books = priceBooks(who, { selection: leg.selection, stated_line: leg.stated_line === null ? null : Number(leg.stated_line) }, leg.bet_ideas.bet_type, {});
    const rows = Object.entries(books)
      .filter((e): e is [string, BookLine] => !!e[1])
      .map(([book, b]) => ({ ...snapshotFor(book, b, leg.line_snapshots.find((s) => s.book === book), leg), source: b.line_source }));
    console.log(`  after:  ${rows.map((r) => `${fmt([r])}${r.source === 'main' && leg.stated_line !== null ? ' (main)' : ''}`).join(' · ')}`);

    const same =
      rows.length === leg.line_snapshots.length &&
      rows.every((r) => leg.line_snapshots.some((s) => s.book === r.book && Number(s.line) === r.line && s.price === r.price));
    if (same) {
      console.log('  unchanged');
      continue;
    }
    if (dry) continue;

    // Replace this leg's snapshots; put the old ones back if the insert fails.
    const insertRows = rows.map(({ source: _s, ...r }) => r);
    await rest('DELETE', `line_snapshots?leg_id=eq.${leg.id}`);
    try {
      if (insertRows.length) await rest('POST', 'line_snapshots', insertRows);
    } catch (e) {
      await rest('POST', 'line_snapshots', leg.line_snapshots.map(({ id: _id, ...s }) => ({ ...s, idea_id: leg.idea_id, leg_id: leg.id })));
      throw e;
    }
    if (String(who.id) !== leg.rundown_participant_id) {
      await rest('PATCH', `bet_legs?id=eq.${leg.id}`, { rundown_participant_id: String(who.id) });
    }
    if (!insertRows.length && leg.bet_ideas.match_status === 'matched') {
      await rest('PATCH', `bet_ideas?id=eq.${leg.idea_id}`, { match_status: 'ambiguous' });
    }
    fixed++;
    console.log('  written');
  }

  console.log(`\n${dry ? 'dry run: would re-price' : 're-priced'} ${dry ? affected.length : fixed} legs · TheRundown data points: ${datapointsUsed()}`);
  if (!dry) {
    const after = await selectAll<StoredLeg>('bet_legs?select=stated_line,line_snapshots(book,line,price)&rundown_market_id=eq.2');
    console.log(`after: ${after.filter((l) => wrongSided(l as StoredLeg).length).length} wrong-sided legs`);
  }
}

if (import.meta.main) await main();
