/**
 * Match extracted bets to TheRundown games and markets, and price them at the books.
 *
 *   pnpm match out/<video id>.bets.json
 *
 * Writes out/<video id>.matched.json. Finished games use closing prices; upcoming
 * games use current main-line prices. Prints TheRundown data points used.
 */
import { readFileSync, writeFileSync } from 'node:fs';

process.loadEnvFile(new URL('../../.env', import.meta.url));

const API = 'https://therundown.io/api/v2';
const KEY = process.env.THERUNDOWN_API_KEY!;
let datapoints = 0;

// TheRundown ids (from /api/v2/sports, /affiliates, /markets).
const SPORTS: Record<string, number[]> = { NFL: [2], NCAAF: [1], MLB: [31, 3], NBA: [4], NHL: [6] };
export const BOOKS = { draftkings: 19, fanduel: 23, betmgm: 22, caesars: 35 } as const;
const MARKET: Record<string, number> = { moneyline: 1, spread: 2, teaser: 2, total: 3, anytime_td: 55 };
const PROP_MARKETS: [RegExp, number][] = [
  [/receiving yards|rec yds/i, 57],
  [/rushing yards/i, 53],
  [/passing yards/i, 51],
  [/passing touchdowns|passing tds/i, 52],
];

const cache = new Map<string, Promise<{ events?: RundownEvent[] }>>();
function get(path: string) {
  if (!cache.has(path)) {
    cache.set(path, (async () => {
      // TheRundown rate-limits bursts (HTTP 429): back off and retry a few times.
      let res: Response;
      for (let attempt = 0; ; attempt++) {
        res = await fetch(`${API}/${path}`, { headers: { 'X-TheRundown-Key': KEY } });
        if (res.status !== 429 || attempt >= 5) break;
        const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt;
        await new Promise((r) => setTimeout(r, wait));
      }
      datapoints += Number(res.headers.get('x-datapoints') ?? 0);
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
      return res.json() as Promise<{ events?: RundownEvent[] }>;
    })());
  }
  return cache.get(path)!;
}

