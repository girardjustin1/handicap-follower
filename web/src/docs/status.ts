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
  SplashScreen: { status: 'Live data', real: 'real', data: 'Real Clerk code-only login (email or phone) in the app; Storybook uses demo login.' },
  EnterInfoScreen: { status: 'Live data', real: 'real', data: 'Looks up the email or phone in Clerk to tell log in from sign up.' },
  CodeScreen: { status: 'Live data', real: 'real', data: 'Real Clerk email or text code (test identifiers use 424242).' },
  NameScreen: { status: 'Live data', real: 'real', data: 'Saved to the Clerk user and the Supabase profile.' },
  BirthdayScreen: { status: 'Live data', real: 'real', data: '21+ checked in the app and again in Supabase; stored privately.' },
  HandleScreen: { status: 'Live data', real: 'real', data: 'Availability checked live in Supabase (handle_available).' },
  PinScreens: { status: 'Live data', real: 'real', data: 'PIN stored as a bcrypt hash in Supabase; locks after 5 wrong tries.' },
  OnboardScreens: { status: 'Live data', real: 'real', data: 'Follows saved to Supabase when signed in for real.' },
  CappersScreen: { status: 'Live data', real: 'real', data: 'Handicappers and follows are live from Supabase when signed in for real; fixtures otherwise.' },
  GameScreen: { status: 'In prototype', real: 'mixed', data: 'Real TheRundown games (saved fixtures): score, every play, spread history. Book prices are sample.' },
  FeedScreen: { status: 'In prototype', real: 'mixed', data: SAMPLE_FEED },
  BetIdeaScreen: { status: 'In prototype', real: 'mixed', data: SAMPLE_FEED },
  ThreadScreen: { status: 'In prototype', real: 'sample', data: 'Comments and reactions are sample data.' },
  SearchScreen: { status: 'In prototype', real: 'sample', data: 'Searches the fixture handicappers, bets and users.' },
  BoardScreen: { status: 'In prototype', real: 'mixed', data: `${SAMPLE_FEED} "My bets" (was the My Bets tab): your tails and graded results are sample data.` },
  ProfileScreen: { status: 'In prototype', real: 'mixed', data: 'Nick’s posts and bets are real (Oct 8 episode); Femi’s X post, records and follower counts are sample.' },
  InboxScreen: { status: 'In prototype', real: 'sample', data: 'Alerts are sample data. Opened from the 🔔 in the top bar (no longer a tab).' },
  SavedScreen: { status: 'Live data', real: 'mixed', data: 'Handicappers saved to Supabase (they are your Favorites); bets, moments and games saved on this device until real bets are live.' },
  AccountScreen: { status: 'Live data', real: 'real', data: 'Name, photo and @handle are your real Clerk + Supabase account in the hosted app; Storybook and the demo use a sample account.' },
  PersonalInfoScreen: { status: 'Live data', real: 'real', data: 'Name (Clerk), @handle (Supabase, availability-checked), 21+ flag (never the birthday), and real phone/email adds and removes with Clerk codes.' },
  SecurityScreen: { status: 'Live data', real: 'real', data: 'The app PIN (the same verify_pin / set_pin the unlock screen uses), the Security lock switch (saved; off skips the unlock screen), and real Clerk sessions with sign-out.' },
  FavoritesScreen: { status: 'Live data', real: 'real', data: 'Saved in the Supabase favorites table, private to you. Same list as the ♥ on a handicapper and Saved › Handicappers.' },
  ReviewScreen: { status: 'Live data', real: 'real', data: 'Owner only. The needs_review bet ideas from Supabase (review_queue RPC, admins only); Confirm, Fix and Reject write bet_ideas and an audit row in review_log. Storybook and the demo use five sample ideas in memory.' },
  PrivacyScreen: { status: 'Live data', real: 'mixed', data: 'Both switches are saved to your account (profile_settings). People search and fan profiles aren’t live yet, so nothing enforces them so far.' },
};

/** Everything under Concepts/ (design explorations). */
export const CONCEPT_STATUS: ScreenStatus = { status: 'Concept', real: 'sample', data: 'Design exploration. Moves to Screens and the prototype once approved.' };
