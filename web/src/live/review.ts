/**
 * The review queue (#/review): bet ideas the engine marked needs_review, for an
 * admin to confirm, fix or reject. Friends only see confirmed ideas, so this is
 * how an unsure bet becomes visible.
 *
 * Two implementations behind one ReviewApi:
 *   * live — the admin-checked RPCs in supabase/migrations/20261009231500_review_queue.sql
 *     (is_admin, review_queue, review_set, review_edit, review_undo) on the app's shared
 *     client (live/supabase.ts, which carries the Clerk token). Anyone who isn't in
 *     public.admins gets is_admin() = false and a 42501 from the rest.
 *   * demo — a few fixture ideas, actions in memory (Storybook, the demo prototype).
 *
 * Pure helpers first (mapping, patches, validation), then the two APIs, then hooks.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BetIdea, BetType, Episode, Handicapper, Line, Moment } from '../domain/types';
import type { ReviewReport } from '../domain/reviewReport';
import type { AuthAdapter } from '../auth/types';
import * as fx from '../fixtures';
import { num, rowToEpisode, rowToIdea, rowToMoment, videoAt, type LiveIdea } from './bets';
import type { EpisodeRow, HandicapperRefRow, IdeaRow, LineRow, MomentRow } from './rows';
import { setSupabaseToken, supabase, supabaseConfigured } from './supabase';

// ---- types --------------------------------------------------------------------------

export type ReviewStatus = 'needs_review' | 'confirmed' | 'rejected';
export type Attribution = BetIdea['attribution'];

/** One idea in the queue, with what the review card shows. */
export interface ReviewItem {
  /** The idea as the app's domain type (legs, reasons, match, lines). */
  idea: BetIdea;
  /** Leg ids in leg order (edits are per leg). */
  legIds: string[];
  status: ReviewStatus;
  moment: Moment;
  /** Null for an X post. */
  episode: Episode | null;
  /** Link to the moment: the video at its timestamp, or the post. */
  momentUrl: string | null;
  handicapper: { id: string; name: string };
  /** The guest's own handicapper profile, when they have one. */
  guest: { id: string; name: string } | null;
  /** The engine's extraction confidence, 0–1 (null if it didn't say). */
  confidence: number | null;
  /** Multi-leg ideas: latest price per book for each leg. */
  legLines?: Line[][];
  /** When the newest price was captured. */
  linesAsOf: string | null;
  /** The game has been graded already (needs_review ideas still get graded). */
  result: BetIdea['result'];
  /** Fixture data (demo / Storybook). */
  sample: boolean;
}

/** A fix. Only the fields that change; everything optional. */
export interface ReviewPatch {
  betType?: BetType;
  attribution?: Attribution;
  guestName?: string | null;
  /** Handicapper slug, or null to clear. */
  guestHandicapper?: string | null;
  statedPrice?: number | null;
  legs?: { id: string; selection?: string; statedLine?: number | null }[];
}

export type ReviewWrite = { ok: true; logId: number | null } | { ok: false; error: string };

export interface ReviewPage {
  /** needs_review ideas in the database (not just this page). */
  total: number;
  items: ReviewItem[];
}

export interface ReviewApi {
  readonly kind: 'demo' | 'live';
  isAdmin(): Promise<boolean>;
  queue(opts?: { limit?: number; offset?: number }): Promise<ReviewPage>;
  /** How many ideas need review. */
  count(): Promise<number>;
  setStatus(ideaId: string, status: 'confirmed' | 'rejected', note?: string): Promise<ReviewWrite>;
  /** Save a fix; `confirm` (default true) confirms it in the same step. */
  edit(ideaId: string, patch: ReviewPatch, opts?: { confirm?: boolean; note?: string }): Promise<ReviewWrite>;
  /** Put the idea back exactly as that action found it. */
  undo(logId: number): Promise<ReviewWrite>;
  /** Called after every successful write. Returns unsubscribe. */
  subscribe(fn: () => void): () => void;
  /** The engine's latest weekly review report (review_reports, admin-only), or null. */
  latestReport(): Promise<ReviewReport | null>;
}