interface Team { name: string; mascot: string; abbreviation: string; is_away: boolean; is_home: boolean }
interface Price { price: number; is_main_line?: boolean; updated_at?: string; source_id?: string }
interface Participant { id: number; type: string; name: string; lines: { value: string; prices: Record<string, Price> }[] }
interface RundownEvent {
  event_id: string;
  sport_id: number;
  event_date: string;
  teams: Team[];
  score?: { event_status?: string };
  markets?: { market_id: number; name: string; participants: Participant[] }[];
  affiliate_source_ids?: Record<string, string>;
  affiliate_deep_links?: Record<string, string>;
  affiliate_deep_link_types?: Record<string, string>;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Does a free-text team name refer to this TheRundown team? */
function teamIs(text: string, t: Team) {
  const x = norm(text);
  const mascot = norm(t.mascot);
  const full = norm(`${t.name} ${t.mascot}`);
  return x === full || x === norm(t.name) || (mascot && (` ${x} `).includes(` ${mascot} `)) || x === norm(t.abbreviation);
}

const etDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const nextDay = (d: string) => new Date(new Date(`${d}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);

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
        if (teamIs(away, a) && teamIs(home, h)) return { ev, flipped: false };
        if (teamIs(away, h) && teamIs(home, a)) return { ev, flipped: true };
      }
    }
  }
  return null;
}

interface Leg { sport: string; away: string; home: string; game_date: string; selection: string; stated_line: number | null }
interface Bet { who: string; attribution: string; bet_type: string; legs: Leg[]; [k: string]: unknown }

/** A parlay's legs each have their own market; read it off the selection. */
function legKind(bet: Bet, leg: Leg) {
  if (bet.bet_type !== 'parlay') return bet.bet_type;
  const sel = leg.selection;
  if (PROP_MARKETS.some(([re]) => re.test(sel))) return 'player_prop';
  if (/\banytime\b/i.test(sel)) return 'anytime_td';
  if (/\b(over|under)\b/i.test(sel)) return 'total';
  if (/\b(ml|moneyline)\b/i.test(sel)) return 'moneyline';
  if (/[+-]\s?\d|\bpk\b|pick'?em/i.test(sel)) return 'spread';
  return 'parlay'; // unknown: no market, so the leg stays ambiguous
}

/** Which participant/line in a market is this bet? */
function pickLine(market: NonNullable<RundownEvent['markets']>[number], bet: Bet, leg: Leg, ev: RundownEvent) {
  const sel = norm(leg.selection);
  let want: Participant | undefined;
  if (bet.bet_type === 'total') {
    want = market.participants.find((p) => norm(p.name).startsWith(/\bunder\b/.test(sel) ? 'under' : 'over'));
  } else if (bet.bet_type === 'player_prop' || bet.bet_type === 'anytime_td') {
    const player = sel.replace(/\b(over|under|anytime|td|touchdown|receiving|rushing|passing|yards|yds|rec)\b.*$/, '').trim();
    const side = /\bunder\b/.test(sel) ? 'under' : /\bover\b/.test(sel) ? 'over' : null;
    const named = market.participants.filter((p) => norm(p.name).includes(player));
    want = (side && named.find((p) => norm(p.name).includes(side))) || named[0];
  } else {
    const team = ev.teams.find((t) => sel.includes(norm(t.mascot)) || sel.includes(norm(t.name)));
    want = team && market.participants.find((p) => teamIs(p.name, team));
  }
  return want ?? null;
}

/** A line's value: "-3.5", "46.5", or for props "Over 27.5" / "Under 27.5". */
function parseValue(v: string | undefined | null) {
  const m = (v ?? "").trim().match(/^(over|under)?\s*([-+]?\d+(?:\.\d+)?)?$/i);
  return { side: (m?.[1]?.toLowerCase() as 'over' | 'under' | undefined) ?? null, n: m?.[2] !== undefined ? Number(m[2]) : null };
}
const num = (v: string | undefined | null) => parseValue(v).n;

/**
 * For one book: the line that was said on air if the book offers it, else the
 * book's most recent main line (on the same side for props). Teasers always use
 * the main line (the teaser moves it).
 */
function lineForBook(p: Participant, aff: number, stated: number | null, useMain: boolean, side: 'over' | 'under' | null) {
  const key = String(aff);
  let offered = p.lines.filter((l) => l.prices[key]);
  if (side && offered.some((l) => parseValue(l.value).side)) offered = offered.filter((l) => parseValue(l.value).side === side);
  if (!offered.length) return undefined;
  const latest = (ls: typeof offered) =>
    [...ls].sort((a, b) => (b.prices[key].updated_at ?? '').localeCompare(a.prices[key].updated_at ?? ''))[0];
  const mains = offered.filter((l) => l.prices[key].is_main_line);
  const main = latest(mains.length ? mains : offered);
  if (useMain || stated === null) return main;
  return (
    offered.find((l) => parseValue(l.value).n === stated) ??
    offered.find((l) => Math.abs(parseValue(l.value).n ?? NaN) === Math.abs(stated)) ??
    main
  );
}

function bookLink(book: keyof typeof BOOKS, ev: RundownEvent, price?: Price) {
  const id = String(BOOKS[book]);
  const page = ev.affiliate_deep_links?.[id];
  const isCatalog = ev.affiliate_deep_link_types?.[id] === 'catalog';
  if (book === 'draftkings' && price?.source_id && page) {
    return { depth: 'slip', url: `${page}?outcomes=${encodeURIComponent(price.source_id)}` };
  }
  if (page && !isCatalog) return { depth: 'event', url: page };
  return { depth: 'none', url: page ?? null };
}

const file = process.argv[2];
if (!file) throw new Error('usage: pnpm match out/<video id>.bets.json');
const input = JSON.parse(readFileSync(file, 'utf8')) as { bets: Bet[] };
const now = Date.now();
const out = [];

for (const bet of input.bets) {
  const legs = [];
  for (const leg of bet.legs) {
    const found = await findEvent(leg.sport, leg.away, leg.home, leg.game_date);
    if (!found) {
      legs.push({ ...leg, match: 'unmatched' as const });
      continue;
    }
    const { ev, flipped } = found;
    const finished = new Date(ev.event_date).getTime() < now;
    const kind = legKind(bet, leg);
    const legBet = { ...bet, bet_type: kind };
    const marketId =
      MARKET[kind] ?? PROP_MARKETS.find(([re]) => re.test(leg.selection))?.[1] ?? null;
    let priced: { participant: string; participant_id: number; value: number | null; books: Record<string, unknown> } | null = null;
    let marketName: string | null = null;
    if (marketId !== null) {
      const ids = Object.values(BOOKS).join(',');
      const path = finished
        ? `events/${ev.event_id}/closing?market_ids=${marketId}&affiliate_ids=${ids}`
        : `events/${ev.event_id}?market_ids=${marketId}&affiliate_ids=${ids}${[1, 2, 3].includes(marketId) ? '&main_line=true' : ''}`;
      const full = (await get(path)).events?.[0];
      const market = full?.markets?.find((m) => m.market_id === marketId);
      marketName = market?.name ?? null;
      const who = market && full && pickLine(market, legBet, leg, { ...ev, ...full });
      if (who) {
        const books: Record<string, unknown> = {};
        for (const [book, aff] of Object.entries(BOOKS) as [keyof typeof BOOKS, number][]) {
          const sel = norm(leg.selection);
          const side = /\bunder\b/.test(sel) ? 'under' : /\bover\b/.test(sel) ? 'over' : null;
          const line = lineForBook(who, aff, leg.stated_line, bet.bet_type === 'teaser', side);
          const p = line?.prices[String(aff)];
          books[book] = p && line
            ? { line: num(line.value), price: p.price, is_main_line: !!p.is_main_line, updated_at: p.updated_at, link: bookLink(book, ev, p) }
            : null;
        }
        priced = { participant: who.name, participant_id: who.id, value: null, books };
      }
    }
    const a = ev.teams.find((t) => t.is_away)!;
    const h = ev.teams.find((t) => t.is_home)!;
    legs.push({
      ...leg,
      ...(kind !== bet.bet_type ? { leg_type: kind } : {}),
      away: `${a.name} ${a.mascot}`,
      home: `${h.name} ${h.mascot}`,
      away_abbr: a.abbreviation,
      home_abbr: h.abbreviation,
      starts_at: ev.event_date,
      home_away_corrected: flipped,
      match: priced ? ('matched' as const) : ('ambiguous' as const),
      rundown: { event_id: ev.event_id, market_id: marketId, market: marketName, status: ev.score?.event_status, priced_from: finished ? 'closing' : 'current' },
      priced,
    });
  }
  out.push({ ...bet, legs });
}

const dest = file.replace(/\.bets\.json$/, '.matched.json');
writeFileSync(dest, JSON.stringify({ datapoints, bets: out }, null, 2));

for (const b of out) {
  for (const l of b.legs) {
    const p = 'priced' in l ? l.priced : null;
    const books = p
      ? Object.entries(p.books)
          .map(([k, v]) => {
            if (!v) return null;
            const b = v as { line: number | null; price: number; link: { depth: string } };
            const code = { draftkings: 'DK', fanduel: 'FD', betmgm: 'MGM', caesars: 'CZR' }[k];
            return `${code} ${b.line ?? ''}${b.line !== null ? ' ' : ''}${b.price > 0 ? '+' : ''}${b.price}${b.link.depth === 'slip' ? '*' : ''}`;
          })
          .filter(Boolean)
          .join(' ')
      : '';
    console.log(`${l.match.padEnd(9)} ${b.attribution.padEnd(5)} ${l.selection.padEnd(38)} ${'away_abbr' in l ? `${l.away_abbr}@${l.home_abbr}` : ''}${'home_away_corrected' in l && l.home_away_corrected ? ' (home/away fixed)' : ''} ${p ? `· ${books}` : ''}`);
  }
}
console.log(`TheRundown data points: ${datapoints} · wrote ${dest}`);
