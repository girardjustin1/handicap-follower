/**
 * Share cards: what a shared bet link says, in the share sheet and in its link preview.
 *
 * One bet, two sources: the app builds it from a BetIdea it already has (`fromIdea`, for the
 * share sheet's title), and the Vercel functions build it from `public.share_card` (`fromRpc`,
 * for the preview page at /s/idea/<id> and its image at /api/og/idea/<id>). Both then go
 * through `cardView`, so the title the sheet sends and the image a friend sees agree.
 *
 * Pure: no React, no fetch. Words come from the bet's own fields (ideaTitle, bestLine);
 * nothing is invented — a missing price simply isn't shown. The tail / fade split is never
 * part of a card: the app hides it until you vote.
 */
import type { BetIdea, BetType, BookId, Leg, Line, Person, Sport } from '../domain/types';
import { BET_TYPE_LABEL, BOOKS, fmtLine, fmtPrice } from '../domain/format.js';
import { bestLine, ideaTitle } from '../domain/derive.js';
import { isSameGame, legChip } from '../domain/parlay.js';

export type ShareResult = 'pending' | 'won' | 'lost' | 'push';

export interface SharePerson {
  slug: string;
  name: string;
  handle: string;
  /** Initials background when there's no photo. */
  hue: string;
  verified?: boolean;
}

export interface ShareLeg {
  sport: Sport;
  away: string;
  home: string;
  awayAbbr: string;
  homeAbbr: string;
  startsAt: string;
  selection: string;
  statedLine: number | null;
  result: ShareResult;
}

/** The public fields of one confirmed bet — exactly what `public.share_card` returns, camelCased. */
export interface ShareCardData {
  id: string;
  /** Who the card is about: the guest's profile for a guest pick that has one, else the show's handicapper. */
  who: SharePerson;
  /** The show's handicapper, when `who` is a guest. */
  host?: SharePerson;
  attribution: 'own' | 'guest' | 'lean';
  guestName: string | null;
  betType: BetType;
  teaserPoints: number | null;
  statedPrice: number | null;
  result: ShareResult;
  legs: ShareLeg[];
  /** Latest price per book (single-leg bets only). */
  lines: { book: BookId; line: number | null; price: number }[];
}

// ---- links ------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string | null | undefined): s is string => !!s && UUID.test(s);

/** The link people share: crawlers read its tags, people are sent on to #/idea/<id>. */
export const shareIdeaPath = (id: string) => `/s/idea/${encodeURIComponent(id)}`;
/** The 1200×630 preview image. */
export const ogIdeaPath = (id: string) => `/api/og/idea/${encodeURIComponent(id)}`;
/** Where a person lands. */
export const appIdeaPath = (id: string) => `/#/idea/${encodeURIComponent(id)}`;

/** Absolute share link on `origin` (no trailing slash needed). */
export const shareIdeaUrl = (origin: string, id: string) => `${origin.replace(/\/+$/, '')}${shareIdeaPath(id)}`;

export const TAGLINE = 'Tail or fade? Make your call.';

/** The preview image's size (the og:image width/height tags say the same). */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

// ---- building a card -------------------------------------------------------------

const LIVE_BOOKS: readonly BookId[] = ['draftkings', 'fanduel', 'betmgm', 'caesars'];
const isBook = (b: unknown): b is BookId => typeof b === 'string' && (LIVE_BOOKS as readonly string[]).includes(b);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const result = (v: unknown): ShareResult => (v === 'won' || v === 'lost' || v === 'push' ? v : v === 'void' ? 'push' : 'pending');
const BET_TYPES = Object.keys(BET_TYPE_LABEL) as BetType[];
const SPORTS: readonly Sport[] = ['NFL', 'NCAAF', 'MLB', 'NBA', 'WNBA', 'NHL'];
/** Shown for a team the show didn't name (stored as null), as in live/bets.ts. */
const TBD = 'TBD';

