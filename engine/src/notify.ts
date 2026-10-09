/**
 * Alerts: writes Inbox notifications with the secret key (service role). Idempotent —
 * every row carries a dedupe key that is unique per user + kind, and grouped rows list
 * every target they speak for in `covers`, so running it twice sends nothing new.
 *
 *   pnpm notify                          # since the last full run (24h on the first one)
 *   pnpm notify --dry-run                # what it would send, writes nothing
 *   pnpm notify --since 24h              # or 90m, 3d, or an ISO time
 *   pnpm notify --only-user user_abc     # send to one Clerk user only (tests)
 *   pnpm notify --no-daily               # skip The Daily ROAR
 *   pnpm notify --line-moves <file|dir>  # read line moves from here (default engine/out/)
 *
 * What it sends (copy follows brand-final/BRAND.md — short, specific, "the call"):
 *   new_call    an idea confirmed since the window start → every follower of its handicapper
 *               (and of a seeded guest). "Kostos called Ravens +3.5." / "See the reasoning
 *               and current line." Several from one caller at once → "Kostos called 3 bets."
 *               Only ungraded calls with a game still to start (nothing to tail after kickoff).
 *   result      an idea you tailed got graded → "Final whistle: Ravens +3.5 won." Several at
 *               once → "Final whistle. Here's how your calls finished." with the counts.
 *   line_moved  from engine/out/line-moves-*.json (written by refresh-lines; optional) →
 *               users who tailed that idea.
 *   daily       "The Daily ROAR": yesterday's (US Eastern) calls and results from the
 *               handicappers you follow — counts only. Once per user per day; skipped when
 *               there is nothing to count.
 *
 * Leans are never announced as calls. Prints counts and titles only — never keys.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rest, selectAll } from './supabase.ts';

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
export const groupKey = (covers: string[]) => `group:${createHash('sha256').update([...covers].sort().join(',')).digest('hex').slice(0, 24)}`;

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

const moveKey = (m: LineMove) => `${m.idea_id}:${m.book.toLowerCase()}${m.leg_id ? `:${m.leg_id}` : ''}:${m.to.line ?? 'null'}:${m.to.price ?? 'null'}`;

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

export interface Args {
  dryRun: boolean;
  since: string | null;
  onlyUser: string | null;
  daily: boolean;
  lineMoves: string | null;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { dryRun: false, since: null, onlyUser: null, daily: true, lineMoves: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const val = () => {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${k} needs a value`);
      return v;
    };
    if (k === '--dry-run') a.dryRun = true;
    else if (k === '--since') a.since = val();
    else if (k === '--only-user') a.onlyUser = val();
    else if (k === '--no-daily') a.daily = false;
    else if (k === '--line-moves') a.lineMoves = val();
    else throw new Error(`Unknown option ${k}. Use --dry-run, --since 24h, --only-user <clerk id>, --no-daily, --line-moves <file|dir>`);
  }
  if (a.onlyUser && !/^user_[A-Za-z0-9]+$/.test(a.onlyUser)) throw new Error('--only-user takes a Clerk user id (user_…)');
  return a;
}

/** Every line-moves-*.json in a directory (or one file), keeping files written at or after `since`. */
export function readLineMoves(path: string, since: Date): { files: number; moves: LineMove[] } {
  if (!existsSync(path)) return { files: 0, moves: [] };
  const files = statSync(path).isDirectory()
    ? readdirSync(path).filter((f) => /^line-moves-.*\.json$/.test(f)).map((f) => join(path, f))
    : [path];
  const moves: LineMove[] = [];
  let used = 0;
  for (const f of files) {
    const doc = JSON.parse(readFileSync(f, 'utf8')) as { generated_at?: string; moves?: LineMove[] };
    const at = doc.generated_at ? new Date(doc.generated_at) : statSync(f).mtime;
    if (at < since || !Array.isArray(doc.moves)) continue;
    used++;
    for (const m of doc.moves) {
      if (m && typeof m.idea_id === 'string' && typeof m.book === 'string' && m.to) moves.push(m);
    }
  }
  return { files: used, moves };
}

// ---------------------------------------------------------------------------
// I/O
// ---------------------------------------------------------------------------

