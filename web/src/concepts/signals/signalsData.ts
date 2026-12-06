/**
 * SAMPLE data for the Signals concept (Explorations/Signals). The quotes in s1–s5 are real lines
 * from the shows' transcripts (Oct 2026); s6 and s7 are written for the design. The games,
 * times and every line move are invented. In the real feature the engine would extract the signal and compute the line move
 * from stored line snapshots; nothing here is a real price.
 */
export type SignalKind = 'injury' | 'starter' | 'weather' | 'avoided' | 'fade' | 'public';

export const KIND_LABEL: Record<SignalKind, string> = {
  injury: 'Injury',
  starter: 'Starter change',
  weather: 'Weather',
  avoided: 'Avoided',
  fade: 'Fade spot',
  public: 'Public money',
};

export interface LineSince {
  /** What the line was when it was said, and what it is now ("BAL +3" → "BAL +6.5"). */
  from: string;
  to: string;
  /** Points moved (0 = not yet). */
  moved: number;
  /** "toward CIN" — which way it went. */
  toward?: string;
}

export interface Signal {
  id: string;
  kind: SignalKind;
  /** One line: what happened. */
  headline: string;
  /** The words on air or in the post. */
  quote: string;
  /** Who said it (handicapper ids). Several for "avoided". */
  by: string[];
  /** When it was said (ISO). */
  saidAt: string;
  game: { away: string; home: string; awayAbbr: string; homeAbbr: string; sport: 'NFL' | 'NCAAF' | 'NBA'; startsAt: string };
  /** The spread since it was said (null: no line to compare, e.g. avoided games). */
  line: LineSince | null;
  /** Markets the signal points at — leads to research, not picks. */
  lookAt: string[];
}

export const SIGNALS_NOW = Date.parse('2026-10-18T14:30:00Z'); // Sun 10:30 AM ET

const sun1pm = '2026-10-18T17:00:00Z';
const sun425 = '2026-10-18T20:25:00Z';
const sat = '2026-10-17T16:00:00Z';

export const SIGNALS: Signal[] = [
  {
    id: 's1', kind: 'starter',
    headline: 'Lamar Jackson ruled out: Tyler Huntley starts',
    quote: 'The big injury news with this game of course Lamar Jackson, who was ruled out on Friday by head coach… So no Lamar Jackson, it\'ll be Tyler Huntley starting at quarterback.',
    by: ['kostos'], saidAt: '2026-10-18T13:42:00Z',
    game: { away: 'Baltimore Ravens', home: 'Cincinnati Bengals', awayAbbr: 'BAL', homeAbbr: 'CIN', sport: 'NFL', startsAt: sun1pm },
    line: { from: 'BAL +1.5', to: 'BAL +4.5', moved: 3, toward: 'CIN' },
    lookAt: ['Tyler Huntley passing yards', 'Ravens team total', 'Derrick Henry rushing yards'],
  },
  {
    id: 's2', kind: 'injury',
    headline: 'Ja\'Marr Chase and Tee Higgins both questionable',
    quote: 'Ja\'Marr Chase and Tee Higgins both listed as questionable on the final injury report. We\'ll find out for sure in about 2 minutes of real time…',
    by: ['kostos'], saidAt: '2026-10-18T13:55:00Z',
    game: { away: 'Cincinnati Bengals', home: 'Miami Dolphins', awayAbbr: 'CIN', homeAbbr: 'MIA', sport: 'NFL', startsAt: sun1pm },
    line: { from: 'MIA -2.5', to: 'MIA -2.5', moved: 0 },
    lookAt: ['Andrei Iosivas receiving yards', 'Bengals team total', 'Joe Burrow passing yards'],
  },
  {
    id: 's3', kind: 'injury',
    headline: 'Denver without Pat Bryant and Jonah Coleman; Riley Moss questionable',
    quote: 'No Pat Bryant, no Jonah Coleman, and Riley Moss is questionable.',
    by: ['holdthephone'], saidAt: '2026-10-18T12:10:00Z',
    game: { away: 'Denver Broncos', home: 'Los Angeles Chargers', awayAbbr: 'DEN', homeAbbr: 'LAC', sport: 'NFL', startsAt: sun425 },
    line: { from: 'LAC -3', to: 'LAC -3.5', moved: 0.5, toward: 'LAC' },
    lookAt: ['Chargers WR receiving yards', 'Broncos team total'],
  },
  {
    id: 's4', kind: 'avoided',
    headline: '3 cappers passed on Titans @ Ravens',
    quote: 'Tennessee at the Ravens, over/under 43 and a half. I\'m not betting it. Are you? … I have no pick here, but I definitely will live wager.',
    by: ['allin', 'kostos', 'holdthephone'], saidAt: '2026-10-18T13:20:00Z',
    game: { away: 'Tennessee Titans', home: 'Baltimore Ravens', awayAbbr: 'TEN', homeAbbr: 'BAL', sport: 'NFL', startsAt: sun1pm },
    line: null,
    lookAt: ['Live lines after the 1st quarter'],
  },
  {
    id: 's5', kind: 'public',
    headline: '85% of the public on Florida',
    quote: 'I like… 85% of the public is on the Florida Gators now. They have jumped on that bandwagon.',
    by: ['kostos'], saidAt: '2026-10-16T14:05:00Z',
    game: { away: 'Florida Gators', home: 'Missouri Tigers', awayAbbr: 'FLA', homeAbbr: 'MIZZ', sport: 'NCAAF', startsAt: sat },
    line: { from: 'FLA -2.5', to: 'FLA -4', moved: 1.5, toward: 'FLA' },
    lookAt: ['Missouri +4', 'Missouri moneyline'],
  },
  {
    id: 's6', kind: 'fade',
    headline: 'Letdown spot: Bills after the big win',
    quote: 'This is a letdown spot. They just had the emotional win, everybody\'s overreacting, and now it\'s a road game at 1 o\'clock.',
    by: ['holdthephone'], saidAt: '2026-10-18T12:40:00Z',
    game: { away: 'Buffalo Bills', home: 'New England Patriots', awayAbbr: 'BUF', homeAbbr: 'NE', sport: 'NFL', startsAt: sun1pm },
    line: { from: 'BUF -6.5', to: 'BUF -7', moved: 0.5, toward: 'BUF' },
    lookAt: ['Patriots +7', 'Bills 1st-half spread'],
  },
  {
    id: 's7', kind: 'weather',
    headline: 'Wind in Chicago: 20+ mph gusts',
    quote: 'Wind is going to be a factor in Chicago, gusts over 20 miles an hour. I\'m staying away from the kickers.',
    by: ['drewdinsick'], saidAt: '2026-10-18T11:30:00Z',
    game: { away: 'Detroit Lions', home: 'Chicago Bears', awayAbbr: 'DET', homeAbbr: 'CHI', sport: 'NFL', startsAt: sun1pm },
    line: { from: 'Total 48.5', to: 'Total 46', moved: 2.5, toward: 'the under' },
    lookAt: ['Game total', 'Kicker points'],
  },
];

/** Leans: "I like it but I'm not betting it" calls, graded like picks. SAMPLE records. */
export const LEAN_RECORDS: Record<string, { picks: [number, number]; leans: [number, number] }> = {
  kostos: { picks: [46, 101], leans: [21, 14] },
  holdthephone: { picks: [68, 90], leans: [9, 12] },
  allin: { picks: [20, 13], leans: [6, 6] },
};
