/**
 * Row shapes exactly as PostgREST returns them for the bet-content queries in
 * live/bets.ts (column lists there must match these). Schema: supabase/migrations
 * 20261009170000_init.sql. `numeric` columns arrive as JSON numbers from PostgREST,
 * but are typed `number | string` so a recorded snapshot or a different client
 * can't silently break the mappers (see `num` in bets.ts).
 */

export type Numeric = number | string;

export interface HandicapperRefRow {
  id: string;
  slug: string;
  name: string;
}

export interface EpisodeRow {
  id: string;
  handicapper_id: string;
  external_id: string;
  title: string;
  video_url: string;
  started_at: string;
  duration_sec: number | null;
}

export interface LegRow {
  id: string;
  position: number;
  sport: 'NFL' | 'NCAAF' | 'MLB' | 'NBA' | 'NHL';
  /** Null when the show named only the other team (the engine no longer stores "Unknown"). */
  away: string | null;
  home: string | null;
  away_abbr: string | null;
  home_abbr: string | null;
  starts_at: string;
  selection: string;
  stated_line: Numeric | null;
  result: BetResultRow;
}

export interface ReasonRow {
  position: number;
  text: string;
  t_seconds: number | null;
}

export type BetResultRow = 'pending' | 'won' | 'lost' | 'push' | 'void';

export interface IdeaRow {
  id: string;
  handicapper_id: string;
  moment_id: string;
  attribution: 'own' | 'guest' | 'lean';
  guest_name: string | null;
  guest_handicapper_id: string | null;
  bet_type: 'spread' | 'moneyline' | 'total' | 'player_prop' | 'anytime_td' | 'teaser' | 'parlay';
  teaser_points: Numeric | null;
  stated_price: number | null;
  match_status: 'matched' | 'ambiguous' | 'unmatched';
  market_label: string | null;
  review_status: 'needs_review' | 'confirmed' | 'rejected';
  extraction_confidence: Numeric | null;
  result: BetResultRow;
  graded_at: string | null;
  tails: number;
  fades: number;
  comments: number;
  created_at: string;
  bet_legs: LegRow[] | null;
  idea_reasons: ReasonRow[] | null;
}

export interface MomentRow {
  id: string;
  handicapper_id: string;
  source_kind: 'youtube' | 'x' | 'discord';
  episode_id: string | null;
  t_seconds: number | null;
  post_url: string | null;
  /** Discord: where it was posted, e.g. "#🏈-nfl-picks". Absent in review_queue rows. */
  source_label?: string | null;
  posted_at: string;
  text: string;
  bet_ideas: IdeaRow[] | null;
}

/** A row of the `current_lines` view or of `line_snapshots` (same columns). */
export interface LineRow {
  idea_id: string;
  leg_id: string | null;
  book: string;
  line: Numeric | null;
  price: number;
  link_depth: 'slip' | 'event' | 'none';
  link_url: string | null;
  captured_at: string;
}

/** The viewer's own take (only fetched when a viewer id is known). */
export interface MyTakeRow {
  idea_id: string;
  action: 'tail' | 'fade' | null;
}

/** Everything one bets query returns, before mapping. Recorded snapshots use this shape. */
export interface RawBets {
  handicappers: HandicapperRefRow[];
  moments: MomentRow[];
  episodes: EpisodeRow[];
  /** current_lines rows for single-leg ideas. */
  currentLines: LineRow[];
  /** line_snapshots rows for multi-leg ideas (teasers, parlays), newest first. */
  legSnapshots: LineRow[];
  myTakes: MyTakeRow[];
}