const IDEA_COLS = 'id,handicapper_id,guest_handicapper_id,attribution,guest_name,teaser_points,result,bet_type,legs:bet_legs(selection,position,starts_at)';
const inList = (ids: string[]) => `(${ids.map((i) => `"${i}"`).join(',')})`;
const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function ideasByIds(ids: string[]): Promise<(Idea & { bet_type: string })[]> {
  const out: (Idea & { bet_type: string })[] = [];
  for (const c of chunks([...new Set(ids)], 80)) out.push(...(await selectAll<Idea & { bet_type: string }>(`bet_ideas?select=${IDEA_COLS}&id=in.${inList(c)}`)));
  return out;
}

async function tailsOn(ideaIds: string[], onlyUser: string | null): Promise<Tail[]> {
  const out: Tail[] = [];
  const who = onlyUser ? `&author_id=eq.${encodeURIComponent(onlyUser)}` : '';
  for (const c of chunks([...new Set(ideaIds)], 80)) out.push(...(await selectAll<Tail>(`takes?select=author_id,idea_id&action=eq.tail&idea_id=in.${inList(c)}${who}`)));
  return out;
}

/** Existing alerts of these kinds for these users that cover any of these targets. */
async function existingCovers(kind: Kind, users: string[], targets: string[]): Promise<Parameters<typeof coveredFrom>[0]> {
  const out: Parameters<typeof coveredFrom>[0] = [];
  if (!users.length || !targets.length) return out;
  for (const uc of chunks([...new Set(users)], 50)) {
    for (const tc of chunks([...new Set(targets)], 40)) {
      const ov = `{${tc.map((t) => `"${t}"`).join(',')}}`;
      out.push(...(await selectAll<Parameters<typeof coveredFrom>[0][number]>(
        `notifications?select=user_id,kind,covers,dedupe_key&kind=eq.${kind}&user_id=in.${inList(uc)}&covers=ov.${encodeURIComponent(ov)}`,
      )));
    }
  }
  return out;
}

async function insertDrafts(drafts: Draft[]): Promise<number> {
  let n = 0;
  for (const c of chunks(drafts, 200)) {
    const rows = await rest<{ id: string }[]>(
      'POST', 'notifications?on_conflict=user_id,kind,dedupe_key&select=id', c, 'resolution=ignore-duplicates,return=representation',
    );
    n += rows.length;
  }
  return n;
}

async function startFrom(args: Args, scope: string, now: number): Promise<Date> {
  if (args.since) return parseSince(args.since, now);
  const [last] = await rest<{ started_at: string }[]>(
    'GET', `notify_runs?select=started_at&scope=eq.${encodeURIComponent(scope)}&dry_run=is.false&error=is.null&finished_at=not.is.null&order=started_at.desc&limit=1`, undefined, '',
  );
  // Ten minutes of overlap: an idea confirmed mid-run is still seen; the dedupe key absorbs repeats.
  return last ? new Date(new Date(last.started_at).getTime() - 10 * 60_000) : parseSince('24h', now);
}

