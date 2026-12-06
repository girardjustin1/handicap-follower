#!/usr/bin/env node
/**
 * Picks the team logos and player headshots the sample screens use out of the full sports
 * library, and writes them, small, into src/assets/sports/ with a manifest.
 *
 *   node scripts/build-sports-art.mjs            reads ./sports-library (git-ignored, local only)
 *   node scripts/build-sports-art.mjs <library>  reads another copy of the library
 *
 * What counts as "used": every game the fixtures, recorded samples and stories name (sport +
 * team), and every rostered player named in a pick's selection. Nothing is fetched. The library
 * came from Prop Pool (ESPN team and roster data); see its README.
 *
 * The art is the leagues', schools' and ESPN's property. It is shown in the Storybook and the
 * local prototype only: src/sports/artFiles.ts is the one module that imports it, and the real
 * build leaves that module out (scripts/check-real-build.mjs fails the build if any of it ships).
 *
 * Needs `cwebp` on the PATH (brew install webp).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '..');
const lib = resolve(process.argv[2] ?? join(web, 'sports-library'));
const out = join(web, 'src/assets/sports');
if (!existsSync(join(lib, 'data'))) {
  console.error(`No sports library at ${lib}. It is local only (git-ignored); pass its path as the first argument.`);
  process.exit(2);
}

/** The app's sport → the library's league folder. MLB and WNBA are not in the library. */
const LEAGUE = { NFL: 'nfl', NBA: 'nba', NHL: 'nhl', NCAAF: 'ncaa' };
const LOGO_PX = 132; // drawn at 44 pt at most, @3x
const HEAD_PX = 192; // drawn at 64 pt at most, @3x

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---- what the sample screens name ------------------------------------------------------
const SOURCES = walk(join(web, 'src')).filter((p) => /\.(ts|tsx|json)$/.test(p) && !p.includes('/assets/') && !p.includes('/docs/hub/') && !p.includes('/sports/'));
/** sport|abbr → the names the fixtures use for that team. */
const wanted = new Map();
const want = (sport, abbr, name) => {
  if (!sport || !abbr) return;
  const k = `${sport}|${abbr}`;
  if (!wanted.has(k)) wanted.set(k, new Set());
  if (name) wanted.get(k).add(name);
};
const selections = new Set();

