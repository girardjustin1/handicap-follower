/**
 * How far along each screen is, and whether what it shows is real. Keyed by
 * the screen file in src/screens. The Screen tracker (Overview) reads this
 * plus every screen story and the prototype manifest; the sync test fails if a
 * screen file has no entry here.
 *
 * Statuses, least to most done:
 *   Concept       an exploration in Explorations/, not in the app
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

/** Signed in for real (hosted app with keys): Supabase. Demo and Storybook: the Oct 8 fixtures. */
const REAL_BETS = 'Signed in: every confirmed bet from Supabase (moments, quotes, timestamps, TheRundown prices, grades), and real votes, takes, comments and reactions. Demo and Storybook: the Oct 8 fixtures with sample prices and people.';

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
  GameScreen: { status: 'Live data', real: 'mixed', data: 'Real games the engine polls (pnpm live-games → Supabase games / game_plays, followed by Realtime): score, status, clock, quarter scores, play-by-play (football) and every followed bet tracked live. Saved TheRundown games (TB @ DAL, BAL @ ATL) keep their fixtures and DraftKings spread history. A real game with no row yet: teams, kickoff and graded bets only.' },
  FeedScreen: { status: 'Live data', real: 'real', data: `${REAL_BETS} Newest show first. The live-show replay is demo only.` },
  BetIdeaScreen: { status: 'Live data', real: 'real', data: `${REAL_BETS} Teasers show each leg’s price (books store no combined one). A parlay is one card, leg by leg: status per leg (graded, or live from the games feed), each leg’s price per book and the legs multiplied, always labelled as an estimate. Counts update over Realtime. Tail / Fade lock at kickoff (the database refuses late votes too). A pick posted on X shows “Posted on X” linking to the post instead of a video timestamp; one captured from Discord (ROAR Capture on the owner’s Mac) shows the Discord mark and “Posted in #channel”, with no link.` },
  ThreadScreen: { status: 'Live data', real: 'real', data: 'Signed in: real replies and reactions on takes and show moments (Supabase). A shared take link opens cold (private votes only for their author; takes on unconfirmed bets say not available). Demo and Storybook: sample comments. On an X post: the X mark and a link to the post. On a Discord message: the Discord mark and its channel (no link).' },
  SearchScreen: { status: 'Live data', real: 'mixed', data: 'Signed in: real handicappers and confirmed bets; People lists only members whose takes you’ve loaded (no people search yet). Demo: fixtures.' },
  BoardScreen: { status: 'Live data', real: 'real', data: `${REAL_BETS} Games come from the bets’ legs: upcoming first, then earlier games with grades. Live score / final chips from the engine’s games rows. My bets: the bets you tailed and how they graded.` },
  ProfileScreen: { status: 'Live data', real: 'real', data: 'Signed in: real posts, bets and The record (won-lost-push from the grader), follower counts from Supabase. Bets a handicapper made as a guest on someone else’s show are on their profile and record, labelled with the show and a link to the moment. On the show (handicappers without a show of their own): every time they are on air or mentioned, from handicapper_appearances (pnpm appearances scans the captions), with the quote and a link into the video. Photos and banners are bundled brand assets. Demo: fixtures (Ken Barkley’s three real mentions; his guest pick is a sample, Storybook only).' },
  InboxScreen: { status: 'Live data', real: 'real', data: 'Signed in: your rows in the notifications table, written by the engine’s pnpm notify — new calls from handicappers you follow, final whistles and line moves on bets you tailed, The Daily ROAR, and @mentions (written by a database trigger on takes and replies; tapping one opens the thread). New ones arrive over Realtime with a toast; tap marks read, Mark all read clears the 🔔 dot. Demo and Storybook: sample alerts. Opened from the 🔔.' },
  SavedScreen: { status: 'Live data', real: 'real', data: 'Signed in: everything follows your account — bets, moments and games in the Supabase saves table (saves made on this device before are moved up once), handicappers in favorites. Real games without a score page can be hearted too. Demo: on this device; Storybook: in memory.' },
  AccountScreen: { status: 'Live data', real: 'real', data: 'Name, photo and @handle are your real Clerk + Supabase account in the hosted app; Storybook and the demo use a sample account.' },
  PersonalInfoScreen: { status: 'Live data', real: 'real', data: 'Name (Clerk), @handle (Supabase, availability-checked), 21+ flag (never the birthday), and real phone/email adds and removes with Clerk codes.' },
  SecurityScreen: { status: 'Live data', real: 'real', data: 'The app PIN (the same verify_pin / set_pin the unlock screen uses), the Security lock switch (saved; off skips the unlock screen), and real Clerk sessions with sign-out.' },
  FavoritesScreen: { status: 'Live data', real: 'real', data: 'Saved in the Supabase favorites table, private to you. Same list as the ♥ on a handicapper and Saved › Handicappers.' },
  ReviewScreen: { status: 'Live data', real: 'real', data: 'Owner only. The needs_review bet ideas from Supabase (review_queue RPC, admins only); Confirm, Fix and Reject write bet_ideas and an audit row in review_log. Storybook and the demo use five sample ideas in memory.' },
  FeedbackScreen: { status: 'Live data', real: 'real', data: 'Owner only. Every note from the Feedback sheet (Supabase feedback table; RLS lets only admins read it), with who, which screen and which build. Storybook and the demo use four sample notes.' },
  NotificationsScreen: { status: 'Live data', real: 'real', data: 'Real Web Push in the hosted app: this device’s subscription in push_subscriptions, the five switches in profile_settings (Mentions included), sent by the engine (pnpm push). iPhone needs ROAR on the Home Screen. “Send me a test” shows a sample alert from this device. Storybook and the demo: in memory.' },
  PrivacyScreen: { status: 'Live data', real: 'mixed', data: 'Both switches are saved to your account (profile_settings). People search and fan profiles aren’t live yet, so nothing enforces them so far.' },
};

/** Everything under Explorations/ (design explorations). */
export const CONCEPT_STATUS: ScreenStatus = { status: 'Concept', real: 'sample', data: 'Design exploration. Moves to Screens and the prototype once approved.' };