export async function run(args: Args, now = Date.now()) {
  const scope = args.onlyUser ? `user:${args.onlyUser}` : 'all';
  const since = await startFrom(args, scope, now);
  const sinceIso = since.toISOString();
  console.log(`notify ${args.dryRun ? '(dry run) ' : ''}· scope ${args.onlyUser ? 'one user' : 'everyone'} · since ${sinceIso}`);

  let runId: number | null = null;
  if (!args.dryRun) {
    const [r] = await rest<{ id: number }[]>('POST', 'notify_runs?select=id', [{ scope, since: sinceIso, started_at: new Date(now).toISOString() }], 'return=representation');
    runId = r.id;
  }

  try {
    const cappers = new Map((await selectAll<Handicapper>('handicappers?select=id,name')).map((h) => [h.id, h]));
    const who = args.onlyUser ? `&user_id=eq.${encodeURIComponent(args.onlyUser)}` : '';
    const follows = await selectAll<Follow>(`follows?select=user_id,target_id&target_kind=eq.handicapper${who}`);

    // new_call
    const confirmed = await selectAll<Idea>(
      `bet_ideas?select=${IDEA_COLS}&review_status=eq.confirmed&confirmed_at=gte.${encodeURIComponent(sinceIso)}&order=confirmed_at`,
    );
    const callUsers = [...new Set(follows.map((f) => f.user_id))];
    const callCovered = coveredFrom(await existingCovers('new_call', callUsers, confirmed.map((i) => i.id)));
    const newCalls = planNewCalls(confirmed, follows, cappers, callCovered, now);

    // result
    const graded = await selectAll<Idea>(
      `bet_ideas?select=${IDEA_COLS}&review_status=eq.confirmed&result=neq.pending&graded_at=gte.${encodeURIComponent(sinceIso)}`,
    );
    const gradedTails = await tailsOn(graded.map((i) => i.id), args.onlyUser);
    const resCovered = coveredFrom(await existingCovers('result', gradedTails.map((t) => t.author_id), graded.map((i) => i.id)));
    const results = planResults(graded, gradedTails, cappers, resCovered);

    // line_moved (optional input)
    const lmPath = args.lineMoves ?? fileURLToPath(new URL('../out/', import.meta.url));
    const lm = readLineMoves(lmPath, since);
    let lineMoves: Draft[] = [];
    if (lm.moves.length) {
      const ideas = new Map((await ideasByIds(lm.moves.map((m) => m.idea_id))).map((i) => [i.id, i]));
      const moveTails = await tailsOn([...ideas.keys()], args.onlyUser);
      const keys = lm.moves.map(moveKey);
      const lmCovered = coveredFrom(await existingCovers('line_moved', moveTails.map((t) => t.author_id), keys));
      lineMoves = planLineMoves(lm.moves, ideas, moveTails, lmCovered);
    }

    // daily — yesterday, US Eastern
    let daily: Draft[] = [];
    if (args.daily && follows.length) {
      const yesterday = prevDate(etDate(now));
      const { start, end } = etDayRange(yesterday);
      const [s, e] = [encodeURIComponent(start.toISOString()), encodeURIComponent(end.toISOString())];
      const called = await selectAll<{ id: string; handicapper_id: string; guest_handicapper_id: string | null; attribution: string }>(
        `bet_ideas?select=id,handicapper_id,guest_handicapper_id,attribution,moments!inner(posted_at)&review_status=eq.confirmed&attribution=neq.lean&moments.posted_at=gte.${s}&moments.posted_at=lt.${e}`,
      );
      const finished = await selectAll<{ id: string; handicapper_id: string; guest_handicapper_id: string | null; result: Result }>(
        `bet_ideas?select=id,handicapper_id,guest_handicapper_id,result&review_status=eq.confirmed&attribution=neq.lean&result=neq.pending&graded_at=gte.${s}&graded_at=lt.${e}`,
      );
      const hs = (i: { handicapper_id: string; guest_handicapper_id: string | null }) => [i.handicapper_id, ...(i.guest_handicapper_id ? [i.guest_handicapper_id] : [])];
      const dailyCovered = coveredFrom(await existingCovers('daily', callUsers, [yesterday]));
      daily = planDaily(
        { date: yesterday, calls: called.map((i) => ({ idea_id: i.id, handicapper_ids: hs(i) })), results: finished.map((i) => ({ idea_id: i.id, handicapper_ids: hs(i), result: i.result })) },
        follows, dailyCovered,
      );
    }

    const all = [...newCalls, ...results, ...lineMoves, ...daily];
    const planned = { new_call: newCalls.length, result: results.length, line_moved: lineMoves.length, daily: daily.length };
    console.log(
      `found ${confirmed.length} newly confirmed · ${graded.length} newly graded · ${lm.moves.length} line moves in ${lm.files} file(s) · ${follows.length} follows`,
    );
    for (const d of all.slice(0, 20)) console.log(`  ${d.kind.padEnd(10)} ${d.title} — ${d.body}`);
    if (all.length > 20) console.log(`  … and ${all.length - 20} more`);

    if (args.dryRun) {
      console.log(`would send ${all.length}: ${JSON.stringify(planned)}`);
      return { planned, inserted: 0 };
    }
    const inserted = await insertDrafts(all);
    await rest('PATCH', `notify_runs?id=eq.${runId}`, { finished_at: new Date().toISOString(), counts: { ...planned, inserted } });
    console.log(`sent ${inserted} (planned ${all.length}: ${JSON.stringify(planned)})`);
    return { planned, inserted };
  } catch (e) {
    if (runId != null) await rest('PATCH', `notify_runs?id=eq.${runId}`, { finished_at: new Date().toISOString(), error: String((e as Error).message).slice(0, 500) }).catch(() => undefined);
    throw e;
  }
}

if (import.meta.main) {
  try {
    await run(parseArgs(process.argv.slice(2)));
  } catch (e) {
    console.error(`notify failed: ${(e as Error).message}`);
    process.exit(1);
  }
}