// ---- rows (what review_queue returns) ------------------------------------------------

export interface ReviewRow {
  idea: IdeaRow;
  lines: LineRow[];
  moment: Omit<MomentRow, 'bet_ideas'>;
  episode: EpisodeRow | null;
  handicapper: HandicapperRefRow;
  guest_handicapper: HandicapperRefRow | null;
}

export interface ReviewQueueRow {
  total: number;
  items: ReviewRow[];
}

// ---- pure helpers --------------------------------------------------------------------

/** One review_queue row → a ReviewItem. Missing data stays missing. */
export function itemFromRow(r: ReviewRow): ReviewItem {
  const slugs = new Map<string, string>([[r.handicapper.id, r.handicapper.slug]]);
  if (r.guest_handicapper) slugs.set(r.guest_handicapper.id, r.guest_handicapper.slug);
  const slugOf = (id: string) => slugs.get(id) ?? id;
  const moment = rowToMoment({ ...r.moment, bet_ideas: [r.idea] }, slugOf);
  if (!moment) throw new Error(`Moment ${r.moment.id} has no video timestamp or post link`);
  const momentT = r.moment.source_kind === 'youtube' ? r.moment.t_seconds : null;
  const live: LiveIdea = rowToIdea(r.idea, { slugOf, momentT, lines: r.lines });
  const episode = r.episode ? rowToEpisode(r.episode, slugOf) : null;
  const { legLines, linesAsOf, ...rest } = live;
  // Strip the live-only extras so the item's idea is a plain BetIdea (they're kept on the item).
  const idea: BetIdea = {
    id: rest.id, handicapperId: rest.handicapperId, momentId: rest.momentId, attribution: rest.attribution,
    betType: rest.betType, legs: rest.legs, statedPrice: rest.statedPrice, reasons: rest.reasons, match: rest.match,
    lines: rest.lines, linesAreSample: false, tails: rest.tails, fades: rest.fades, comments: rest.comments, result: rest.result,
    ...(rest.guestName ? { guestName: rest.guestName } : {}),
    ...(rest.guestId ? { guestId: rest.guestId } : {}),
    ...(rest.teaserPoints !== undefined ? { teaserPoints: rest.teaserPoints } : {}),
  };
  const legIds = [...(r.idea.bet_legs ?? [])].sort((a, b) => a.position - b.position).map((l) => l.id);
  return {
    idea,
    legIds,
    status: r.idea.review_status,
    moment,
    episode,
    momentUrl: moment.source.kind === 'youtube' ? (episode ? videoAt(episode, moment.source.t) : null) : moment.source.kind === 'x' ? moment.source.url : null,
    handicapper: { id: r.handicapper.slug, name: r.handicapper.name },
    guest: r.guest_handicapper ? { id: r.guest_handicapper.slug, name: r.guest_handicapper.name } : null,
    confidence: num(r.idea.extraction_confidence),
    ...(legLines ? { legLines } : {}),
    linesAsOf,
    result: rest.result,
    sample: false,
  };
}

/** The engine confirms on its own at this confidence (engine/README.md, load). */
export const AUTO_CONFIRM_AT = 0.75;

/** Why the engine left it for a person, in plain words. */
export function whyFlagged(item: ReviewItem): string[] {
  const out: string[] = [];
  if (item.idea.attribution === 'lean') out.push('A lean, not a bet');
  if (item.confidence !== null && item.confidence < AUTO_CONFIRM_AT) out.push(`Engine ${Math.round(item.confidence * 100)}% sure`);
  if (item.confidence === null) out.push('No confidence given');
  if (item.idea.match.status === 'ambiguous') out.push('Market unclear');
  if (item.idea.match.status === 'unmatched') out.push('No game found');
  return out;
}

