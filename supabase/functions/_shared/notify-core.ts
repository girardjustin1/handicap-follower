/**
 * Inbox alerts: the words and the planning (who gets which new_call / result / line_moved /
 * daily row) and the reads and writes they need — shared by the Mac's `pnpm notify`
 * (engine/src/notify.ts re-exports it) and the `x-checks` Edge Function, which writes the
 * new_call rows for the ideas it just loaded. Pure TypeScript, no Node or Deno APIs; the
 * PostgREST client is passed in. Every row's dedupe key is the same from either side, so
 * the Mac's later run never repeats what the cloud wrote.
 */
import { selectAll, type Db } from './db.ts';
import { sha256Hex } from './sha256.ts';

export type Kind = 'new_call' | 'line_moved' | 'result' | 'daily';
export type Result = 'pending' | 'won' | 'lost' | 'push' | 'void';

export interface Idea {
  id: string;
  handicapper_id: string;
  guest_handicapper_id: string | null;
  attribution: 'own' | 'guest' | 'lean';
  guest_name: string | null;
  teaser_points: number | null;
  result: Result;
  legs: { selection: string; position: number; starts_at?: string }[];
}

export interface Handicapper {
  id: string;
  name: string;
}

export interface Follow {
  user_id: string;
  target_id: string;
}

export interface Tail {
  author_id: string;
  idea_id: string;
}

export interface LineMove {
  idea_id: string;
  book: string;
  from: { line: number | null; price: number | null } | null;
  to: { line: number | null; price: number | null };
  selection?: string;
  captured_at?: string;
  /** A parlay can have two legs priced at the same book. */
  leg_id?: string;
}