for (const p of SOURCES) {
  const text = readFileSync(p, 'utf8');
  if (p.endsWith('.json')) {
    (function visit(o) {
      if (Array.isArray(o)) return o.forEach(visit);
      if (!o || typeof o !== 'object') return;
      if (typeof o.selection === 'string') selections.add(o.selection);
      if (typeof o.sport === 'string') {
        want(o.sport, o.awayAbbr, o.away); want(o.sport, o.homeAbbr, o.home);
        want(o.sport, o.away_abbr, o.away_name); want(o.sport, o.home_abbr, o.home_name);
        if (o.away && typeof o.away === 'object') want(o.sport, o.away.abbr, o.away.name);
        if (o.home && typeof o.home === 'object') want(o.sport, o.home.abbr, o.home.name);
      }
      Object.values(o).forEach(visit);
    })(JSON.parse(text));
    continue;
  }
  // g('NFL', 'Tampa Bay Buccaneers', 'TB', 'Dallas Cowboys', 'DAL', …)
  for (const m of text.matchAll(/\bg\('([A-Z]+)', '([^']+)', '([^']+)', '([^']+)', '([^']+)'/g)) { want(m[1], m[3], m[2]); want(m[1], m[5], m[4]); }
  // { sport: 'NFL', away: '…', awayAbbr: '…', home: '…', homeAbbr: '…' }
  for (const m of text.matchAll(/sport: '([A-Z]+)', away: '([^']+)', awayAbbr: '([^']+)', home: '([^']+)', homeAbbr: '([^']+)'/g)) { want(m[1], m[3], m[2]); want(m[1], m[5], m[4]); }
  // <Matchup sport="NFL" away="BAL" home="ATL" /> and <TeamMark sport="NFL" abbr="DAL" /> in stories
  for (const m of text.matchAll(/sport="([A-Z]+)" away="([^"]+)" home="([^"]+)"/g)) { want(m[1], m[2]); want(m[1], m[3]); }
  for (const m of text.matchAll(/sport="([A-Z]+)" abbr="([^"]+)"/g)) want(m[1], m[2]);
  for (const m of text.matchAll(/selection: (['"`])(.*?)\1/g)) selections.add(m[2]);
}

// ---- teams ----------------------------------------------------------------------------
const libTeams = Object.fromEntries(Object.values(LEAGUE).map((l) => [l, json(join(lib, 'data', `teams-${l}.json`)).teams]));
/** The library team a fixture team is: by its full name, then its short name, then its abbreviation. */
function findTeam(league, abbr, names) {
  const teams = libTeams[league];
  const byName = new Set();
  for (const n of names) {
    const nn = norm(n);
    for (const t of teams) {
      if (nn === norm(`${t.location} ${t.name}`) || nn === norm(t.location) || (league !== 'ncaa' && nn === norm(t.name))) byName.add(t);
    }
  }
  if (byName.size === 1) return [...byName][0];
  if (byName.size > 1) throw new Error(`${league} ${abbr}: the names ${[...names].join(' / ')} match more than one team`);
  // Colleges share abbreviations (OSU), so a college is only ever matched by name.
  if (league === 'ncaa') return null;
  return teams.find((t) => t.abbr === abbr) ?? null;
}

rmSync(out, { recursive: true, force: true });
const webp = (src, dest, px) => {
  mkdirSync(dirname(dest), { recursive: true });
  execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '95', '-resize', String(px), '0', src, '-o', dest]);
  return statSync(dest).size;
};

const teams = [];
const skipped = [];
for (const [k, names] of [...wanted].sort()) {
  const [sport, abbr] = k.split('|');
  const league = LEAGUE[sport];
  if (!league) { skipped.push(`${sport} ${abbr} (no ${sport} art in the library)`); continue; }
  const t = findTeam(league, abbr, names);
  const src = t && join(lib, 'teams', league, `${league === 'ncaa' ? t.espnId : t.abbr}.png`);
  if (!t || !existsSync(src)) { skipped.push(`${sport} ${abbr} (${[...names].join(' / ') || 'no name'}: not found)`); continue; }
  // Stored under the abbreviation the app's data uses, which is what the screens look up.
  const file = `teams/${sport.toLowerCase()}/${abbr}.webp`;
  teams.push({ sport, abbr, name: `${t.location} ${t.name}`, color: t.color, file, bytes: webp(src, join(out, file), LOGO_PX) });
}

// ---- players ---------------------------------------------------------------------------
const players = [];
const corpus = [...selections].map(norm);
for (const league of ['nfl', 'nba', 'nhl']) {
  const sport = league.toUpperCase();
  for (const p of json(join(lib, 'data', `players-${league}.json`)).players) {
    const name = norm(p.name);
    if (name.split(' ').length < 2) continue;
    if (!corpus.some((s) => (` ${s} `).includes(` ${name} `))) continue;
    const src = join(lib, 'players', league, `${p.id}.png`);
    if (!existsSync(src)) { skipped.push(`${sport} ${p.name} (no headshot in the library)`); continue; }
    const file = `players/${league}/${p.id}.webp`;
    players.push({ sport, id: p.id, name: p.name, team: p.team, position: p.position ?? null, file, bytes: webp(src, join(out, file), HEAD_PX) });
  }
}
players.sort((a, b) => a.sport.localeCompare(b.sport) || a.name.localeCompare(b.name));

const manifest = {
  note: 'GENERATED by scripts/build-sports-art.mjs from the local sports library. Do not edit by hand.',
  source: 'ESPN team and roster data, copied from Prop Pool. Logos are the leagues\' and schools\' trademarks; headshots are ESPN\'s photos.',
  logoPx: LOGO_PX,
  headshotPx: HEAD_PX,
  teams,
  players,
};
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`${teams.length} logos (${kb(teams.reduce((a, t) => a + t.bytes, 0))}), ${players.length} headshots (${kb(players.reduce((a, p) => a + p.bytes, 0))}) → ${out}`);
console.log(`Left as text (${skipped.length}):\n  ${skipped.join('\n  ')}`);