function person(v: unknown): SharePerson | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const slug = str(o.slug), name = str(o.name);
  if (!slug || !name) return null;
  return { slug, name, handle: str(o.handle) ?? slug, hue: str(o.hue) ?? '#2F4BFF', verified: o.verified === true };
}

/**
 * `public.share_card`'s JSON → a card, or null when there's nothing to show (unknown,
 * unconfirmed or rejected idea — the RPC returns null — or a malformed row). Only the
 * fields named here are read, so anything else in the row can never reach a page.
 */
export function fromRpc(row: unknown): ShareCardData | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const id = str(r.id);
  const host = person(r.handicapper);
  const betType = BET_TYPES.find((t) => t === r.bet_type);
  const attribution = r.attribution === 'guest' || r.attribution === 'lean' ? r.attribution : r.attribution === 'own' ? 'own' : null;
  if (!id || !isUuid(id) || !host || !betType || !attribution) return null;
  const legs: ShareLeg[] = (Array.isArray(r.legs) ? r.legs : []).flatMap((l): ShareLeg[] => {
    if (!l || typeof l !== 'object') return [];
    const o = l as Record<string, unknown>;
    const selection = str(o.selection), startsAt = str(o.starts_at);
    const sport = SPORTS.find((s) => s === o.sport);
    if (!selection || !startsAt || !sport) return [];
    return [{
      sport,
      away: str(o.away) ?? TBD,
      home: str(o.home) ?? TBD,
      awayAbbr: str(o.away_abbr) ?? TBD,
      homeAbbr: str(o.home_abbr) ?? TBD,
      startsAt,
      selection,
      statedLine: numOrNull(o.stated_line),
      result: result(o.result),
    }];
  });
  if (!legs.length) return null;
  const lines = (Array.isArray(r.lines) ? r.lines : []).flatMap((l) => {
    if (!l || typeof l !== 'object') return [];
    const o = l as Record<string, unknown>;
    const price = numOrNull(o.price);
    return isBook(o.book) && price !== null ? [{ book: o.book, line: numOrNull(o.line), price }] : [];
  });
  const guest = attribution === 'guest' ? person(r.guest) : null;
  return {
    id,
    who: guest ?? host,
    host: guest ? host : undefined,
    attribution,
    guestName: str(r.guest_name),
    betType,
    teaserPoints: numOrNull(r.teaser_points),
    statedPrice: numOrNull(r.stated_price),
    result: result(r.result),
    legs,
    lines,
  };
}

/** A card from a bet the app already has. `author` is the show's handicapper; `guest`, the guest's profile if known. */
export function fromIdea(idea: BetIdea, author: Pick<Person, 'id' | 'name' | 'handle' | 'hue' | 'verified'>, guest?: Pick<Person, 'id' | 'name' | 'handle' | 'hue' | 'verified'>): ShareCardData {
  const p = (x: Pick<Person, 'id' | 'name' | 'handle' | 'hue' | 'verified'>): SharePerson => ({ slug: x.id, name: x.name, handle: x.handle, hue: x.hue, verified: x.verified });
  const g = idea.attribution === 'guest' && guest ? p(guest) : null;
  return {
    id: idea.id,
    who: g ?? p(author),
    host: g ? p(author) : undefined,
    attribution: idea.attribution,
    guestName: idea.guestName ?? null,
    betType: idea.betType,
    teaserPoints: idea.teaserPoints ?? null,
    statedPrice: idea.statedPrice,
    result: idea.result,
    legs: idea.legs.map((l) => ({ ...l.game, selection: l.selection, statedLine: l.statedLine, result: l.result ?? 'pending' })),
    lines: idea.legs.length === 1 ? idea.lines.map((l) => ({ book: l.book, line: l.line, price: l.price })) : [],
  };
}