/** The patch as review_edit expects it. */
export function patchToRpc(p: ReviewPatch, opts: { confirm?: boolean } = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (p.betType !== undefined) out.bet_type = p.betType;
  if (p.attribution !== undefined) out.attribution = p.attribution;
  if (p.guestName !== undefined) out.guest_name = p.guestName;
  if (p.guestHandicapper !== undefined) out.guest_handicapper = p.guestHandicapper;
  if (p.statedPrice !== undefined) out.stated_price = p.statedPrice;
  if (p.legs?.length) {
    out.legs = p.legs.map((l) => ({
      id: l.id,
      ...(l.selection !== undefined ? { selection: l.selection } : {}),
      ...(l.statedLine !== undefined ? { stated_line: l.statedLine } : {}),
    }));
  }
  if (opts.confirm ?? true) out.review_status = 'confirmed';
  return out;
}

export const isEmptyPatch = (p: ReviewPatch) =>
  p.betType === undefined && p.attribution === undefined && p.guestName === undefined && p.guestHandicapper === undefined && p.statedPrice === undefined && !p.legs?.length;

/** What the editor holds: strings for the number fields so a half-typed "-3." survives. */
export interface ReviewDraft {
  betType: BetType;
  attribution: Attribution;
  guestName: string;
  /** Handicapper slug, or '' for none. */
  guestHandicapper: string;
  statedPrice: string;
  legs: { id: string; selection: string; statedLine: string }[];
}

const numText = (n: number | null) => (n === null ? '' : String(n));

export function draftOf(item: ReviewItem): ReviewDraft {
  return {
    betType: item.idea.betType,
    attribution: item.idea.attribution,
    guestName: item.idea.guestName ?? '',
    guestHandicapper: item.idea.guestId ?? '',
    statedPrice: item.idea.statedPrice === null ? '' : item.idea.statedPrice > 0 ? `+${item.idea.statedPrice}` : String(item.idea.statedPrice),
    legs: item.idea.legs.map((l, i) => ({ id: item.legIds[i], selection: l.selection, statedLine: numText(l.statedLine) })),
  };
}

