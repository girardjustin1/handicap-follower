/**
 * Contract between the engine and the app. The engine turns transcripts and
 * posts into these shapes; the app renders them. Fixtures mirror them.
 */

export type Sport = 'NFL' | 'NCAAF' | 'MLB' | 'NBA' | 'WNBA' | 'NHL';

export type BetType = 'spread' | 'moneyline' | 'total' | 'player_prop' | 'anytime_td' | 'teaser' | 'parlay';

export type BookId = 'draftkings' | 'fanduel' | 'betmgm' | 'caesars';

// ---- people ---------------------------------------------------------------

export interface Person {
  id: string;
  name: string;
  handle: string;
  /** Background for the initials avatar. */
  hue: string;
  /** Profile photo or logo. Falls back to initials on `hue`. */
  avatarUrl?: string;
  verified?: boolean;
  kind: 'handicapper' | 'user' | 'engine';
}

export interface Source {
  kind: 'youtube' | 'x';
  label: string;
  url: string;
}

export interface Handicapper extends Person {
  kind: 'handicapper';
  tagline: string;
  bio: string;
  /** Wide header image for the profile page. Falls back to a `hue` gradient. */
  bannerUrl?: string;
  followers: number;
  following: number;
  sources: Source[];
}

// ---- transcript ------------------------------------------------------------

export interface Episode {
  id: string;
  handicapperId: string;
  title: string;
  videoUrl: string;
  /** When the broadcast started — segment times are offsets from here. */
  startedAt: string;
  /** Null until the engine knows it (a live or just-ended broadcast). */
  durationSec: number | null;
}

/** One moment of a show (or one X post, or one Discord message) that the engine surfaced. */
export interface Moment {
  id: string;
  handicapperId: string;
  /** Discord: captured from the owner's notifications (ROAR Capture) — no link to the message is known. */
  source: { kind: 'youtube'; episodeId: string; t: number } | { kind: 'x'; url: string } | { kind: 'discord'; channel: string | null };
  postedAt: string;
  text: string;
  /** Bet ideas the engine pulled from this moment. */
  ideaIds: string[];
  isSample?: boolean;
}

/**
 * A moment a handicapper is on someone's show, or talked about on it (handicapper_appearances,
 * found in the captions by `pnpm appearances`). Links into the video at `t`.
 */
export interface Appearance {
  id: string;
  /** Who appears (slug). */
  handicapperId: string;
  /** The show's episode; its handicapperId is the host. */
  episode: Episode;
  /** Seconds into the video. */
  t: number;
  /** on_air: a guest on that episode. mentioned: talked about. */
  kind: 'on_air' | 'mentioned';
  /** ~240 characters of the captions, from just before the name. */
  quote: string;
}

// ---- bets -------------------------------------------------------------------

export interface Game {
  sport: Sport;
  away: string;
  home: string;
  awayAbbr: string;
  homeAbbr: string;
  startsAt: string;
}

export type LinkDepth = 'slip' | 'event' | 'none';

export interface Line {
  book: BookId;
  line: number | null;
  price: number;
  link: { depth: LinkDepth; url?: string };
}

export interface Leg {
  game: Game;
  selection: string;
  statedLine: number | null;
  /** How this leg graded, when the engine has graded it (real data). Fixtures leave it out. */
  result?: 'pending' | 'won' | 'lost' | 'push';
}

export interface Reason {
  text: string;
  /** Seconds into the episode, when the reason came from a different moment. */
  t?: number;
}

/**
 * What a record or streak needs from a pick (domain/derive insights, domain/streak): a full
 * BetIdea fits, and so does a row of the capper_results view, so records can be built from
 * every published pick without loading every post.
 */
export type PickLike = Pick<BetIdea, 'id' | 'handicapperId' | 'guestId' | 'attribution' | 'result' | 'betType'> & {
  legs: { game: Pick<Game, 'sport' | 'startsAt'> }[];
};

export interface BetIdea {
  id: string;
  handicapperId: string;
  momentId: string;
  /** own = the handicapper's bet; guest = someone on their show; lean = opinion, not a bet. */
  attribution: 'own' | 'guest' | 'lean';
  guestName?: string;
  /** The guest's own handicapper id, when they have a profile. */
  guestId?: string;
  betType: BetType;
  legs: Leg[];
  teaserPoints?: number;
  statedPrice: number | null;
  /** The why, pulled from the transcript. */
  reasons: Reason[];
  /** What TheRundown matched it to. */
  match: { status: 'matched' | 'ambiguous' | 'unmatched'; market?: string };
  lines: Line[];
  /**
   * Multi-leg bets (teasers, parlays): the latest price per book for each leg, in leg
   * order. Books store no combined price, so `lines` is often empty for these.
   */
  legLines?: Line[][];
  linesAreSample?: boolean;
  /** Social layer. */
  tails: number;
  fades: number;
  /** Size of the conversation: takes + replies (sample counts in fixtures). */
  comments: number;
  /** The viewer's own vote, if any. */
  myVote?: 'tail' | 'fade';
  result: 'pending' | 'won' | 'lost' | 'push';
}

// ---- social -----------------------------------------------------------------

/** What a thread hangs off: someone's take on a bet, or a handicapper's transcript moment. */
export type ThreadRef = { kind: 'take' | 'moment'; id: string };

/**
 * A user's public position on a bet idea — "Tailed Ravens +3.5" plus an
 * optional note. Like a post: it can be reacted to and commented on.
 */
export interface Take {
  id: string;
  ideaId: string;
  authorId: string;
  action?: 'tail' | 'fade';
  text?: string;
  postedAt: string;
  reactions: Record<string, number>;
  /** Only the author can see it (a vote with no note). */
  private?: boolean;
}

/** A comment inside a thread. */
export interface Reply {
  id: string;
  parent: ThreadRef;
  authorId: string;
  text: string;
  postedAt: string;
  reactions: Record<string, number>;
}

export type FeedItem =
  | { kind: 'live'; id: string; episodeId: string; listeners: number }
  | { kind: 'moment'; id: string; momentId: string; pinned?: boolean }
  | { kind: 'engine'; id: string; postedAt: string; text: string; ideaId?: string }
  | { kind: 'take'; id: string; takeId: string };

/** Inbox alerts, written by the engine's `pnpm notify` (see engine/src/notify.ts). */
export type NoticeKind = 'new_call' | 'line_moved' | 'result' | 'daily' | 'mention';

export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  postedAt: string;
  ideaId?: string;
  handicapperId?: string;
  /** A mention: the conversation it opens (else the idea). */
  thread?: ThreadRef;
  read?: boolean;
}