/** Back to the app's shape, so ideaTitle / bestLine do the wording (shared, not copied). */
function asIdea(d: ShareCardData): BetIdea {
  const legs: Leg[] = d.legs.map((l) => ({
    game: { sport: l.sport, away: l.away, home: l.home, awayAbbr: l.awayAbbr, homeAbbr: l.homeAbbr, startsAt: l.startsAt },
    selection: l.selection,
    statedLine: l.statedLine,
    result: l.result,
  }));
  const lines: Line[] = d.lines.map((l) => ({ ...l, link: { depth: 'none' } }));
  return {
    id: d.id, handicapperId: d.who.slug, momentId: '', attribution: d.attribution, guestName: d.guestName ?? undefined,
    betType: d.betType, legs, teaserPoints: d.teaserPoints ?? undefined, statedPrice: d.statedPrice, reasons: [],
    match: { status: 'matched' }, lines, tails: 0, fades: 0, comments: 0, result: d.result,
  };
}

// ---- the words ----------------------------------------------------------------------

const ET = 'America/New_York';

/** "Sun, Oct 11 · 1:00 PM ET". Falls back to UTC if the runtime has no time zones. */
export function fmtKickoffET(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  try {
    const day = t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: ET });
    const time = t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ET });
    return `${day} · ${time} ET`;
  } catch {
    return `${t.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  }
}

/** Cut at a word boundary with an ellipsis. */
export function clip(s: string, max: number): string {
  const t = s.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:·-]+$/, '')}…`;
}

export interface CardView {
  who: SharePerson & { initials: string };
  /** "NFL · Player prop", plus "Guest pick · Ken" / "Lean, not a bet". */
  kicker: string;
  /** Whose show it was said on, for a guest with a profile: "On Nick Kostos’s show". */
  context: string | null;
  /** The bet in one line: the selection, or "3-leg parlay · +224". */
  headline: string;
  /** Parlays and teasers: up to 4 legs, each short. */
  legs: { text: string; result: ShareResult }[];
  /** "+2 more" when there are more than 4 legs. */
  more: string | null;
  /** "LV @ NE · Sun, Oct 11 · 1:00 PM ET". */
  gameLine: string;
  /** The price to lead with: as called, else the best at a book now. */
  price: { text: string; label: string } | null;
  /** The other price, when both are known: "Best now −110 · DraftKings". */
  altPrice: string | null;
  /** Graded: WON / LOST / PUSH. */
  status: 'WON' | 'LOST' | 'PUSH' | null;
  multi: boolean;
}

const MAX_LEGS = 4;

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

/** Spreads and totals: "+3.5 −110"; anything else the price alone. */
function linePrice(l: { line: number | null; price: number }, betType: BetType) {
  const line = betType === 'spread' || betType === 'total' ? fmtLine(l.line, betType) : '';
  return line ? `${line} ${fmtPrice(l.price)}` : fmtPrice(l.price);
}

