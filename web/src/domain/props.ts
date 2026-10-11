/**
 * Player props: what a selection bets, which TheRundown market prices it, and the stat
 * that settles it. The one parser for the engine (match / refresh-lines / rematch /
 * grade) and the app's live tracker.
 *
 * web/src/domain/props.ts is a byte-for-byte copy of this file (props.test.ts fails if
 * they differ), so edit this one and copy it: `cp engine/src/props.ts web/src/domain/`.
 * No imports, erasable TypeScript only, so Node and Vite both run it as is.
 *
 *   parseProp("Chris Olave 70+ Receiving Yards")
 *     → { player: 'Chris Olave', players: ['Chris Olave'], stat: 'rec yds', op: 'atLeast', value: 70, market: 57, sport: 'NFL' }
 *
 * Ops: "Over / Under X" → over / under X (X may be missing: "Alvin Kamara Over Receptions");
 * "N+ <stat>" → atLeast N, which books price as the Over (N − 0.5) rung of the same
 * market — and only that rung (`propTarget`). "To Score N+ Touchdowns" / "Anytime TD" /
 * "First Touchdown Scorer" are yes-markets with no line.
 */

export type Op = 'over' | 'under' | 'atLeast';
export type PropSport = 'NFL' | 'MLB' | 'BASKETBALL';
export type PropStat =
  | 'receptions' | 'rec yds' | 'rush yds' | 'pass yds' | 'rush+rec yds' | 'longest reception' | 'longest completion'
  | 'pass attempts' | 'pass completions' | 'rush attempts' | 'passing tds' | 'tds' | 'first td'
  | 'strikeouts' | 'hits' | 'runs' | 'rbis' | 'hits+runs+rbis' | 'total bases'
  | 'points' | 'rebounds' | 'assists' | 'threes' | 'pts+reb+ast' | 'pts+reb' | 'pts+ast' | 'reb+ast' | 'blocks' | 'steals' | 'turnovers';

export interface PropSpec {
  /** The (first) player named. */
  player: string;
  /** Every player named: two for "A or B Anytime TD" (won if either scores; not priceable). */
  players: string[];
  stat: PropStat;
  op: Op;
  /** The number said: X for Over/Under X (null if none was said), N for "N+". */
  value: number | null;
  /** TheRundown market id that prices it; null when no market exists (or an either/or). */
  market: number | null;
  sport: PropSport;
}

/** Stat phrases, matched against the whole remainder after the number (lower case, "+" spaced). */
const STATS: [RegExp, PropStat, PropSport][] = [
  [/^(receptions?|catches|recs?)$/, 'receptions', 'NFL'],
  [/^(rushing \+ receiving|rush \+ rec|rushing and receiving|rush and rec|scrimmage) (yards|yds)$/, 'rush+rec yds', 'NFL'],
  [/^(receiving|rec) (yards|yds)$/, 'rec yds', 'NFL'],
  [/^(rushing|rush) (yards|yds)$/, 'rush yds', 'NFL'],
  [/^(passing|pass) (yards|yds)$/, 'pass yds', 'NFL'],
  [/^(yards? |yds )?longest (reception|catch)$/, 'longest reception', 'NFL'],
  [/^(yards? |yds )?longest (completion|pass)$/, 'longest completion', 'NFL'],
  [/^(passing|pass) attempts$/, 'pass attempts', 'NFL'],
  [/^((passing|pass) )?completions$/, 'pass completions', 'NFL'],
  [/^((rushing|rush) attempts|carries)$/, 'rush attempts', 'NFL'],
  [/^(passing|pass) (touchdowns|tds)$/, 'passing tds', 'NFL'],
  [/^((pitcher|pitching) )?(strikeouts|ks)$/, 'strikeouts', 'MLB'],
  [/^hits \+ runs \+ rbis?$|^h \+ r \+ rbi$/, 'hits+runs+rbis', 'MLB'],
  [/^hits$/, 'hits', 'MLB'],
  [/^runs( scored)?$/, 'runs', 'MLB'],
  [/^rbis?$/, 'rbis', 'MLB'],
  [/^total bases$/, 'total bases', 'MLB'],
  [/^(points \+ rebounds \+ assists|pts \+ reb \+ ast|pra)$/, 'pts+reb+ast', 'BASKETBALL'],
  [/^(points \+ rebounds|pts \+ reb)$/, 'pts+reb', 'BASKETBALL'],
  [/^(points \+ assists|pts \+ ast)$/, 'pts+ast', 'BASKETBALL'],
  [/^(rebounds \+ assists|reb \+ ast)$/, 'reb+ast', 'BASKETBALL'],
  [/^(points|pts)$/, 'points', 'BASKETBALL'],
  [/^(rebounds|reb|rebs|boards)$/, 'rebounds', 'BASKETBALL'],
  [/^(assists|ast|asts|dimes)$/, 'assists', 'BASKETBALL'],
  [/^(3 pointers|three pointers|3s|threes|3pm|3 pt|3pt)( made)?$/, 'threes', 'BASKETBALL'],
  [/^(blocks|blk)$/, 'blocks', 'BASKETBALL'],
  [/^(steals|stl)$/, 'steals', 'BASKETBALL'],
  [/^(turnovers|tov)$/, 'turnovers', 'BASKETBALL'],
];