/** "+120" / "-110" / "" → number | null; NaN when it isn't a number. */
export function parseNumber(s: string): number | null {
  const t = s.trim().replace(/^\+/, '');
  if (t === '') return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** Problems with a draft, by field ('price', 'guest', 'leg:<id>:selection', 'leg:<id>:line'). Empty = fine. */
export function validateDraft(d: ReviewDraft): Record<string, string> {
  const e: Record<string, string> = {};
  const price = parseNumber(d.statedPrice);
  if (Number.isNaN(price) || (price !== null && (!Number.isInteger(price) || Math.abs(price) < 100 || Math.abs(price) > 100000))) {
    e.price = 'American odds, like -110 or +120. Leave it empty if no price was said.';
  }
  if (d.attribution === 'guest' && !d.guestName.trim() && !d.guestHandicapper) e.guest = 'Name the guest.';
  if (d.guestName.trim().length > 60) e.guest = 'Keep the name under 60 characters.';
  for (const l of d.legs) {
    if (!l.selection.trim()) e[`leg:${l.id}:selection`] = 'Say what the bet is.';
    else if (l.selection.trim().length > 200) e[`leg:${l.id}:selection`] = 'Keep it under 200 characters.';
    const line = parseNumber(l.statedLine);
    if (Number.isNaN(line) || (line !== null && Math.abs(line) >= 10000)) e[`leg:${l.id}:line`] = 'A number like -3.5 or 47. Empty if no line was said.';
  }
  return e;
}

/** Only what the draft changes, as a patch. Call validateDraft first. */
export function patchFromDraft(item: ReviewItem, d: ReviewDraft): ReviewPatch {
  const p: ReviewPatch = {};
  const i = item.idea;
  if (d.betType !== i.betType) p.betType = d.betType;
  if (d.attribution !== i.attribution) p.attribution = d.attribution;
  const guestHandicapper = d.guestHandicapper || null;
  if (guestHandicapper !== (i.guestId ?? null)) p.guestHandicapper = guestHandicapper;
  const guestName = d.guestName.trim() || null;
  if (guestName !== (i.guestName ?? null)) p.guestName = guestName;
  const price = parseNumber(d.statedPrice);
  if (price !== i.statedPrice) p.statedPrice = price;
  const legs: NonNullable<ReviewPatch['legs']> = [];
  d.legs.forEach((l, n) => {
    const was = i.legs[n];
    const change: NonNullable<ReviewPatch['legs']>[number] = { id: l.id };
    if (l.selection.trim() !== was.selection) change.selection = l.selection.trim();
    const line = parseNumber(l.statedLine);
    if (line !== was.statedLine) change.statedLine = line === null ? null : Math.round(line * 10) / 10;
    if (Object.keys(change).length > 1) legs.push(change);
  });
  if (legs.length) p.legs = legs;
  return p;
}

/** The item after a patch (and optionally confirmed) — what the server stores, shown locally. */
export function applyPatch(item: ReviewItem, p: ReviewPatch, handicappers: Pick<Handicapper, 'id' | 'name'>[], status: ReviewStatus = item.status): ReviewItem {
  const idea: BetIdea = { ...item.idea, legs: item.idea.legs.map((l) => ({ ...l })) };
  if (p.betType !== undefined) idea.betType = p.betType;
  if (p.attribution !== undefined) idea.attribution = p.attribution;
  if (p.statedPrice !== undefined) idea.statedPrice = p.statedPrice;
  let guest = item.guest;
  if (p.guestHandicapper !== undefined) {
    const h = p.guestHandicapper ? handicappers.find((x) => x.id === p.guestHandicapper) : undefined;
    guest = h ? { id: h.id, name: h.name } : null;
    if (guest) idea.guestId = guest.id;
    else delete idea.guestId;
    if (guest && p.guestName === undefined) idea.guestName = guest.name;
  }
  if (p.guestName !== undefined) {
    if (p.guestName) idea.guestName = p.guestName;
    else delete idea.guestName;
  }
  for (const change of p.legs ?? []) {
    const n = item.legIds.indexOf(change.id);
    if (n < 0) continue;
    if (change.selection !== undefined) idea.legs[n].selection = change.selection;
    if (change.statedLine !== undefined) idea.legs[n].statedLine = change.statedLine;
  }
  return { ...item, idea, guest, status };
}

const ERRORS: Record<string, string> = {
  not_allowed: 'Only admins can review bets.',
  not_found: 'That bet is gone. The engine may have re-loaded its episode.',
  changed_since: 'Someone changed this bet since, so it can’t be undone from here.',
  already_undone: 'That was already undone.',
  cannot_undo: 'That can’t be undone.',
  invalid_status: 'That status isn’t allowed.',
  invalid_bet_type: 'Pick a bet type from the list.',
  invalid_attribution: 'Pick own, guest or lean.',
  invalid_price: 'The price should be American odds, like -110 or +120.',
  invalid_line: 'The line should be a number, like -3.5.',
  invalid_selection: 'Say what the bet is.',
  invalid_guest_name: 'Check the guest’s name.',
  guest_needs_name: 'A guest bet needs the guest’s name.',
  unknown_handicapper: 'That handicapper isn’t on ROAR.',
  unknown_leg: 'That leg isn’t part of this bet any more. Reload.',
  note_too_long: 'Keep the note under 1,000 characters.',
};
export const reviewErrorText = (code: string) => ERRORS[code] ?? `Couldn’t save (${code}).`;

// ---- live -----------------------------------------------------------------------------

interface PgError {
  code?: string;
  message?: string;
}

const failText = (e: PgError) =>
  e.code === '42501' ? ERRORS.not_allowed : e.code === 'PGRST301' || e.code === 'PGRST302' ? 'Sign in again to review.' : `Couldn’t reach the server: ${e.message ?? 'unknown error'}`;

export class ReviewError extends Error {
  code: string | undefined;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ReviewError';
    this.code = code;
  }
}

