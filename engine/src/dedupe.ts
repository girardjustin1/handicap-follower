/**
 * The same pick posted twice — on X and on YouTube, or in two posts — counts once (owner,
 * 2026-10-20): the first one stays, later copies are rejected in the review log
 * ("[reason:duplicate]", actor engine:dedupe, so Undo in the queue brings one back).
 *
 *   pnpm dedupe              reject the repeats among the last 7 days of picks
 *   pnpm dedupe --dry-run    list them, write nothing
 *
 * A repeat: same capper, same game (TheRundown event), single-leg bets of the same kind, posted
 * within REPEAT_DAYS of the first, from a different post or show, and the same bet —
 * the same selection, or the same player and market with no line said on one of them
 * ("Michael Wilson Over Receiving Yards" after "Michael Wilson Over 67.5 Receiving Yards").
 * Different lines are different bets (5+ vs 6+ receptions, over 67.5 vs 74.5). A parlay or teaser
 * is a repeat only of the same kind with exactly the same legs, in any order (the same games,
 * selections and lines), e.g. an SGP posted again "at halftime"; never of a single. Leans and
 * rejected picks are left out.
 */
import { rest, selectAll } from './supabase.ts';

export const REPEAT_DAYS = 3;
const ACTOR = 'engine:dedupe';

export interface Pick {
  id: string;
  capper: string;
  momentId: string;
  postedAt: string;
  betType: string;
  event: string | null;
  selection: string;
  statedLine: number | null;
}

/** The bet, written plainly: lowercased, without a parenthetical ("(Over 4.5)", "(75+)"). */
export const core = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9.+ ]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s: string) => core(s).replace(/[0-9.+]+/g, ' ').replace(/\s+/g, ' ').trim();
const hasNumber = (s: string) => /\d/.test(core(s));

/** Is `b` the same bet as `a`? (Same capper and game are checked by the caller.) */
export function sameBet(a: Pick, b: Pick): boolean {
  if (a.betType !== b.betType) return false;
  const linesAgree = a.statedLine === null || b.statedLine === null || Number(a.statedLine) === Number(b.statedLine);
  if (core(a.selection) === core(b.selection)) return linesAgree;
  // One says no line at all: the same player and market is the same bet.
  const noLine = (p: Pick) => p.statedLine === null && !hasNumber(p.selection);
  return words(a.selection) === words(b.selection) && (noLine(a) || noLine(b));
}

/** Later copies, oldest first kept. Only single bets with a game. */
export function repeats(picks: Pick[]): { keep: Pick; repeat: Pick }[] {
  const singles = picks.filter((p) => p.event && !['parlay', 'teaser'].includes(p.betType)).sort((x, y) => x.postedAt.localeCompare(y.postedAt) || x.id.localeCompare(y.id));
  const out: { keep: Pick; repeat: Pick }[] = [];
  const dropped = new Set<string>();
  for (let i = 0; i < singles.length; i++) {
    const a = singles[i];
    if (dropped.has(a.id)) continue;
    for (let j = i + 1; j < singles.length; j++) {
      const b = singles[j];
      if (dropped.has(b.id) || b.capper !== a.capper || b.event !== a.event || b.momentId === a.momentId) continue;
      if (Date.parse(b.postedAt) - Date.parse(a.postedAt) > REPEAT_DAYS * 86_400_000) continue;
      if (sameBet(a, b)) { out.push({ keep: a, repeat: b }); dropped.add(b.id); }
    }
  }
  return out;
}

/** A parlay or teaser: its legs, each on its own game. */
export interface Combo {
  id: string;
  capper: string;
  momentId: string;
  postedAt: string;
  betType: string;
  legs: { selection: string; statedLine: number | null; event: string | null }[];
}

/** The legs as a set: game, the bet written plainly, and its line. */
const legSet = (c: Combo) => c.legs.map((l) => `${l.event ?? '?'}|${core(l.selection)}|${l.statedLine ?? ''}`).sort().join('\n');