/** TheRundown market ids (GET /api/v2/markets, checked on real events — see engine/README.md). */
const MARKETS: Partial<Record<PropStat, number>> = {
  receptions: 58, 'rec yds': 57, 'rush yds': 53, 'pass yds': 51, 'rush+rec yds': 299, 'longest reception': 962,
  'pass attempts': 300, 'pass completions': 296, 'rush attempts': 959, 'passing tds': 52, 'first td': 49,
  strikeouts: 19, hits: 12, runs: 17, rbis: 18, 'hits+runs+rbis': 966, 'total bases': 11,
  points: 29, rebounds: 35, assists: 39, threes: 38, 'pts+reb+ast': 93, 'pts+reb': 297, 'pts+ast': 99, 'reb+ast': 298,
  blocks: 98, steals: 34, turnovers: 33,
};
/** "To Score N+ Touchdowns": anytime (55), 2+ (286), 3+ (287), 4+ (1543). */
const TD_MARKETS: Record<number, number> = { 1: 55, 2: 286, 3: 287, 4: 1543 };

/** Which prop sport a league is ("NBA" and "WNBA" share the basketball stats). */
export const propSport = (sport: string | null | undefined): PropSport | null =>
  sport === 'NFL' || sport === 'NCAAF' ? 'NFL' : sport === 'MLB' ? 'MLB' : sport === 'NBA' || sport === 'WNBA' || sport === 'NCAAB' ? 'BASKETBALL' : null;

