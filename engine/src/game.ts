/**
 * Save one game's real score, quarter scores and play-by-play from TheRundown as a
 * compact fixture the app can replay (Game detail screen, live mode).
 *
 *   pnpm game <rundown event id> <slug>
 *   → web/src/fixtures/games/<slug>.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { displayAbbr } from './match.ts';
import { rundownGate } from '../../supabase/functions/_shared/rundown-client.ts';

process.loadEnvFile(new URL('../../.env', import.meta.url));
const H = { 'X-TheRundown-Key': process.env.THERUNDOWN_API_KEY! };
const [eventId, slug] = process.argv.slice(2);
if (!eventId || !slug) throw new Error('usage: pnpm game <event id> <slug>');

let datapoints = 0;
async function get(path: string) {
  await rundownGate();
  const res = await fetch(`https://therundown.io/api/v2/${path}`, { headers: H });
  datapoints += Number(res.headers.get('x-datapoints') ?? 0);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

interface Play {
  sequence: number;
  team_id?: number;
  period: number;
  type: string;
  description: string;
  scoring_play: boolean;
  score_away_after: number;
  score_home_after: number;
  display_clock: string;
  occurred_at: string;
  participants?: { name: string; role: string; team_id: number }[];
  football?: { stat_yardage?: number; start_down_distance_text?: string };
}

const ev = (await get(`events/${eventId}?affiliate_ids=0`)).events[0];
const away = ev.teams.find((t: { is_away: boolean }) => t.is_away);
const home = ev.teams.find((t: { is_home: boolean }) => t.is_home);
// The same display abbreviations as the stored bets (LV, not LAS), so isOnGame() lines them up.
const awayAbbr = displayAbbr('NFL', away.abbreviation);
const homeAbbr = displayAbbr('NFL', home.abbreviation);
const abbr = (teamId?: number) => (teamId === away.team_id ? awayAbbr : teamId === home.team_id ? homeAbbr : null);

// Walk back through the play-by-play 500 at a time.
const plays: Play[] = [];
let before: number | null = null;
for (;;) {
  const page = await get(`events/${eventId}/plays?limit=500${before ? `&before_sequence=${before}` : ''}`);
  const batch: Play[] = page.plays ?? [];
  plays.unshift(...batch);
  if (batch.length < 500) break;
  before = Math.min(...batch.map((p) => p.sequence));
}

// Home side's main-line spread at DraftKings over time, kept only where it changed.
interface Pt { t: string; p: string; l: string; m: boolean }
// Last 7 days up to kickoff (the endpoint caps rows, so ask for the window that matters).
const kickoff = new Date(ev.event_date);
const from = new Date(kickoff.getTime() - 7 * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');
const to = kickoff.toISOString().replace(/\.\d{3}Z$/, 'Z');
// Page forward through the window: each call returns at most 500 rows.
const points: Pt[] = [];
let cursor = from;
for (let page = 0; page < 40; page++) {
  const hist = await get(`events/${eventId}/markets/2/history?affiliate_ids=19&participant_id=${home.team_id}&from=${cursor}&to=${to}&limit=500`);
  const rows: Pt[] = hist.series?.['19']?.data ?? [];
  points.push(...rows.filter((d) => d.m));
  if (rows.length < 500) break;
  const lastT = rows.map((r) => r.t).sort().at(-1)!;
  cursor = new Date(new Date(lastT).getTime() + 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
const spread: { t: string; line: number; price: number }[] = [];
for (const d of points.sort((a, b) => a.t.localeCompare(b.t))) {
  const line = Number(d.l);
  const last = spread[spread.length - 1];
  if (!last || last.line !== line) spread.push({ t: d.t, line, price: Math.round(Number(d.p)) });
}

const s = ev.score;
const out = {
  source: 'TheRundown',
  event_id: eventId,
  fetched_at: new Date().toISOString(),
  sport: 'NFL',
  away: { name: `${away.name} ${away.mascot}`, abbr: awayAbbr },
  home: { name: `${home.name} ${home.mascot}`, abbr: homeAbbr },
  starts_at: ev.event_date,
  venue: s?.venue_name ? `${s.venue_name}${s.venue_location ? `, ${s.venue_location}` : ''}` : null,
  broadcast: s?.broadcast ?? null,
  status: s?.event_status ?? null,
  final: { away: s?.score_away ?? null, home: s?.score_home ?? null },
  by_period: { away: s?.score_away_by_period ?? [], home: s?.score_home_by_period ?? [] },
  spread_history: { book: 'draftkings', side: homeAbbr, points: spread },
  plays: plays
    .sort((a, b) => a.sequence - b.sequence)
    .map((p) => ({
      seq: p.sequence,
      q: p.period,
      clock: p.display_clock,
      team: abbr(p.team_id),
      type: p.type,
      text: p.description,
      scoring: p.scoring_play,
      score: [p.score_away_after, p.score_home_after],
      at: p.occurred_at,
      yards: p.football?.stat_yardage ?? null,
      situation: p.football?.start_down_distance_text ?? null,
      players: (p.participants ?? []).map((x) => ({ name: x.name, role: x.role })),
    })),
};

const dir = new URL('../../web/src/fixtures/games/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL(`${slug}.json`, dir), JSON.stringify(out));
console.log(`${out.away.abbr} ${out.final.away} @ ${out.home.abbr} ${out.final.home} · ${out.plays.length} plays · ${datapoints} data points → web/src/fixtures/games/${slug}.json`);
