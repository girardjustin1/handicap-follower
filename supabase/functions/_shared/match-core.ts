/**
 * Matching extracted bets to TheRundown games and markets, and pricing them at the books —
 * the one implementation, shared by the Mac engine (engine/src/match.ts re-exports it and
 * adds the disk-cached TheRundown client) and the `x-checks` Edge Function.
 *
 * Pure TypeScript with no Node or Deno APIs: both import this file as is. The TheRundown
 * client is passed in (`RundownGet`), so each side keeps its own cache, ledger and caps.
 *
 * Finished games use closing prices; upcoming games use current main-line prices.
 */
import { parseProp, playerKey, propTarget, samePlayer } from './props.ts';
import { DISPLAY_ABBR, displayAbbr } from './display-abbr.ts';

// TheRundown ids (from /api/v2/sports, /affiliates, /markets).
// TheRundown sport ids. NBA includes preseason (23) and playoffs (24); WNBA is 8.
const SPORTS: Record<string, number[]> = { NFL: [2], NCAAF: [1], MLB: [31, 3], NBA: [4, 23, 24], WNBA: [8], NHL: [6] };
export const BOOKS = { draftkings: 19, fanduel: 23, betmgm: 22, caesars: 35 } as const;
export const MARKET: Record<string, number> = { moneyline: 1, spread: 2, teaser: 2, total: 3, anytime_td: 55 };
export const PROP_MARKETS: [RegExp, number][] = [
  [/receiving yards|rec yds/i, 57],
  [/rushing yards|rush yds/i, 53],
  [/passing yards|pass yds/i, 51],
  [/passing touchdowns|passing tds/i, 52],
];

export interface Team { team_id?: number; name: string; mascot: string; abbreviation: string; is_away: boolean; is_home: boolean }
export interface Price { price: number; is_main_line?: boolean; updated_at?: string; source_id?: string }
export interface Participant { id: number; type?: string; name: string; lines: { value: string; prices: Record<string, Price> }[] }
export interface Market { market_id: number; name: string; participants: Participant[] }
export interface RundownEvent {
  event_id: string;
  sport_id: number;
  event_date: string;
  teams: Team[];
  score?: {
    event_status?: string;
    score_away?: number;
    score_home?: number;
    score_away_by_period?: number[];
    score_home_by_period?: number[];
  };
  markets?: Market[];
  affiliate_source_ids?: Record<string, string>;
  affiliate_deep_links?: Record<string, string>;
  affiliate_deep_link_types?: Record<string, string>;
}

// TheRundown abbreviations → the app's (`DISPLAY_ABBR`, see the shared file): the
// live-games Edge Function uses the same map.
export { DISPLAY_ABBR, displayAbbr };

/** Team names the extractor writes when it heard only one side ("Unknown", "TBD"). Not a team. */
export const isPlaceholderTeam = (name: string | null | undefined) =>
  !name || /^\s*(unknown|tbd|tba|n\/?a|none|opponent|\?+)\s*$/i.test(name);

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const has = (text: string, word: string) => !!word && ` ${norm(text)} `.includes(` ${norm(word)} `);
/** TheRundown sport ids for college sports, where many schools share a mascot. */
const COLLEGE_SPORT_IDS = new Set([1]);
export const isCollege = (ev: Pick<RundownEvent, 'sport_id'>) => COLLEGE_SPORT_IDS.has(ev.sport_id);

/**
 * Does a free-text team name refer to this TheRundown team? In the pros a mascot is enough
 * ("Cowboys", "LA Rams"). In college it isn't: Tigers, Bulldogs and Devils are dozens of schools,
 * so "Arizona State Sun Devils" must not match FDU-Florham's Devils. There the words beside the
 * mascot must be the school's name ("Miami Hurricanes" fits "Miami (FL)").
 */
export function teamIs(text: string, t: Team, college = false) {
  const x = norm(text);
  const mascot = norm(t.mascot);
  const name = norm(t.name);
  if (x === norm(`${t.name} ${t.mascot}`) || x === name || x === norm(t.abbreviation)) return true;
  if (!mascot || !` ${x} `.includes(` ${mascot} `)) return false;
  if (!college) return true;
  const school = ` ${x} `.replace(` ${mascot} `, ' ').trim().split(' ').filter(Boolean);
  const nameWords = new Set(name.split(' '));
  return school.length > 0 && school.every((w) => nameWords.has(w));
}