const cleanPlayer = (s: string) => s.replace(/['’]s$/i, '').replace(/[,:;]+$/, '').trim();
const remainder = (s: string) =>
  s.toLowerCase().replace(/\s*\+\s*/g, ' + ').replace(/-/g, ' ').replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
const statOf = (rest: string, sport: PropSport | null) => {
  const hit = STATS.find(([re]) => re.test(remainder(rest)));
  if (!hit || (sport && hit[2] !== sport)) return null;
  return { stat: hit[1], sport: hit[2] };
};

/**
 * Read a selection. `sport` (the leg's league) rules out stats from another sport
 * ("Chiefs Over 24.5 Points" in an NFL game is not a basketball prop). Null when the
 * selection is not a player prop this parser knows.
 */
export function parseProp(selection: string, sport?: string | null): PropSpec | null {
  // Parentheticals are notes: "(5+)", "(live)", "(DAL)".
  const sel = selection.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const want = sport === undefined || sport === null ? null : propSport(sport);
  if (sport && !want) return null;
  const make = (players: string[], stat: PropStat, op: Op, value: number | null, sp: PropSport): PropSpec | null => {
    const ps = players.map(cleanPlayer);
    if (ps.some((p) => !p || /^(over|under)$/i.test(p))) return null;
    const market = ps.length > 1 ? null : stat === 'tds' ? (TD_MARKETS[value ?? 1] ?? null) : (MARKETS[stat] ?? null);
    return { player: ps[0], players: ps, stat, op, value, market, sport: sp };
  };
  const nfl = !want || want === 'NFL';

  // "D'Andre Swift or DeVonta Smith Anytime TD" / "Derrick Henry Anytime Touchdown"
  let m = /^(.+?)\s+anytime\s+(td|tds|touchdown|touchdowns)(\s+scorer)?$/i.exec(sel);
  if (m && nfl) return make(m[1].split(/\s+or\s+/i), 'tds', 'atLeast', 1, 'NFL');
  // "Derrick Henry To Score 2+ Touchdowns" / "… 2+ TDs"
  m = /^(.+?)\s+(?:to\s+score\s+)?(\d+)\s*\+\s*(td|tds|touchdown|touchdowns)$/i.exec(sel);
  if (m && nfl) return make(m[1].split(/\s+or\s+/i), 'tds', 'atLeast', Number(m[2]), 'NFL');
  // "Kyle Pitts First Touchdown Scorer" / "… First TD"
  m = /^(.+?)\s+(?:to\s+score\s+)?(?:the\s+)?first\s+(td|touchdown)(\s+scorer)?$/i.exec(sel);
  if (m && nfl) return make([m[1]], 'first td', 'atLeast', 1, 'NFL');
  // "CeeDee Lamb Over 5.5 Receptions" / "Alvin Kamara Over Receptions"
  m = /^(.+?)\s+(over|under)\s*(\d+(?:\.\d+)?)?\s+(.+)$/i.exec(sel);
  if (m) {
    const s = statOf(m[4], want);
    const op = m[2].toLowerCase() === 'over' ? 'over' : 'under';
    if (s) return make([m[1]], s.stat, op, m[3] === undefined ? null : Number(m[3]), s.sport);
  }
  // "Chris Olave 70+ Receiving Yards" / "Rome Odunze 20+ Yard Longest Reception" / "Manny Machado 1+ Hits + Runs + RBIs"
  m = /^(.+?)\s+(\d+)\s*\+\s+(.+)$/i.exec(sel);
  if (m) {
    const s = statOf(m[3], want);
    if (s) return make([m[1]], s.stat, 'atLeast', Number(m[2]), s.sport);
  }
  return null;
}

/** Yes-markets: the participant is the bet; there is no line. */
export const isYesMarket = (spec: PropSpec) => spec.stat === 'tds' || spec.stat === 'first td';

/**
 * The book line that is this bet. Over / Under: that side at the stated number (the
 * caller may fall back to the main line when it isn't offered, and says so). "N+": the
 * Over (N − 0.5) rung — `exact`, so a book without that rung stays unpriced rather than
 * being priced at another rung. Yes-markets: the participant's only line.
 */
export function propTarget(spec: PropSpec, stated: number | null): { side: 'over' | 'under' | null; line: number | null; exact: boolean } {
  if (isYesMarket(spec)) return { side: null, line: null, exact: false };
  if (spec.op === 'atLeast') return { side: 'over', line: (spec.value ?? 0) - 0.5, exact: true };
  return { side: spec.op, line: stated ?? spec.value, exact: false };
}

// ---- names -------------------------------------------------------------------------

/**
 * A player name for comparing: no accents, dots, apostrophes or Jr./Sr./II–V ("D.J. Moore" = "DJ Moore",
 * "Harold Fannin Jr." = "Harold Fannin"). TheRundown sometimes lists a participant with no name; that is "".
 */
export const playerKey = (name: string | null | undefined) =>
  (name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
export const samePlayer = (a: string | null | undefined, b: string | null | undefined) => !!playerKey(a) && playerKey(a) === playerKey(b);

// ---- NFL: the stat from play-by-play ----------------------------------------------------

/** `name` can be missing: TheRundown sometimes lists a participant without one. */
export interface PlayLike { type: string; yards: number | null; players: { name: string | null; role: string }[] }

// Counted plays only: a play wiped out by a penalty has type 'penalty', so it never counts.
const CATCH = ['pass_reception', 'passing_touchdown'];
const RUN = ['rush', 'rushing_touchdown'];
const THROW = ['pass_reception', 'passing_touchdown', 'pass_incompletion', 'pass_interception_return', 'interception_return_touchdown'];

const by = (plays: PlayLike[], types: string[], player: string, role: string) =>
  plays.filter((p) => types.includes(p.type) && p.players.some((x) => x.role === role && samePlayer(x.name, player)));
const yards = (ps: PlayLike[]) => ps.reduce((n, p) => n + (p.yards ?? 0), 0);
const longest = (ps: PlayLike[]) => ps.reduce((n, p) => Math.max(n, p.yards ?? 0), 0);

/** Is the player anywhere in the play-by-play (any role)? */
export const inPlays = (plays: PlayLike[], player: string) => plays.some((p) => p.players.some((x) => samePlayer(x.name, player)));

/** Touchdowns the player scored (any touchdown play where they are `scorer`). */
export const touchdowns = (plays: PlayLike[], player: string) =>
  plays.filter((p) => /touchdown/.test(p.type) && p.players.some((x) => x.role === 'scorer' && samePlayer(x.name, player))).length;

/** The scorer of the game's first touchdown, if any yet (plays in game order). */
export const firstTdScorer = (plays: PlayLike[]) =>
  plays.find((p) => /touchdown/.test(p.type) && p.players.some((x) => x.role === 'scorer'))?.players.find((x) => x.role === 'scorer')?.name ?? null;

/** An NFL stat from the plays so far; null for a stat play-by-play doesn't give (or 'first td'). */
export function nflStat(plays: PlayLike[], player: string, stat: PropStat): number | null {
  switch (stat) {
    case 'receptions': return by(plays, CATCH, player, 'receiver').length;
    case 'rec yds': return yards(by(plays, CATCH, player, 'receiver'));
    case 'rush yds': return yards(by(plays, RUN, player, 'rusher'));
    case 'pass yds': return yards(by(plays, CATCH, player, 'passer'));
    case 'rush+rec yds': return yards(by(plays, CATCH, player, 'receiver')) + yards(by(plays, RUN, player, 'rusher'));
    case 'longest reception': return longest(by(plays, CATCH, player, 'receiver'));
    case 'longest completion': return longest(by(plays, CATCH, player, 'passer'));
    case 'pass attempts': return by(plays, THROW, player, 'passer').length;
    case 'pass completions': return by(plays, CATCH, player, 'passer').length;
    case 'rush attempts': return by(plays, RUN, player, 'rusher').length;
    case 'passing tds': return by(plays, ['passing_touchdown'], player, 'passer').length;
    case 'tds': return touchdowns(plays, player);
    default: return null;
  }
}

/** Units for labels ("19 rec yds", "4 receptions"). */
export const UNIT: Record<PropStat, string> = {
  receptions: 'receptions', 'rec yds': 'rec yds', 'rush yds': 'rush yds', 'pass yds': 'pass yds', 'rush+rec yds': 'rush + rec yds',
  'longest reception': 'yd longest reception', 'longest completion': 'yd longest completion', 'pass attempts': 'pass attempts',
  'pass completions': 'completions', 'rush attempts': 'rush attempts', 'passing tds': 'passing TDs', tds: 'TDs', 'first td': 'first TD',
  strikeouts: 'strikeouts', hits: 'hits', runs: 'runs', rbis: 'RBIs', 'hits+runs+rbis': 'hits + runs + RBIs', 'total bases': 'total bases',
  points: 'points', rebounds: 'rebounds', assists: 'assists', threes: '3-pointers', 'pts+reb+ast': 'pts + reb + ast', 'pts+reb': 'pts + reb',
  'pts+ast': 'pts + ast', 'reb+ast': 'reb + ast', blocks: 'blocks', steals: 'steals', turnovers: 'turnovers',
};

// ---- MLB / basketball: the stat from TheRundown's box score -----------------------------

/** One stat row of GET /api/v2/events/{id}/players/stats (`stat.name`, `stat.category`, `value`). */
export interface BoxRow { name: string; category: string; value: string }

/** Stat ids to ask the box score for (`stats_ids`, max 12), by TheRundown sport id. */
export const BOX_STAT_IDS: Record<number, number[]> = {
  // MLB: hits / RBIs / runs / totalBases (batting), strikeouts (pitching).
  3: [271, 272, 276, 279, 281], 31: [271, 272, 276, 279, 281],
  // WNBA: rebounds, points, assists, 3PM-3PA, turnovers, steals, blocks.
  8: [1529, 1548, 1550, 704, 1551, 1565, 1566],
  // NBA (incl. preseason / playoffs): the same stats.
  4: [1250, 1269, 1271, 622, 1272, 1286, 1287], 23: [1250, 1269, 1271, 622, 1272, 1286, 1287], 24: [1250, 1269, 1271, 622, 1272, 1286, 1287],
};

/**
 * A stat from one player's box-score rows; null when a row it needs is missing (an empty
 * or missing row is not a zero — the grade stays pending).
 */
export function boxStat(rows: BoxRow[], stat: PropStat): number | null {
  const get = (name: string, category?: string) => {
    const r = rows.find((x) => x.name === name && (!category || x.category === category));
    if (!r) return null;
    const n = Number(String(r.value).split('-')[0]);
    return Number.isFinite(n) ? n : null;
  };
  const sum = (...xs: (number | null)[]) => (xs.some((x) => x === null) ? null : xs.reduce<number>((a, b) => a + (b as number), 0));
  const threes = () => get('threePointFieldGoalsMade') ?? get('threePointFieldGoalsMade-threePointFieldGoalsAttempted');
  switch (stat) {
    case 'hits': return get('hits', 'batting');
    case 'runs': return get('runs', 'batting');
    case 'rbis': return get('RBIs', 'batting');
    case 'hits+runs+rbis': return sum(get('hits', 'batting'), get('runs', 'batting'), get('RBIs', 'batting'));
    case 'total bases': return get('totalBases', 'batting');
    case 'strikeouts': return get('strikeouts', 'pitching');
    case 'points': return get('points');
    case 'rebounds': return get('rebounds');
    case 'assists': return get('assists');
    case 'threes': return threes();
    case 'pts+reb+ast': return sum(get('points'), get('rebounds'), get('assists'));
    case 'pts+reb': return sum(get('points'), get('rebounds'));
    case 'pts+ast': return sum(get('points'), get('assists'));
    case 'reb+ast': return sum(get('rebounds'), get('assists'));
    case 'blocks': return get('blocks');
    case 'steals': return get('steals');
    case 'turnovers': return get('turnovers');
    default: return null;
  }
}

// ---- settling -----------------------------------------------------------------------------

export type Settled = 'won' | 'lost' | 'push';

/** Settle a final stat: over / under at the line (push on the number), atLeast N (no push). */
export function settleProp(op: Op, value: number, line: number): Settled {
  if (op === 'atLeast') return value >= line ? 'won' : 'lost';
  const diff = op === 'over' ? value - line : line - value;
  return diff > 0 ? 'won' : diff < 0 ? 'lost' : 'push';
}
