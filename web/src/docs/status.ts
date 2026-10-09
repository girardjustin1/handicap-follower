/**
 * How far along each screen is, and whether what it shows is real. Keyed by
 * the screen file in src/screens. The Screen tracker (Overview) reads this
 * plus every screen story and the prototype manifest; the sync test fails if a
 * screen file has no entry here.
 *
 * Statuses, least to most done:
 *   Concept       an exploration in Concepts/, not in the app
 *   Designed      a screen story exists, but the prototype can't reach it yet
 *   In prototype  reachable in the clickable prototype, on sample/fixture data
 *   Live data     in the prototype and wired to a real service
 */
export const STATUSES = ['Concept', 'Designed', 'In prototype', 'Live data'] as const;
export type Status = (typeof STATUSES)[number];

export interface ScreenStatus {
  status: Status;
  /** What is real and what is sample, in a few words. */
  data: string;
  /** Is the data shown real (true), sample (false), or a mix? */
  real: 'real' | 'sample' | 'mixed';
}

const SAMPLE_FEED = 'Transcript moments and bet ideas are real (Oct 8 episode); users, votes, comments and prices are sample.';

export const SCREEN_STATUS: Record<string, ScreenStatus> = {
  AuthScreens: { status: 'Live data', real: 'real', data: 'Real Clerk login (email, password, emailed code) in the hosted app. Storybook uses demo login.' },
  CappersScreen: { status: 'Live data', real: 'real', data: 'Handicappers and follows are live from Supabase when signed in for real; fixtures otherwise.' },
  GameScreen: { status: 'In prototype', real: 'mixed', data: 'Real TheRundown games (saved fixtures): score, every play, spread history. Book prices are sample.' },
  FeedScreen: { status: 'In prototype', real: 'mixed', data: SAMPLE_FEED },
  BetIdeaScreen: { status: 'In prototype', real: 'mixed', data: SAMPLE_FEED },
  ThreadScreen: { status: 'In prototype', real: 'sample', data: 'Comments and reactions are sample data.' },
  SearchScreen: { status: 'In prototype', real: 'sample', data: 'Searches the fixture handicappers, bets and users.' },
  BoardScreen: { status: 'In prototype', real: 'mixed', data: SAMPLE_FEED },
  ProfileScreen: { status: 'In prototype', real: 'mixed', data: 'Nick’s posts and bets are real (Oct 8 episode); Femi’s X post, records and follower counts are sample.' },
  InboxScreen: { status: 'In prototype', real: 'sample', data: 'Alerts are sample data.' },
  MyBetsScreen: { status: 'In prototype', real: 'sample', data: 'Your tails and graded results are sample data.' },
  AccountScreen: { status: 'Live data', real: 'real', data: 'Name, photo and @handle are your real Clerk + Supabase account in the hosted app; Storybook and the demo use a sample account.' },
  PersonalInfoScreen: { status: 'Live data', real: 'real', data: 'Name (Clerk), @handle (Supabase, availability-checked), 21+ flag (never the birthday), and real phone/email adds and removes with Clerk codes.' },
  SecurityScreen: { status: 'Live data', real: 'real', data: 'PIN check/change through the Supabase PIN functions, the Security lock setting (saved; the app-lock screen comes with passwordless log-in), and real Clerk sessions with sign-out.' },
  FavoritesScreen: { status: 'Live data', real: 'real', data: 'Saved in the Supabase favorites table, private to you. Nothing else in the app reads favorites yet.' },
  PrivacyScreen: { status: 'Live data', real: 'mixed', data: 'Both switches are saved to your account (profile_settings). People search and fan profiles aren’t live yet, so nothing enforces them so far.' },
};

/** Everything under Concepts/ (design explorations). */
export const CONCEPT_STATUS: ScreenStatus = { status: 'Concept', real: 'sample', data: 'Design exploration. Moves to Screens and the prototype once approved.' };