/** The RPCs on the app's shared client. */
export function liveReviewApi(sb: SupabaseClient): ReviewApi {
  const listeners = new Set<() => void>();
  const call = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new ReviewError(failText(error), error.code);
    return data as T;
  };
  const write = async (fn: string, args: Record<string, unknown>): Promise<ReviewWrite> => {
    try {
      const r = await call<{ ok: boolean; error?: string; log_id?: number | null }>(fn, args);
      if (!r?.ok) return { ok: false, error: reviewErrorText(r?.error ?? 'unknown') };
      listeners.forEach((f) => f());
      return { ok: true, logId: r.log_id ?? null };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  };
  return {
    kind: 'live',
    isAdmin: async () => (await call<boolean>('is_admin')) === true,
    async queue({ limit = 200, offset = 0 } = {}) {
      const r = await call<ReviewQueueRow>('review_queue', { p_limit: limit, p_offset: offset });
      return { total: r.total, items: r.items.map(itemFromRow) };
    },
    count: async () => (await call<ReviewQueueRow>('review_queue', { p_limit: 0, p_offset: 0 })).total,
    setStatus: (id, status, note) => write('review_set', { idea_id: id, status, note: note?.trim() || null }),
    edit: (id, patch, opts = {}) => write('review_edit', { idea_id: id, patch: patchToRpc(patch, opts), note: opts.note?.trim() || null }),
    undo: (logId) => write('review_undo', { log_id: logId }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async latestReport() {
      const { data, error } = await sb.from('review_reports').select('report').order('week_start', { ascending: false }).limit(1).maybeSingle();
      if (error) return null; // no report yet, or the table isn't there: the queue works without it
      return (data?.report as ReviewReport | undefined) ?? null;
    },
  };
}

// ---- demo -----------------------------------------------------------------------------

const DEMO_CONFIDENCE: Record<string, number> = { 'i-dallas-lean': 0.48, 'i-tucker': 0.55, 'i-teaser': 0.62, 'i-sea': 0.7, 'i-oregon-lean': 0.35 };

/** A fixture idea dressed as a queue item (sample confidence; ids prefixed rq-). */
export function demoItem(fixtureId: string): ReviewItem {
  const src = fx.ideaById(fixtureId);
  const moment = fx.momentById(src.momentId);
  const id = `rq-${fixtureId.replace(/^i-/, '')}`;
  const guestH = src.guestId ? fx.handicappers.find((h) => h.id === src.guestId) : undefined;
  const author = fx.handicappers.find((h) => h.id === src.handicapperId)!;
  return {
    idea: { ...src, id, legs: src.legs.map((l) => ({ ...l, game: { ...l.game } })), myVote: undefined, tails: 0, fades: 0, comments: 0 },
    legIds: src.legs.map((_, n) => `${id}-leg${n}`),
    status: 'needs_review',
    moment,
    episode: moment.source.kind === 'youtube' ? fx.episode : null,
    momentUrl: moment.source.kind === 'youtube' ? fx.videoAt(moment.source.t) : moment.source.kind === 'x' ? moment.source.url : null,
    handicapper: { id: author.id, name: author.name },
    guest: guestH ? { id: guestH.id, name: guestH.name } : null,
    confidence: DEMO_CONFIDENCE[fixtureId] ?? 0.5,
    linesAsOf: null,
    result: 'pending',
    sample: true,
  };
}

/** The demo queue: a lean, an ambiguous TD prop, a teaser, a guest bet with a price, an unmatched lean. */
export const DEMO_REVIEW_IDS = ['i-dallas-lean', 'i-tucker', 'i-teaser', 'i-sea', 'i-oregon-lean'] as const;
export const demoReviewItems = () => DEMO_REVIEW_IDS.map(demoItem);

export interface DemoReviewSeed {
  /** Default true: the demo account is an admin, so the prototype can show the queue. */
  admin?: boolean;
  items?: ReviewItem[];
  /** Every write fails with this message. */
  failWith?: string;
  /** The first load never finishes (the Loading story). */
  hang?: boolean;
  /** Fake latency per call, ms (default 120; 0 in tests). */
  delayMs?: number;
  /** The weekly report the demo returns (default none). */
  report?: ReviewReport | null;
}

/** In-memory ReviewApi on fixtures. Same rules as the RPCs for undo. */
export function demoReviewApi(seed: DemoReviewSeed = {}): ReviewApi {
  const admin = seed.admin ?? true;
  let items = seed.items ?? demoReviewItems();
  const log: { id: number; ideaId: string; before: ReviewItem; after: ReviewItem; undone: boolean }[] = [];
  const listeners = new Set<() => void>();
  const wait = () => new Promise<void>((r) => setTimeout(r, seed.delayMs ?? 120));
  const denied = () => {
    throw new ReviewError(ERRORS.not_allowed, '42501');
  };
  const commit = (before: ReviewItem, after: ReviewItem): ReviewWrite => {
    items = items.map((x) => (x.idea.id === after.idea.id ? after : x));
    const id = log.length + 1;
    log.push({ id, ideaId: after.idea.id, before, after, undone: false });
    listeners.forEach((f) => f());
    return { ok: true, logId: id };
  };
  const find = (id: string) => items.find((x) => x.idea.id === id);
  return {
    kind: 'demo',
    async latestReport() {
      await wait();
      return seed.report ?? null;
    },
    async isAdmin() {
      await wait();
      return admin;
    },
    async queue({ limit = 200, offset = 0 } = {}) {
      if (seed.hang) await new Promise(() => {});
      await wait();
      if (!admin) denied();
      const open = items.filter((x) => x.status === 'needs_review');
      return { total: open.length, items: open.slice(offset, offset + limit) };
    },
    async count() {
      await wait();
      if (!admin) denied();
      return items.filter((x) => x.status === 'needs_review').length;
    },
    async setStatus(id, status) {
      await wait();
      if (!admin) return { ok: false, error: ERRORS.not_allowed };
      if (seed.failWith) return { ok: false, error: seed.failWith };
      const before = find(id);
      if (!before) return { ok: false, error: ERRORS.not_found };
      if (before.status === status) return { ok: true, logId: null };
      return commit(before, { ...before, status });
    },
    async edit(id, patch, opts = {}) {
      await wait();
      if (!admin) return { ok: false, error: ERRORS.not_allowed };
      if (seed.failWith) return { ok: false, error: seed.failWith };
      const before = find(id);
      if (!before) return { ok: false, error: ERRORS.not_found };
      const after = applyPatch(before, patch, fx.handicappers, (opts.confirm ?? true) ? 'confirmed' : before.status);
      if (after.idea.attribution === 'guest' && !after.idea.guestName) return { ok: false, error: ERRORS.guest_needs_name };
      return commit(before, after);
    },
    async undo(logId) {
      await wait();
      if (!admin) return { ok: false, error: ERRORS.not_allowed };
      const entry = log.find((l) => l.id === logId);
      if (!entry) return { ok: false, error: ERRORS.not_found };
      if (entry.undone) return { ok: false, error: ERRORS.already_undone };
      if (find(entry.ideaId) !== entry.after) return { ok: false, error: ERRORS.changed_since };
      entry.undone = true;
      items = items.map((x) => (x.idea.id === entry.ideaId ? entry.before : x));
      log.push({ id: log.length + 1, ideaId: entry.ideaId, before: entry.after, after: entry.before, undone: true });
      listeners.forEach((f) => f());
      return { ok: true, logId: log.length };
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// ---- hooks ----------------------------------------------------------------------------

export interface ReviewAccess {
  /** Null while checking (or when there's no session). */
  admin: boolean | null;
  /** needs_review count for an admin; null otherwise. */
  count: number | null;
}

/** Is this viewer an admin, and how many ideas wait? Re-counts after every review write. */
export function useReviewAccess(api: ReviewApi | null): ReviewAccess {
  const [state, setState] = useState<{ for: ReviewApi | null; admin: boolean | null; count: number | null }>({ for: null, admin: null, count: null });
  useEffect(() => {
    if (!api) return;
    let live = true;
    const refresh = async () => {
      try {
        const admin = await api.isAdmin();
        const count = admin ? await api.count() : null;
        if (live) setState({ for: api, admin, count });
      } catch {
        if (live) setState({ for: api, admin: null, count: null });
      }
    };
    void refresh();
    const off = api.subscribe(() => void refresh());
    return () => {
      live = false;
      off();
    };
  }, [api]);
  return state.for === api && api ? { admin: state.admin, count: state.count } : { admin: null, count: null };
}

/**
 * The app's review API: demo fixtures on demo auth; the RPCs for a real Clerk session;
 * null when signed out. Plus `admin` / `count` for the Account row.
 */
export function useReview(auth: AuthAdapter): ReviewAccess & { api: ReviewApi | null } {
  setSupabaseToken(auth.getToken);
  const signedIn = auth.status === 'signedIn' && !!auth.user;
  const userId = signedIn ? auth.user!.id : null;
  const [demo] = useState(() => demoReviewApi());
  const api = useMemo(
    () => (!userId ? null : auth.kind === 'demo' ? demo : supabaseConfigured ? liveReviewApi(supabase()) : null),
    [auth.kind, userId, demo],
  );
  return { api, ...useReviewAccess(api) };
}

export type ReviewAction = 'confirm' | 'fix' | 'reject';

export interface ReviewHistoryEntry {
  logId: number;
  id: string;
  action: ReviewAction;
  /** The item before the action, to put back on undo. */
  before: ReviewItem;
}

export interface ReviewQueue {
  access: 'checking' | 'admin' | 'denied' | 'error';
  error: string | null;
  /** Every idea loaded this session, in review order, with its current status. */
  items: ReviewItem[];
  /** needs_review ideas in the database when the queue loaded. */
  total: number;
  busy: ReviewAction | 'undo' | null;
  /** The last action's error (cleared by the next action). */
  actionError: string | null;
  /** Newest last. */
  history: ReviewHistoryEntry[];
  confirm(id: string): Promise<boolean>;
  reject(id: string, note?: string): Promise<boolean>;
  fix(id: string, patch: ReviewPatch, handicappers: Pick<Handicapper, 'id' | 'name'>[]): Promise<boolean>;
  /** Move an idea to the back of the queue. */
  skip(id: string): void;
  undo(): Promise<boolean>;
  reload(): void;
  clearError(): void;
}

const PAGE = 200;

/** The review session: loads every needs_review idea (admins only), then confirm / fix / reject / undo. */
export function useReviewQueue(api: ReviewApi | null): ReviewQueue {
  const [generation, setGeneration] = useState(0);
  // What the current (api, generation) loaded; anything else reads as 'checking'.
  const [loaded, setLoaded] = useState<{ for: ReviewApi; generation: number; access: ReviewQueue['access']; error: string | null; total: number } | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [busy, setBusy] = useState<ReviewQueue['busy']>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [history, setHistory] = useState<ReviewHistoryEntry[]>([]);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!api) return;
    let live = true;
    const done = (access: ReviewQueue['access'], error: string | null, all: ReviewItem[] = [], total = 0) => {
      if (!live) return;
      setItems(all);
      setHistory([]);
      setLoaded({ for: api, generation, access, error, total });
    };
    (async () => {
      try {
        if (!(await api.isAdmin())) return done('denied', null);
        const first = await api.queue({ limit: PAGE, offset: 0 });
        const all = [...first.items];
        while (all.length < first.total) {
          const next = await api.queue({ limit: PAGE, offset: all.length });
          if (!next.items.length) break;
          all.push(...next.items);
        }
        done('admin', null, all, first.total);
      } catch (e) {
        done((e as ReviewError).code === '42501' ? 'denied' : 'error', (e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [api, generation]);

  const mine = api && loaded && loaded.for === api && loaded.generation === generation ? loaded : null;
  const access: ReviewQueue['access'] = !api ? 'denied' : (mine?.access ?? 'checking');
  const error = mine?.error ?? null;
  const total = mine?.total ?? 0;

  const run = useCallback(
    async (kind: ReviewQueue['busy'], go: () => Promise<boolean>) => {
      if (busyRef.current) return false;
      busyRef.current = true;
      setBusy(kind);
      setActionError(null);
      try {
        return await go();
      } catch (e) {
        setActionError((e as Error).message);
        return false;
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [],
  );

  const settle = useCallback((id: string, action: ReviewAction, before: ReviewItem, after: ReviewItem, r: ReviewWrite) => {
    if (!r.ok) {
      setActionError(r.error);
      return false;
    }
    setItems((xs) => xs.map((x) => (x.idea.id === id ? after : x)));
    if (r.logId !== null) setHistory((h) => [...h, { logId: r.logId!, id, action, before }]);
    return true;
  }, []);

  const byId = useCallback((id: string) => items.find((x) => x.idea.id === id), [items]);

  const confirm = useCallback(
    (id: string) =>
      run('confirm', async () => {
        const before = byId(id);
        if (!api || !before) return false;
        return settle(id, 'confirm', before, { ...before, status: 'confirmed' }, await api.setStatus(id, 'confirmed'));
      }),
    [api, byId, run, settle],
  );

  const reject = useCallback(
    (id: string, note?: string) =>
      run('reject', async () => {
        const before = byId(id);
        if (!api || !before) return false;
        return settle(id, 'reject', before, { ...before, status: 'rejected' }, await api.setStatus(id, 'rejected', note));
      }),
    [api, byId, run, settle],
  );

  const fix = useCallback(
    (id: string, patch: ReviewPatch, handicappers: Pick<Handicapper, 'id' | 'name'>[]) =>
      run('fix', async () => {
        const before = byId(id);
        if (!api || !before) return false;
        const after = applyPatch(before, patch, handicappers, 'confirmed');
        return settle(id, 'fix', before, after, await api.edit(id, patch, { confirm: true }));
      }),
    [api, byId, run, settle],
  );

  const skip = useCallback((id: string) => {
    setItems((xs) => {
      const it = xs.find((x) => x.idea.id === id);
      return it ? [...xs.filter((x) => x !== it), it] : xs;
    });
  }, []);

  const undo = useCallback(
    () =>
      run('undo', async () => {
        const last = history[history.length - 1];
        if (!api || !last) return false;
        const r = await api.undo(last.logId);
        if (!r.ok) {
          setActionError(r.error);
          return false;
        }
        setHistory((h) => h.slice(0, -1));
        // Back on top, exactly as it was.
        setItems((xs) => [last.before, ...xs.filter((x) => x.idea.id !== last.id)]);
        return true;
      }),
    [api, history, run],
  );

  return {
    access,
    error,
    items: mine ? items : [],
    total,
    busy,
    actionError,
    history,
    confirm,
    reject,
    fix,
    skip,
    undo,
    reload: useCallback(() => setGeneration((g) => g + 1), []),
    clearError: useCallback(() => setActionError(null), []),
  };
}

// ---- filters ----------------------------------------------------------------------------

export interface ReviewFilters {
  handicapper?: string;
  episode?: string;
  betType?: BetType;
  match?: BetIdea['match']['status'];
}

export const matchesFilters = (it: ReviewItem, f: ReviewFilters) =>
  (!f.handicapper || it.handicapper.id === f.handicapper) &&
  (!f.episode || it.episode?.id === f.episode) &&
  (!f.betType || it.idea.betType === f.betType) &&
  (!f.match || it.idea.match.status === f.match);

/** The choices each filter offers, with counts of ideas still waiting. */
export function filterOptions(items: ReviewItem[]) {
  const open = items.filter((x) => x.status === 'needs_review');
  const tally = <K extends string>(key: (x: ReviewItem) => K | undefined, label: (x: ReviewItem) => string) => {
    const m = new Map<K, { value: K; label: string; n: number }>();
    for (const x of open) {
      const k = key(x);
      if (!k) continue;
      const cur = m.get(k);
      if (cur) cur.n++;
      else m.set(k, { value: k, label: label(x), n: 1 });
    }
    return [...m.values()];
  };
  return {
    handicapper: tally((x) => x.handicapper.id, (x) => x.handicapper.name).sort((a, b) => b.n - a.n),
    // Newest show first.
    episode: tally((x) => x.episode?.id, (x) => x.episode?.title ?? '').sort((a, b) => {
      const at = (id: string) => new Date(open.find((x) => x.episode?.id === id)!.episode!.startedAt).getTime();
      return at(b.value) - at(a.value);
    }),
    betType: tally((x) => x.idea.betType, (x) => x.idea.betType).sort((a, b) => b.n - a.n),
    match: tally((x) => x.idea.match.status, (x) => x.idea.match.status),
  };
}