export function cardView(d: ShareCardData): CardView {
  const idea = asIdea(d);
  const multi = d.legs.length > 1;
  const first = d.legs[0];
  const sport = first.sport;
  const kind = multi ? (d.teaserPoints ? `${d.teaserPoints}-pt teaser` : 'Parlay') : BET_TYPE_LABEL[d.betType];
  // A guest with a profile is `who` (and the host is named in `context`); one without stays a name in the kicker.
  const tag = d.attribution === 'guest' ? (d.host || !d.guestName ? 'Guest pick' : `Guest pick · ${d.guestName}`) : d.attribution === 'lean' ? 'Lean, not a bet' : null;
  const kicker = [sport, kind, tag].filter(Boolean).join(' · ');
  const context = d.host ? `On ${d.host.name}’s show` : null;

  const best = !multi ? bestLine(idea) : null;
  const bestText = best ? `${linePrice(best, d.betType)} · ${BOOKS[best.book].name}` : null;
  const stated = d.statedPrice !== null ? fmtPrice(d.statedPrice) : null;
  const price = stated ? { text: stated, label: 'As called' } : best ? { text: linePrice(best, d.betType), label: `Best now · ${BOOKS[best.book].name}` } : null;
  const altPrice = stated && bestText ? `Best now ${bestText}` : null;

  const n = d.legs.length;
  // Named like the app's parlay card: "3-leg parlay", "4-leg SGP" (same game), "2-leg 6-pt teaser".
  const multiName = d.teaserPoints ? `${d.teaserPoints}-pt teaser` : isSameGame(idea.legs) ? 'SGP' : 'parlay';
  const headline = multi ? `${n}-leg ${multiName}${stated ? ` · ${stated}` : ''}` : clip(ideaTitle(idea), 90);
  // Short leg lines: as said when it fits, else the app's chip wording ("Tuten o49.5 rush yds").
  const legs = multi ? d.legs.slice(0, MAX_LEGS).map((l) => ({ text: clip(l.selection.length <= 44 ? l.selection : legChip(l.selection), 48), result: l.result })) : [];
  const more = multi && n > MAX_LEGS ? `+${n - MAX_LEGS} more` : null;

  const games = new Set(d.legs.map((l) => `${l.awayAbbr}@${l.homeAbbr}`));
  const kickoff = [...d.legs].sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const gameLine = games.size === 1
    ? `${first.awayAbbr} @ ${first.homeAbbr} · ${fmtKickoffET(first.startsAt)}`
    : `${games.size} games · first ${fmtKickoffET(kickoff.startsAt)}`;

  const status = d.result === 'won' ? 'WON' : d.result === 'lost' ? 'LOST' : d.result === 'push' ? 'PUSH' : null;
  return { who: { ...d.who, initials: initialsOf(d.who.name) }, kicker, context, headline, legs, more, gameLine, price, altPrice, status, multi };
}

/** The name in the title: a guest pick with no profile is still the guest's call. */
const callerName = (d: ShareCardData) => (d.attribution === 'guest' && !d.host && d.guestName ? d.guestName : d.who.name);

/** "Cody Brown: Brock Bowers Most Receiving Yards (game leader) +115 · ROAR", "Cody Brown: 3-leg SGP +224 · ROAR". */
export function shareTitle(d: ShareCardData): string {
  const v = cardView(d);
  const bet = v.multi ? v.headline.replace(' · ', ' ') : `${v.headline}${v.price ? ` ${v.price.text}` : ''}`;
  return `${callerName(d)}: ${bet} · ROAR`;
}

/** Who and where: "Cody Brown (@CodyBrownBets)", "Brad Evans on Nick Kostos’s show (@TheKostos)". */
function byline(d: ShareCardData): string {
  if (d.host) return `${d.who.name} (@${d.who.handle}) on ${d.host.name}’s show`;
  if (d.attribution === 'guest' && d.guestName) return `${d.guestName} on ${d.who.name}’s show (@${d.who.handle})`;
  return `${d.who.name} (@${d.who.handle})`;
}

/** The preview's description line. */
export function shareDescription(d: ShareCardData): string {
  return `${byline(d)} · ${cardView(d).gameLine}. ${TAGLINE}`;
}

/** Alt text for the preview image. */
export function imageAlt(d: ShareCardData): string {
  const v = cardView(d);
  const legs = v.multi ? `: ${d.legs.map((l) => l.selection).join(', ')}` : '';
  return clip(`${callerName(d)}’s pick on ROAR, ${v.headline}${legs}${v.price && !v.multi ? ` at ${v.price.text}` : ''}. ${v.gameLine}.${v.status ? ` ${v.status}.` : ''}`, 400);
}

/** What the share sheet sends for a bet. */
export function shareTarget(d: ShareCardData, origin: string) {
  return { url: shareIdeaUrl(origin, d.id), title: shareTitle(d), text: `${shareTitle(d).replace(/ · ROAR$/, '')}. ${TAGLINE}` };
}

/** Ideas the share link can show: confirmed ones (fixtures carry no review status, so they count). */
export const shareable = (i: BetIdea) => (i as BetIdea & { reviewStatus?: string }).reviewStatus !== 'needs_review';