/**
 * Which of the game's teams a selection ("Cowboys -8.5", "Missouri", "LAR ML") is
 * on. Mascot first, then full name, then the school/city name or abbreviation —
 * but only when exactly one team fits, so "Los Angeles -3" in a Rams–Chargers
 * game stays unresolved instead of silently picking the first team.
 */
export function selectedTeam(selection: string, teams: Team[]): Team | null {
  const tests: ((t: Team) => boolean)[] = [
    (t) => has(selection, t.mascot),
    (t) => has(selection, `${t.name} ${t.mascot}`),
    (t) => has(selection, t.name),
    (t) => has(selection, t.abbreviation),
  ];
  for (const test of tests) {
    const hits = teams.filter(test);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return null;
  }
  return null;
}

const etDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const nextDay = (d: string) => new Date(new Date(`${d}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);

/** How far ahead a pick's game is looked for when it names one team: posts often go up days early. */
export const LOOK_AHEAD_DAYS = 7;

/**
 * The team a side or moneyline pick is on, from its selection when the extractor gave no teams:
 * "Atlanta Falcons +3" → "Atlanta Falcons", "Penn State ML" → "Penn State". Null for totals,
 * props and anything that doesn't read as "<team> <line | ML>".
 */
export function teamFromSelection(selection: string): string | null {
  const s = selection.replace(/^\(\s*\d+(\.\d+)?\s*u\s*\)\s*/i, '').replace(/\s*\((alt line|teased|alt|live)\)\s*$/i, '').trim();
  if (/^(over|under|o|u)\b/i.test(s)) return null;
  const m = s.match(/^(.+?)\s+(?:[+-]\d+(?:\.\d+)?|ml|moneyline|pk|pick'?em|to win)\s*(?:\([+-]?\d+\))?$/i);
  if (!m) return null;
  const team = m[1].trim();
  // A player prop ("Rachaad White Over 2.5 Receptions") never gets here; a stat word means it isn't a team.
  if (/\b(over|under|points|pts|yards|yds|receptions|assists|rebounds|touchdowns?|td|hits?|outs|runs)\b/i.test(team)) return null;
  return team;
}

/**
 * The teams a pick names in its selection when the extractor gave none: a total that names the
 * game ("Cowboys vs Packers Over 52.5", "Titans/Colts Under 43.5") → both, else the one team of a
 * side or moneyline (teamFromSelection), else none.
 */
export function teamsFromSelection(selection: string): string[] {
  const g = selection.match(/^(.+?)\s+(?:vs\.?|v|@|at|\/)\s+(.+?)\s+(?:over|under|o|u)\s*\d/i)
    ?? selection.match(/^([^/]+?)\s*\/\s*(.+?)\s+(?:over|under|o|u)\s*\d/i);
  if (g) return [g[1].trim(), g[2].trim()];
  const one = teamFromSelection(selection);
  return one ? [one] : [];
}

/** The first game on or after `gameDate` (US Eastern days, LOOK_AHEAD_DAYS at most) that every named team plays in. */
export function firstGameWith(teams: string[], days: { date: string; events: RundownEvent[] }[]): { ev: RundownEvent; flipped: boolean } | null {
  for (const { events } of days) {
    for (const ev of events) {
      const [a, h] = [ev.teams.find((t) => t.is_away), ev.teams.find((t) => t.is_home)];
      if (!a || !h) continue;
      const c = isCollege(ev);
      if (teams.every((x) => teamIs(x, a, c) || teamIs(x, h, c))) {
        // Two teams named the wrong way round (away given as home) is a flip, as in findEvent.
        const flipped = teams.length === 2 && teamIs(teams[0], h, c) && teamIs(teams[1], a, c);
        return { ev, flipped };
      }
    }
  }
  return null;
}

/**
 * Which of a day's games a player is in, from TheRundown's prop-market participants
 * (pure, for the tests). Exactly one game → that game; none or several → null with why.
 */
export function resolveByPlayer(player: string, games: { ev: RundownEvent; names: string[] }[]): { ev: RundownEvent } | { ev: null; why: string } {
  const hits = games.filter((g) => g.names.some((n) => samePlayer(n, player)));
  if (hits.length === 1) return { ev: hits[0].ev };
  const label = (e: RundownEvent) => e.teams.map((t) => t.abbreviation).join('@');
  return { ev: null, why: hits.length ? `${player} is in ${hits.length} games that day (${hits.map((h) => label(h.ev)).join(', ')})` : `${player} is in no ${games.length ? '' : 'listed '}game's prop markets that day` };
}

export interface Leg { sport: string; away: string; home: string; game_date: string; selection: string; stated_line: number | null }
export interface Bet { who: string; attribution: string; bet_type: string; legs: Leg[]; [k: string]: unknown }

/** A parlay's legs each have their own market; read it off the selection. */
export function legKind(bet: { bet_type: string }, leg: { selection: string; sport?: string | null }) {
  if (bet.bet_type !== 'parlay') return bet.bet_type;
  const sel = leg.selection;
  if (PROP_MARKETS.some(([re]) => re.test(sel))) return 'player_prop';
  if (/\banytime\b/i.test(sel)) return 'anytime_td';
  // "DeVonta Smith 5+ Receptions", "Derrick Henry To Score 2+ Touchdowns", "Angel Reese 12+ Rebounds" (props.ts).
  if (parseProp(sel, leg.sport)) return 'player_prop';
  if (/\b(over|under)\b/i.test(sel)) return 'total';
  if (/\b(ml|moneyline)\b/i.test(sel)) return 'moneyline';
  if (/[+-]\s?\d|\bpk\b|pick'?em/i.test(sel)) return 'spread';
  return 'parlay'; // unknown: no market, so the leg stays ambiguous
}

/**
 * The TheRundown market a leg is priced in. Player props (and anytime TDs) by what the
 * selection says (props.ts: receptions 58, "To Score 2+ Touchdowns" 286, …); null when no
 * market prices it (an either/or, a longest completion). Everything else by its kind.
 */
export function marketOf(kind: string, leg: { selection: string; sport?: string | null }): number | null {
  if (kind === 'player_prop' || kind === 'anytime_td') {
    const spec = parseProp(leg.selection, leg.sport);
    if (spec) return spec.market;
  }
  return MARKET[kind] ?? PROP_MARKETS.find(([re]) => re.test(leg.selection))?.[1] ?? null;
}

/** Over / Under named in a selection, if any. */
export const sideOf = (selection: string) => {
  const sel = norm(selection);
  return /\bunder\b/.test(sel) ? ('under' as const) : /\bover\b/.test(sel) ? ('over' as const) : null;
};

/** Which participant in a market is this bet? `kind` is the leg's own market kind. */
export function pickLine(market: Market, kind: string, leg: { selection: string; sport?: string | null }, ev: { teams: Team[] }) {
  const sel = norm(leg.selection);
  let want: Participant | undefined;
  const spec = kind === 'player_prop' || kind === 'anytime_td' ? parseProp(leg.selection, leg.sport) : null;
  if (spec) {
    // The named player (an either/or names two and has no market). Older feeds name a
    // side's participant "LeBron James Over", so a name that starts with the player counts.
    if (spec.players.length !== 1) return null;
    const key = playerKey(spec.player);
    const named = market.participants.filter((p) => samePlayer(p.name, spec.player) || playerKey(p.name).startsWith(`${key} `));
    const side = propTarget(spec, null).side;
    want = (side && named.find((p) => norm(p.name).endsWith(` ${side}`))) || named[0];
  } else if (kind === 'total') {
    want = market.participants.find((p) => norm(p.name).startsWith(sideOf(leg.selection) ?? 'over'));
  } else if (kind === 'player_prop' || kind === 'anytime_td') {
    const player = sel.replace(/\b(over|under|anytime|td|touchdown|receiving|rushing|passing|yards|yds|rec)\b.*$/, '').trim();
    const side = sideOf(leg.selection);
    const named = market.participants.filter((p) => norm(p.name).includes(player));
    want = (side && named.find((p) => norm(p.name).includes(side))) || named[0];
  } else {
    // Spread / moneyline: the selected team's own participant, never the opponent's.
    const team = selectedTeam(leg.selection, ev.teams);
    want = team
      ? market.participants.find((p) => (team.team_id !== undefined && p.id === team.team_id) || teamIs(p.name, team))
      : undefined;
  }
  return want ?? null;
}


/** A line's value: "-3.5", "46.5", or for props "Over 27.5" / "Under 27.5". */
export function parseValue(v: string | undefined | null) {
  const m = (v ?? "").trim().match(/^(over|under)?\s*([-+]?\d+(?:\.\d+)?)?$/i);
  return { side: (m?.[1]?.toLowerCase() as 'over' | 'under' | undefined) ?? null, n: m?.[2] !== undefined ? Number(m[2]) : null };
}
export const num = (v: string | undefined | null) => parseValue(v).n;

type Line = Participant['lines'][number];
/** How far a price is from even money (+100 / -100), in implied probability. */
const fromEven = (price: number) => Math.abs((price < 0 ? -price / (-price + 100) : 100 / (price + 100)) - 0.5);

/**
 * For one book: the line that was said on air if the book offers it, else the
 * book's main line for this same participant (and the same Over/Under side for
 * props). Teasers always use the main line (the teaser moves it).
 *
 * The participant is already the selected team (spreads, moneylines) or side
 * (totals), so its lines are that team's lines — "+3" on the Eagles participant
 * is the Eagles getting 3. A stated line only matches with its sign: the Eagles
 * -3 is never priced at the Eagles +3 (that was the bug: a match on the absolute
 * value fell through to the other side of the number).
 *
 * The main line is the one the book flags as main. When this book flags none, it
 * is the line nearest the main line the other books flag for this participant; when
 * no book flags one, the line priced nearest even money. `source` records whether
 * the price is at the stated line or at the main line instead.
 */
export function lineForBook(p: Participant, aff: number, stated: number | null, useMain: boolean, side: 'over' | 'under' | null, exact = false) {
  const key = String(aff);
  let offered = p.lines.filter((l) => l.prices[key]);
  if (side && offered.some((l) => parseValue(l.value).side)) offered = offered.filter((l) => parseValue(l.value).side === side);
  if (!offered.length) return undefined;
  const latest = (ls: Line[]) => [...ls].sort((a, b) => (b.prices[key].updated_at ?? '').localeCompare(a.prices[key].updated_at ?? ''))[0];

  if (!useMain && stated !== null) {
    const exact = offered.filter((l) => parseValue(l.value).n === stated);
    if (exact.length) return { line: latest(exact), source: 'stated' as const };
  }
  // A ladder rung ("70+" = Over 69.5) is that rung or nothing — never a different one.
  if (exact) return undefined;

  const flagged = offered.filter((l) => l.prices[key].is_main_line);
  let main: Line;
  if (flagged.length) {
    main = latest(flagged);
  } else {
    // Other books' main lines for this participant (same side), as numbers.
    const consensus = p.lines
      .filter((l) => !side || !parseValue(l.value).side || parseValue(l.value).side === side)
      .flatMap((l) => Object.entries(l.prices).filter(([k, pr]) => k !== key && pr.is_main_line).map(() => num(l.value)))
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    const mid = consensus.length ? consensus[Math.floor((consensus.length - 1) / 2)] : null;
    const score = (l: Line) => (mid !== null ? Math.abs((num(l.value) ?? Infinity) - mid) : 0) + fromEven(l.prices[key].price) / 10;
    main = [...offered].sort((a, b) => score(a) - score(b))[0];
  }
  return { line: main, source: 'main' as const };
}

/** A book's front page ("https://sportsbook.draftkings.com/"), not a game: no path, or not a URL at all. */
export function isHomepage(url: string) {
  try {
    return new URL(url).pathname.replace(/\/+$/, '') === '';
  } catch {
    return true;
  }
}

/**
 * Where a book button goes. DraftKings with the price's own outcome id → the game page with
 * that bet in the slip (`?outcomes=`). Any book's game page → depth 'event'. A "catalog" link
 * or a homepage is neither: older feeds send DraftKings' front page as type `catalog`, and
 * `https://sportsbook.draftkings.com/?outcomes=…` is not a bet slip.
 */
export function bookLink(book: keyof typeof BOOKS, ev: Pick<RundownEvent, 'affiliate_deep_links' | 'affiliate_deep_link_types'>, price?: Price) {
  const id = String(BOOKS[book]);
  const page = ev.affiliate_deep_links?.[id];
  const isCatalog = ev.affiliate_deep_link_types?.[id] === 'catalog' || (!!page && isHomepage(page));
  if (book === 'draftkings' && price?.source_id && page && !isCatalog) {
    return { depth: 'slip', url: `${page}?outcomes=${encodeURIComponent(price.source_id)}` };
  }
  if (page && !isCatalog) return { depth: 'event', url: page };
  return { depth: 'none', url: page ?? null };
}

export interface BookLine {
  line: number | null;
  price: number;
  is_main_line: boolean;
  /** 'stated' = the line said on air; 'main' = the book's main line (stated not offered, a teaser, or none said). */
  line_source: 'stated' | 'main';
  updated_at?: string;
  link: ReturnType<typeof bookLink>;
}

/**
 * Price one participant at every book. Teaser legs use the main line. Player props use
 * props.ts's target: the Over / Under at the stated number (else the main line), an "N+"
 * at exactly its Over (N − 0.5) rung, a yes-market ("To Score 2+ Touchdowns") at its line.
 */
export function priceBooks(who: Participant, leg: { selection: string; stated_line: number | null; sport?: string | null }, betType: string, ev: Parameters<typeof bookLink>[1]) {
  const books: Record<string, BookLine | null> = {};
  const spec = parseProp(leg.selection, leg.sport);
  const t = spec ? propTarget(spec, leg.stated_line) : { side: sideOf(leg.selection), line: leg.stated_line, exact: false };
  for (const [book, aff] of Object.entries(BOOKS) as [keyof typeof BOOKS, number][]) {
    const hit = lineForBook(who, aff, t.line, betType === 'teaser', t.side, t.exact);
    const p = hit?.line.prices[String(aff)];
    books[book] = p && hit
      ? { line: num(hit.line.value), price: p.price, is_main_line: !!p.is_main_line, line_source: hit.source, updated_at: p.updated_at, link: bookLink(book, ev, p) }
      : null;
  }
  return books;
}


// ---------------------------------------------------------------------------
// Matching a batch (the TheRundown client is passed in)
// ---------------------------------------------------------------------------

/**
 * A TheRundown v2 GET of a path after /api/v2/. `persist` marks a response that can no longer
 * change (a finished game's closing lines): the Mac keeps those on disk; the cloud ignores it.
 */
export type RundownGet = <T = { events?: RundownEvent[] }>(path: string, opts?: { persist?: boolean }) => Promise<T>;

/** A matched leg (what match writes to <batch>.matched.json, and what load reads). */
export type MatchedOut = Record<string, unknown> & { match: 'matched' | 'ambiguous' | 'unmatched' };

/**
 * Match every bet's legs to TheRundown events and markets and price them at the books.
 * Sequential, one call at a time, so a caller's cap can stop it between calls.
 */
export async function matchBets<B extends Bet>(bets: B[], get: RundownGet, now = Date.now()) {
  const eventCache = new Map<string, RundownEvent[]>();
  async function eventsOn(sportId: number, date: string) {
    const k = `${sportId}:${date}`;
    if (!eventCache.has(k)) eventCache.set(k, (await get(`sports/${sportId}/events/${date}?affiliate_ids=0`)).events ?? []);
    return eventCache.get(k)!;
  }

  async function findEvent(sport: string, away: string, home: string, gameDate: string) {
    for (const sid of SPORTS[sport] ?? []) {
      for (const d of [gameDate, nextDay(gameDate)]) {
        for (const ev of await eventsOn(sid, d)) {
          if (etDate(ev.event_date) !== gameDate) continue;
          const [a, h] = [ev.teams.find((t) => t.is_away)!, ev.teams.find((t) => t.is_home)!];
          if (!a || !h) continue;
          const c = isCollege(ev);
          if (teamIs(away, a, c) && teamIs(home, h, c)) return { ev, flipped: false };
          if (teamIs(away, h, c) && teamIs(home, a, c)) return { ev, flipped: true };
        }
      }
    }
    return null;
  }

  /**
   * Find a prop leg's game by the player when the extraction didn't name both teams (or named
   * the wrong ones): the day's games (US Eastern date) whose markets list the player.
   * TheRundown's rosters win over the extractor's team. `markets/participants` is free.
   */
  async function findEventByPlayer(sport: string, player: string, gameDate: string, marketId: number) {
    const markets = sport === 'NFL' && marketId !== 55 ? `${marketId},55` : String(marketId);
    // The posting day first; a player in none of that day's games may be playing in the days
    // after (picks go up early), up to LOOK_AHEAD_DAYS. In several games on one day: ambiguous, stop.
    let first: ReturnType<typeof resolveByPlayer> | null = null;
    let d = gameDate;
    for (let k = 0; k < LOOK_AHEAD_DAYS; k++, d = nextDay(d)) {
      const games: { ev: RundownEvent; names: string[] }[] = [];
      for (const sid of SPORTS[sport] ?? []) {
        for (const q of [d, nextDay(d)]) {
          for (const ev of await eventsOn(sid, q)) {
            if (etDate(ev.event_date) !== d || games.some((g) => g.ev.event_id === ev.event_id)) continue;
            const body = await get<{ participants?: { participant_name: string }[] }>(`markets/participants?event_id=${ev.event_id}&market_ids=${markets}&participant_type=TYPE_PLAYER`);
            games.push({ ev, names: (body.participants ?? []).map((p) => p.participant_name) });
          }
        }
      }
      const r = resolveByPlayer(player, games);
      first ??= r;
      if (r.ev || games.some((g) => g.names.some((n) => samePlayer(n, player)))) return r;
    }
    return first ?? resolveByPlayer(player, []);
  }

  /**
   * A pick that names one team (or both, but on the wrong day): that team's next game, from the
   * post's date up to LOOK_AHEAD_DAYS later. A cappers' post often goes up days before kickoff.
   */
  async function findEventAhead(sport: string, teams: string[], gameDate: string) {
    const days: { date: string; events: RundownEvent[] }[] = [];
    let d = gameDate;
    for (let k = 0; k < LOOK_AHEAD_DAYS; k++, d = nextDay(d)) {
      const events: RundownEvent[] = [];
      for (const sid of SPORTS[sport] ?? []) {
        for (const q of [d, nextDay(d)]) for (const ev of await eventsOn(sid, q)) if (etDate(ev.event_date) === d && !events.some((e) => e.event_id === ev.event_id)) events.push(ev);
      }
      days.push({ date: d, events });
      const hit = firstGameWith(teams, [days[days.length - 1]]);
      if (hit) return hit;
    }
    return null;
  }

  const out = [];
  for (const bet of bets) {
    const legs = [];
    for (const leg of bet.legs) {
      const kind = legKind(bet, leg);
      const marketId = marketOf(kind, leg);
      const spec = kind === 'player_prop' || kind === 'anytime_td' ? parseProp(leg.selection, leg.sport) : null;
      const byPlayer = !!spec && spec.players.length === 1 && marketId !== null;
      // A prop with a team the extractor didn't know ("Unknown") is found by its player.
      const unknownTeam = isPlaceholderTeam(leg.away) || isPlaceholderTeam(leg.home);
      let found = unknownTeam && byPlayer ? null : await findEvent(leg.sport, leg.away, leg.home, leg.game_date);
      let foundBy: 'teams' | 'player' | 'team' = 'teams';
      let why: string | null = null;
      if (!found && byPlayer) {
        const r = await findEventByPlayer(leg.sport, spec!.player, leg.game_date, marketId!);
        if (r.ev) {
          found = { ev: r.ev, flipped: false };
          foundBy = 'player';
        } else why = r.why;
      }
      if (!found && !byPlayer) {
        // Not on the posting day: the named team(s) — or the team in the pick itself — next game.
        const named = [leg.away, leg.home].filter((t) => !isPlaceholderTeam(t));
        const teams = named.length ? named : teamsFromSelection(leg.selection);
        if (teams.length) {
          const hit = await findEventAhead(leg.sport, teams, leg.game_date);
          if (hit) { found = hit; foundBy = 'team'; } else why = `no ${teams.join(' / ')} game within ${LOOK_AHEAD_DAYS} days`;
        }
      }
      if (!found) {
        legs.push({ ...leg, match: 'unmatched' as const, ...(why ? { unmatched_why: why } : {}) });
        continue;
      }
      const { ev, flipped } = found;
      const finished = new Date(ev.event_date).getTime() < now;
      let priced: { participant: string; participant_id: number; value: number | null; books: Record<string, BookLine | null> } | null = null;
      let marketName: string | null = null;
      if (marketId !== null) {
        const ids = Object.values(BOOKS).join(',');
        const path = finished
          ? `events/${ev.event_id}/closing?market_ids=${marketId}&affiliate_ids=${ids}`
          : `events/${ev.event_id}?market_ids=${marketId}&affiliate_ids=${ids}${[1, 2, 3].includes(marketId) ? '&main_line=true' : ''}`;
        const full = (await get(path, { persist: finished })).events?.[0];
        const market = full?.markets?.find((m) => m.market_id === marketId);
        marketName = market?.name ?? null;
        const who = market && full && pickLine(market, kind, leg, { ...ev, ...full });
        if (who) priced = { participant: who.name, participant_id: who.id, value: null, books: priceBooks(who, leg, bet.bet_type, ev) };
      }
      const a = ev.teams.find((t) => t.is_away)!;
      const h = ev.teams.find((t) => t.is_home)!;
      legs.push({
        ...leg,
        ...(kind !== bet.bet_type ? { leg_type: kind } : {}),
        away: `${a.name} ${a.mascot}`,
        home: `${h.name} ${h.mascot}`,
        away_abbr: displayAbbr(leg.sport, a.abbreviation),
        home_abbr: displayAbbr(leg.sport, h.abbreviation),
        starts_at: ev.event_date,
        home_away_corrected: flipped,
        match: priced ? ('matched' as const) : ('ambiguous' as const),
        rundown: { event_id: ev.event_id, market_id: marketId, market: marketName, status: ev.score?.event_status, priced_from: finished ? 'closing' : 'current', found_by: foundBy },
        priced,
      });
    }
    out.push({ ...bet, legs });
  }
  return out;
}

/** One line per leg, for the logs: "matched own Ravens +3.5  BAL@PIT · DK +3.5 -110* FD …". */
export function describeMatched(out: Awaited<ReturnType<typeof matchBets>>): string[] {
  const lines: string[] = [];
  for (const b of out) {
    for (const l of b.legs) {
      const p = 'priced' in l ? l.priced : null;
      const books = p
        ? Object.entries(p.books)
            .map(([k, v]) => {
              if (!v) return null;
              const code = ({ draftkings: 'DK', fanduel: 'FD', betmgm: 'MGM', caesars: 'CZR' } as Record<string, string>)[k];
              const main = v.line_source === 'main' && l.stated_line !== null ? '(main)' : '';
              return `${code} ${v.line ?? ''}${main}${v.line !== null ? ' ' : ''}${v.price > 0 ? '+' : ''}${v.price}${v.link.depth === 'slip' ? '*' : ''}`;
            })
            .filter(Boolean)
            .join(' ')
        : '';
      lines.push(`${l.match.padEnd(9)} ${b.attribution.padEnd(5)} ${l.selection.padEnd(38)} ${'away_abbr' in l ? `${l.away_abbr}@${l.home_abbr}` : ''}${'home_away_corrected' in l && l.home_away_corrected ? ' (home/away fixed)' : ''}${'rundown' in l && l.rundown?.found_by === 'player' ? ' (game found by player)' : ''}${'rundown' in l && l.rundown?.found_by === 'team' ? ' (game found by team, days ahead)' : ''}${'unmatched_why' in l ? ` · ${l.unmatched_why}` : ''} ${p ? `· ${books}` : ''}`);
    }
  }
  return lines;
}
