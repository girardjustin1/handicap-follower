/**
 * Profile share cards: what a shared handicapper link says, in the share sheet and in its
 * link preview (/s/capper/<slug>, image /api/og/capper/<slug>).
 *
 * Two sources, one card: the app builds it from the profile it shows (`capperFromProfile`),
 * the Vercel functions from `public.share_capper` (`fromCapperRpc`). Both count the same
 * picks — own picks plus credited guest picks, leans left out — so the sheet and the image
 * agree. Pure: no React, no fetch, no invented numbers.
 */
import type { BetIdea, Handicapper } from '../domain/types';
import { insights } from '../domain/derive.js';
import { clip } from './card.js';

export interface CapperCardData {
  slug: string;
  name: string;
  handle: string;
  hue: string;
  verified: boolean;
  tagline: string;
  won: number;
  lost: number;
  push: number;
  /** Every pick on the record, graded or not. */
  calls: number;
}

const SLUG = /^[a-z0-9-]{1,64}$/;
export const isSlug = (s: string | null | undefined): s is string => !!s && SLUG.test(s);

export const shareCapperPath = (slug: string) => `/s/capper/${encodeURIComponent(slug)}`;
export const ogCapperPath = (slug: string) => `/api/og/capper/${encodeURIComponent(slug)}`;
export const appCapperPath = (slug: string) => `/#/capper/${encodeURIComponent(slug)}`;
export const shareCapperUrl = (origin: string, slug: string) => `${origin.replace(/\/+$/, '')}${shareCapperPath(slug)}`;

export const CAPPER_CTA = 'Follow every call on ROAR';

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const count = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isInteger(n) && n >= 0 ? n : 0;
};

/** `public.share_capper`'s JSON → a card, or null (unknown slug or a malformed row). Only these fields are read. */
export function fromCapperRpc(row: unknown): CapperCardData | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const slug = str(r.slug), name = str(r.name);
  if (!slug || !isSlug(slug) || !name) return null;
  return {
    slug, name,
    handle: str(r.handle) ?? slug,
    hue: str(r.hue) ?? '#2F4BFF',
    verified: r.verified === true,
    tagline: str(r.tagline) ?? '',
    won: count(r.won), lost: count(r.lost), push: count(r.push), calls: count(r.calls),
  };
}

/** The same card from the profile the app is showing. */
export function capperFromProfile(h: Pick<Handicapper, 'id' | 'name' | 'handle' | 'hue' | 'verified' | 'tagline'>, ideas: BetIdea[]): CapperCardData {
  const s = insights(ideas, h.id);
  return { slug: h.id, name: h.name, handle: h.handle, hue: h.hue, verified: !!h.verified, tagline: h.tagline, won: s.won, lost: s.lost, push: s.push, calls: s.total };
}

export interface CapperCardView {
  name: string;
  handle: string;
  initials: string;
  hue: string;
  verified: boolean;
  tagline: string;
  /** "46-45-1", or "—" before anything is graded. */
  record: string;
  /** "51%", or "—" with nothing won or lost. */
  winPct: string;
  calls: string;
  /** For the image's ?r= cache key: changes whenever the record does. */
  key: string;
}

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const recordOf = (d: CapperCardData) => (d.won + d.lost + d.push ? `${d.won}-${d.lost}${d.push ? `-${d.push}` : ''}` : null);
const pctOf = (d: CapperCardData) => (d.won + d.lost ? `${Math.round((d.won / (d.won + d.lost)) * 100)}%` : null);

export function capperCardView(d: CapperCardData): CapperCardView {
  return {
    name: clip(d.name, 28),
    handle: clip(d.handle, 30),
    initials: initialsOf(d.name),
    hue: d.hue,
    verified: d.verified,
    tagline: clip(d.tagline, 52),
    record: recordOf(d) ?? '—',
    winPct: pctOf(d) ?? '—',
    calls: String(d.calls),
    key: `${d.won}-${d.lost}-${d.push}-${d.calls}`,
  };
}

/** "Colin Cowherd on ROAR". */
export const capperShareTitle = (d: CapperCardData) => `${d.name} on ROAR`;

/** "@ColinCowherd · 46-45-1 (51% wins) · 92 calls. Follow every call on ROAR." */
export function capperShareDescription(d: CapperCardData): string {
  const rec = recordOf(d);
  const pct = pctOf(d);
  const record = rec ? `${rec}${pct ? ` (${pct} wins)` : ''}` : 'No graded picks yet';
  return `@${d.handle} · ${record} · ${d.calls} ${d.calls === 1 ? 'call' : 'calls'}. ${CAPPER_CTA}.`;
}

export function capperImageAlt(d: CapperCardData): string {
  const rec = recordOf(d);
  return clip(`${d.name} (@${d.handle}) on ROAR. ${d.tagline ? `${d.tagline}. ` : ''}Record ${rec ?? 'not graded yet'}${pctOf(d) ? `, ${pctOf(d)} wins` : ''}, ${d.calls} ${d.calls === 1 ? 'call' : 'calls'}.`, 400);
}

/** What the share sheet sends for a profile. */
export function capperShareTarget(d: CapperCardData, origin: string) {
  return { url: shareCapperUrl(origin, d.slug), title: capperShareTitle(d), text: `${d.name} (@${d.handle}) on ROAR: every call, the current line and the record.` };
}