/** Later copies of the same parlay or teaser (same kind, same capper, the same legs in any order). */
export function comboRepeats(combos: Combo[]): { keep: Combo; repeat: Combo }[] {
  const all = combos.filter((c) => c.legs.length > 1 && c.legs.every((l) => l.event)).sort((x, y) => x.postedAt.localeCompare(y.postedAt) || x.id.localeCompare(y.id));
  const out: { keep: Combo; repeat: Combo }[] = [];
  const dropped = new Set<string>();
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (dropped.has(a.id)) continue;
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      if (dropped.has(b.id) || b.capper !== a.capper || b.betType !== a.betType || b.momentId === a.momentId) continue;
      if (Date.parse(b.postedAt) - Date.parse(a.postedAt) > REPEAT_DAYS * 86_400_000) continue;
      if (legSet(a) === legSet(b)) { out.push({ keep: a, repeat: b }); dropped.add(b.id); }
    }
  }
  return out;
}

interface Row {
  id: string; handicapper_id: string; moment_id: string; bet_type: string; attribution: string; guest_name: string | null;
  guest_handicapper_id: string | null; stated_price: number | null; review_status: string;
  moments: { posted_at: string } | null;
  bet_legs: { id: string; position: number; selection: string; stated_line: number | null; rundown_event_id: string | null }[];
}

/** The review queue's before/after snapshot shape (review.snapshot in the database). */
const snapshot = (r: Row, status: string) => ({
  legs: [...r.bet_legs].sort((a, b) => a.position - b.position).map((l) => ({ id: l.id, selection: l.selection, stated_line: l.stated_line })),
  bet_type: r.bet_type, guest_name: r.guest_name, attribution: r.attribution, stated_price: r.stated_price,
  review_status: status, guest_handicapper_id: r.guest_handicapper_id,
});

if (import.meta.url === `file://${process.argv[1]}`) {
  const dry = process.argv.includes('--dry-run');
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const rows = await selectAll<Row>(
    `bet_ideas?select=id,handicapper_id,moment_id,bet_type,attribution,guest_name,guest_handicapper_id,stated_price,review_status,moments!inner(posted_at),bet_legs(id,position,selection,stated_line,rundown_event_id)` +
      `&review_status=neq.rejected&attribution=neq.lean&moments.posted_at=gte.${encodeURIComponent(since)}`,
  );
  const picks: Pick[] = rows.filter((r) => r.bet_legs.length === 1 && r.moments).map((r) => ({
    id: r.id, capper: r.attribution === 'guest' && r.guest_handicapper_id ? r.guest_handicapper_id : r.handicapper_id, momentId: r.moment_id,
    postedAt: r.moments!.posted_at, betType: r.bet_type, event: r.bet_legs[0].rundown_event_id, selection: r.bet_legs[0].selection, statedLine: r.bet_legs[0].stated_line,
  }));
  const combos: Combo[] = rows.filter((r) => r.bet_legs.length > 1 && r.moments).map((r) => ({
    id: r.id, capper: r.attribution === 'guest' && r.guest_handicapper_id ? r.guest_handicapper_id : r.handicapper_id, momentId: r.moment_id,
    postedAt: r.moments!.posted_at, betType: r.bet_type,
    legs: r.bet_legs.map((l) => ({ selection: l.selection, statedLine: l.stated_line, event: l.rundown_event_id })),
  }));
  const label = (x: Pick | Combo) => ('selection' in x ? x.selection : x.legs.map((l) => l.selection).join(' + '));
  const found: { keep: Pick | Combo; repeat: Pick | Combo }[] = [...repeats(picks), ...comboRepeats(combos)];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const names = new Map((await selectAll<{ id: string; name: string }>('handicappers?select=id,name')).map((h) => [h.id, h.name]));
  for (const { keep, repeat } of found) {
    console.log(`${dry ? 'would reject' : 'reject'} ${names.get(repeat.capper) ?? repeat.capper}: "${label(repeat)}" (${repeat.postedAt.slice(0, 16)}Z) — repeat of "${label(keep)}" (${keep.postedAt.slice(0, 16)}Z)`);
    if (dry) continue;
    const r = byId.get(repeat.id)!;
    await rest('PATCH', `bet_ideas?id=eq.${r.id}`, { review_status: 'rejected' });
    await rest('POST', 'review_log', [{
      idea_id: r.id, actor_id: ACTOR, action: 'reject',
      note: `[reason:duplicate] Same pick as ${keep.id} posted ${keep.postedAt.slice(0, 16)}Z; the first one counts.`,
      before: snapshot(r, r.review_status), after: snapshot(r, 'rejected'),
    }]);
  }
  console.log(`${picks.length} single picks and ${combos.length} parlays/teasers from the last 7 days · ${found.length} repeat(s)${dry ? ' (dry run)' : ' rejected'}`);
}