/** One row to insert. */
export interface Draft {
  user_id: string;
  kind: Kind;
  dedupe_key: string;
  covers: string[];
  title: string;
  body: string;
  idea_id: string | null;
  handicapper_id: string | null;
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** "Ravens +3.5"; parlays and teasers like the app ("6-pt teaser: A + B"). Matches web ideaTitle. */
export function ideaTitle(i: Pick<Idea, 'legs' | 'teaser_points'>): string {
  const legs = [...i.legs].sort((a, b) => a.position - b.position);
  if (legs.length > 1) return `${i.teaser_points ? `${i.teaser_points}-pt teaser` : 'Parlay'}: ${legs.map((l) => l.selection).join(' + ')}`;
  return legs[0]?.selection ?? 'a bet';
}

/** Broadcast style: "Kostos" from "Nick Kostos"; a show name ("All In Sports") stays whole. */
export function callerName(full: string): string {
  const w = full.trim().split(/\s+/);
  return w.length === 2 ? w[1] : full.trim();
}

/** Who made the call: the guest when it's a guest's pick, else the handicapper. */
export function caller(i: Idea, cappers: Map<string, Handicapper>): { name: string; handicapperId: string } {
  if (i.attribution === 'guest') {
    const seeded = i.guest_handicapper_id ? cappers.get(i.guest_handicapper_id) : undefined;
    const name = seeded?.name ?? i.guest_name ?? cappers.get(i.handicapper_id)?.name ?? 'Someone';
    return { name: callerName(name), handicapperId: seeded?.id ?? i.handicapper_id };
  }
  return { name: callerName(cappers.get(i.handicapper_id)?.name ?? 'Someone'), handicapperId: i.handicapper_id };
}

const RESULT_WORD: Record<Exclude<Result, 'pending'>, string> = { won: 'won', lost: 'lost', push: 'pushed', void: 'was voided' };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "3 won, 1 lost, 1 push" — only the outcomes that happened, in a fixed order. */
export function tally(results: Result[]): string {
  const n = (r: Result) => results.filter((x) => x === r).length;
  const parts = [
    n('won') && `${n('won')} won`,
    n('lost') && `${n('lost')} lost`,
    n('push') && plural(n('push'), 'push', 'pushes'),
    n('void') && `${n('void')} void`,
  ].filter(Boolean);
  return parts.join(', ');
}

/** A list of bets for a body, at most three named: "A · B · C and 2 more". */
function listOf(titles: string[]): string {
  const shown = titles.slice(0, 3).join(' · ');
  return titles.length > 3 ? `${shown} and ${titles.length - 3} more` : shown;
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** "+3 (-115)", "-110" for a moneyline, "o/u 47.5" is left to the selection itself. */
export function fmtNumber(p: { line: number | null; price: number | null }, isTotal = false): string {
  if (p.line != null) {
    const line = isTotal ? `${p.line}` : signed(p.line);
    return p.price != null ? `${line} (${signed(p.price)})` : line;
  }
  return p.price != null ? signed(p.price) : '—';
}

const BOOK_NAME: Record<string, string> = { draftkings: 'DraftKings', fanduel: 'FanDuel', betmgm: 'BetMGM', caesars: 'Caesars' };
const bookName = (b: string) => BOOK_NAME[b.toLowerCase()] ?? b;

/** Short stable key for a grouped row. */
export const groupKey = (covers: string[]) => `group:${sha256Hex([...covers].sort().join(',')).slice(0, 24)}`;

// ---------------------------------------------------------------------------
// Planning (pure)
// ---------------------------------------------------------------------------

/** user → targets they already have an alert for (by kind). */
export type Covered = Map<string, Set<string>>;
const coveredKey = (user: string, kind: Kind) => `${user}|${kind}`;

export function coveredFrom(rows: { user_id: string; kind: Kind; covers: string[]; dedupe_key: string }[]): Covered {
  const m: Covered = new Map();
  for (const r of rows) {
    const k = coveredKey(r.user_id, r.kind);
    const s = m.get(k) ?? new Set<string>();
    for (const c of r.covers.length ? r.covers : [r.dedupe_key]) s.add(c);
    m.set(k, s);
  }
  return m;
}
const isCovered = (c: Covered, user: string, kind: Kind, target: string) => !!c.get(coveredKey(user, kind))?.has(target);

/** True while some leg's game hasn't started (or its start is unknown): the call can still be bet. */
export const stillOpen = (i: Idea, now: number) => i.legs.some((l) => !l.starts_at || Date.parse(l.starts_at) > now);

/**
 * new_call: followers of the show's handicapper or of a seeded guest, grouped per user + caller.
 * Only calls that can still be bet — "see the current line" means nothing once every game has started.
 */
export function planNewCalls(ideas: Idea[], follows: Follow[], cappers: Map<string, Handicapper>, covered: Covered, now = Date.now()): Draft[] {
  const followersOf = new Map<string, Set<string>>();
  for (const f of follows) followersOf.set(f.target_id, (followersOf.get(f.target_id) ?? new Set()).add(f.user_id));

  // user → caller → ideas
  const byUser = new Map<string, Map<string, { who: ReturnType<typeof caller>; ideas: Idea[] }>>();
  for (const i of ideas) {
    if (i.attribution === 'lean' || i.result !== 'pending' || !i.legs.length || !stillOpen(i, now)) continue;
    const who = caller(i, cappers);
    const users = new Set([...(followersOf.get(i.handicapper_id) ?? []), ...(i.guest_handicapper_id ? followersOf.get(i.guest_handicapper_id) ?? [] : [])]);
    for (const u of users) {
      if (isCovered(covered, u, 'new_call', i.id)) continue;
      const callers = byUser.get(u) ?? new Map();
      const g = callers.get(who.name) ?? { who, ideas: [] };
      g.ideas.push(i);
      callers.set(who.name, g);
      byUser.set(u, callers);
    }
  }

  const out: Draft[] = [];
  for (const [user, callers] of byUser) {
    for (const { who, ideas: list } of callers.values()) {
      if (list.length === 1) {
        const i = list[0];
        out.push({
          user_id: user, kind: 'new_call', dedupe_key: i.id, covers: [i.id],
          title: `${who.name} called ${ideaTitle(i)}.`, body: 'See the reasoning and current line.',
          idea_id: i.id, handicapper_id: who.handicapperId,
        });
      } else {
        const covers = list.map((i) => i.id);
        out.push({
          user_id: user, kind: 'new_call', dedupe_key: groupKey(covers), covers,
          title: `${who.name} called ${list.length} bets.`,
          body: `${listOf(list.map(ideaTitle))}. See the reasoning and current lines.`,
          idea_id: null, handicapper_id: who.handicapperId,
        });
      }
    }
  }
  return out;
}

/** result: one per graded idea per user who tailed it; several at once → one grouped row. */
export function planResults(graded: Idea[], tails: Tail[], cappers: Map<string, Handicapper>, covered: Covered): Draft[] {
  const ideaById = new Map(graded.filter((i) => i.result !== 'pending').map((i) => [i.id, i]));
  const byUser = new Map<string, Idea[]>();
  for (const t of tails) {
    const i = ideaById.get(t.idea_id);
    if (!i || isCovered(covered, t.author_id, 'result', i.id)) continue;
    const list = byUser.get(t.author_id) ?? [];
    if (!list.includes(i)) list.push(i);
    byUser.set(t.author_id, list);
  }
  const out: Draft[] = [];
  for (const [user, list] of byUser) {
    if (list.length === 1) {
      const i = list[0];
      const who = caller(i, cappers);
      out.push({
        user_id: user, kind: 'result', dedupe_key: i.id, covers: [i.id],
        title: `Final whistle: ${ideaTitle(i)} ${RESULT_WORD[i.result as Exclude<Result, 'pending'>]}.`,
        body: `You tailed ${who.name}. See how the call finished.`,
        idea_id: i.id, handicapper_id: who.handicapperId,
      });
    } else {
      const covers = list.map((i) => i.id);
      out.push({
        user_id: user, kind: 'result', dedupe_key: groupKey(covers), covers,
        title: 'Final whistle. Here’s how your calls finished.',
        body: `${plural(list.length, 'call')} you tailed: ${tally(list.map((i) => i.result))}.`,
        idea_id: null, handicapper_id: null,
      });
    }
  }
  return out;
}

export const moveKey = (m: LineMove) => `${m.idea_id}:${m.book.toLowerCase()}${m.leg_id ? `:${m.leg_id}` : ''}:${m.to.line ?? 'null'}:${m.to.price ?? 'null'}`;

/** line_moved: users who tailed the idea; one row per user per idea (books listed together). */
export function planLineMoves(moves: LineMove[], ideas: Map<string, Idea & { bet_type?: string }>, tails: Tail[], covered: Covered): Draft[] {
  const tailers = new Map<string, Set<string>>();
  for (const t of tails) tailers.set(t.idea_id, (tailers.get(t.idea_id) ?? new Set()).add(t.author_id));
  // Last move per idea + book + leg wins (a file may carry two steps).
  const latest = new Map<string, LineMove>();
  for (const m of moves) {
    if (!m.from || !ideas.has(m.idea_id)) continue;
    if (m.from.line === m.to.line && m.from.price === m.to.price) continue;
    latest.set(`${m.idea_id}:${m.book.toLowerCase()}:${m.leg_id ?? ''}`, m);
  }
  const perIdea = new Map<string, LineMove[]>();
  for (const m of latest.values()) perIdea.set(m.idea_id, [...(perIdea.get(m.idea_id) ?? []), m]);

  const out: Draft[] = [];
  for (const [ideaId, list] of perIdea) {
    const idea = ideas.get(ideaId)!;
    const isTotal = idea.bet_type === 'total';
    const legs = new Set(list.map((m) => m.selection ?? ''));
    // One leg: name it ("Ravens +3.5"); several legs of a parlay: name the idea, and each leg below.
    const what = legs.size === 1 ? (list[0].selection ?? ideaTitle(idea)) : ideaTitle(idea);
    const part = (m: LineMove) => `${bookName(m.book)}${legs.size > 1 && m.selection ? ` ${m.selection}` : ''} ${fmtNumber(m.to, isTotal)}`;
    for (const user of tailers.get(ideaId) ?? []) {
      const fresh = list.filter((m) => !isCovered(covered, user, 'line_moved', moveKey(m)));
      if (!fresh.length) continue;
      const covers = fresh.map(moveKey).sort();
      const one = fresh.length === 1 ? fresh[0] : null;
      out.push({
        user_id: user, kind: 'line_moved', dedupe_key: one ? moveKey(one) : groupKey(covers), covers,
        title: one ? `Line moved: ${what} is ${fmtNumber(one.to, isTotal)} at ${bookName(one.book)}.` : `Line moved on ${what}.`,
        body: one
          ? `It was ${fmtNumber(one.from!, isTotal)}. See the current line.`
          : `${fresh.map(part).join(' · ')}. See the current line.`,
        idea_id: ideaId, handicapper_id: idea.handicapper_id,
      });
    }
  }
  return out;
}

export interface DailyInput {
  /** The US-Eastern date being summed up, YYYY-MM-DD. */
  date: string;
  /** Confirmed, non-lean calls made that day (moment time), with the handicappers who'd count them. */
  calls: { idea_id: string; handicapper_ids: string[] }[];
  /** Ideas graded that day. */
  results: { idea_id: string; handicapper_ids: string[]; result: Result }[];
}

/** daily: per user who follows a handicapper, counts from the ones they follow. Nothing to count → nothing sent. */
export function planDaily(input: DailyInput, follows: Follow[], covered: Covered): Draft[] {
  const followed = new Map<string, Set<string>>();
  for (const f of follows) followed.set(f.user_id, (followed.get(f.user_id) ?? new Set()).add(f.target_id));
  const out: Draft[] = [];
  for (const [user, ids] of followed) {
    if (isCovered(covered, user, 'daily', input.date)) continue;
    const mine = (h: string[]) => h.some((id) => ids.has(id));
    const calls = input.calls.filter((c) => mine(c.handicapper_ids)).length;
    const done = input.results.filter((r) => r.result !== 'pending' && mine(r.handicapper_ids)).map((r) => r.result);
    if (!calls && !done.length) continue;
    const parts: string[] = [];
    if (calls) parts.push(`Yesterday: ${plural(calls, 'call')} from the handicappers you follow.`);
    if (done.length) parts.push(`${calls ? '' : 'Yesterday: '}${plural(done.length, 'call')} finished — ${tally(done)}.`);
    out.push({
      user_id: user, kind: 'daily', dedupe_key: input.date, covers: [input.date],
      title: 'The Daily ROAR', body: parts.join(' '), idea_id: null, handicapper_id: null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Time + arguments
// ---------------------------------------------------------------------------

/** "24h", "90m", "3d" or an ISO time → a Date. */
export function parseSince(s: string, now = Date.now()): Date {
  const m = /^(\d+)\s*([mhd])$/i.exec(s.trim());
  if (m) return new Date(now - Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2].toLowerCase() as 'm' | 'h' | 'd']);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error(`--since: use 24h, 90m, 3d or an ISO time (got "${s}")`);
  return d;
}

const ET = 'America/New_York';

/** YYYY-MM-DD of an instant in US Eastern. */
export function etDate(t: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
}

/** The calendar day before YYYY-MM-DD. */
export const prevDate = (d: string) => new Date(new Date(`${d}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);

/** [start, end) of a US-Eastern calendar day, as instants. */
export function etDayRange(date: string): { start: Date; end: Date } {
  const at = (d: string) => {
    // Find the UTC instant whose Eastern wall clock is d 00:00 (offset is -4 or -5).
    for (const off of [4, 5]) {
      const t = new Date(`${d}T00:00:00Z`).getTime() + off * 3_600_000;
      if (etDate(t) === d && etDate(t - 3_600_000) !== d) return new Date(t);
    }
    return new Date(`${d}T05:00:00Z`);
  };
  const next = new Date(new Date(`${date}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
  return { start: at(date), end: at(next) };
}

// ---------------------------------------------------------------------------
// I/O (the PostgREST client is passed in)
// ---------------------------------------------------------------------------

export const IDEA_COLS = 'id,handicapper_id,guest_handicapper_id,attribution,guest_name,teaser_points,result,bet_type,legs:bet_legs(selection,position,starts_at)';
const inList = (ids: string[]) => `(${ids.map((i) => `"${i}"`).join(',')})`;
const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export async function ideasByIds(db: Db, ids: string[]): Promise<(Idea & { bet_type: string })[]> {
  const out: (Idea & { bet_type: string })[] = [];
  for (const c of chunks([...new Set(ids)], 80)) out.push(...(await selectAll<Idea & { bet_type: string }>(db, `bet_ideas?select=${IDEA_COLS}&id=in.${inList(c)}`)));
  return out;
}

export async function tailsOn(db: Db, ideaIds: string[], onlyUser: string | null): Promise<Tail[]> {
  const out: Tail[] = [];
  const who = onlyUser ? `&author_id=eq.${encodeURIComponent(onlyUser)}` : '';
  for (const c of chunks([...new Set(ideaIds)], 80)) out.push(...(await selectAll<Tail>(db, `takes?select=author_id,idea_id&action=eq.tail&idea_id=in.${inList(c)}${who}`)));
  return out;
}

/** Existing alerts of these kinds for these users that cover any of these targets. */
export async function existingCovers(db: Db, kind: Kind, users: string[], targets: string[]): Promise<Parameters<typeof coveredFrom>[0]> {
  const out: Parameters<typeof coveredFrom>[0] = [];
  if (!users.length || !targets.length) return out;
  for (const uc of chunks([...new Set(users)], 50)) {
    for (const tc of chunks([...new Set(targets)], 40)) {
      const ov = `{${tc.map((t) => `"${t}"`).join(',')}}`;
      out.push(...(await selectAll<Parameters<typeof coveredFrom>[0][number]>(
        db,
        `notifications?select=user_id,kind,covers,dedupe_key&kind=eq.${kind}&user_id=in.${inList(uc)}&covers=ov.${encodeURIComponent(ov)}`,
      )));
    }
  }
  return out;
}

export async function insertDrafts(db: Db, drafts: Draft[]): Promise<number> {
  let n = 0;
  for (const c of chunks(drafts, 200)) {
    const rows = await db<{ id: string }[]>(
      'POST', 'notifications?on_conflict=user_id,kind,dedupe_key&select=id', c, 'resolution=ignore-duplicates,return=representation',
    );
    n += rows.length;
  }
  return n;
}

/**
 * new_call rows for these ideas, now: only confirmed, non-lean, ungraded calls with a game still
 * to start, to the followers who don't have one for them yet. What the x-checks Edge Function
 * runs right after a load; `pnpm notify` covers the same ideas by confirmed_at and skips them.
 */
export async function notifyNewCalls(db: Db, ideaIds: string[], now = Date.now()): Promise<{ planned: number; inserted: number; drafts: Draft[] }> {
  if (!ideaIds.length) return { planned: 0, inserted: 0, drafts: [] };
  const ideas: Idea[] = [];
  for (const c of chunks([...new Set(ideaIds)], 80)) {
    ideas.push(...(await selectAll<Idea>(db, `bet_ideas?select=${IDEA_COLS}&review_status=eq.confirmed&id=in.${inList(c)}`)));
  }
  if (!ideas.length) return { planned: 0, inserted: 0, drafts: [] };
  const cappers = new Map((await selectAll<Handicapper>(db, 'handicappers?select=id,name')).map((h) => [h.id, h]));
  const targets = [...new Set(ideas.flatMap((i) => [i.handicapper_id, ...(i.guest_handicapper_id ? [i.guest_handicapper_id] : [])]))];
  const follows = await selectAll<Follow>(db, `follows?select=user_id,target_id&target_kind=eq.handicapper&target_id=in.(${targets.map((t) => `"${t}"`).join(',')})`);
  const covered = coveredFrom(await existingCovers(db, 'new_call', [...new Set(follows.map((f) => f.user_id))], ideas.map((i) => i.id)));
  const drafts = planNewCalls(ideas, follows, cappers, covered, now);
  return { planned: drafts.length, inserted: drafts.length ? await insertDrafts(db, drafts) : 0, drafts };
}
