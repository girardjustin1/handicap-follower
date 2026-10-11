/**
 * The one list of prototype screens. The prototype's "Jump to" panel, the
 * Storybook "Prototype" stories, and the sync test all read from here — add a
 * screen here and the test tells you what else needs updating.
 */
import type { AuthStep, Route } from './router';
import { ideaTitle } from '../domain/derive';
import * as fx from '../fixtures';

export interface ScreenEntry {
  /** Stable id; also the Prototype story export name. */
  id: string;
  label: string;
  route: Route;
  /** The screen component file in src/screens. */
  file: string;
  /** Export name of its story in src/screens/<file>.stories.tsx. */
  story: string;
}

/** Storybook title of Prototype.stories.tsx (the sync test checks they match). */
export const PROTOTYPE_TITLE = 'Prototype/Open on a screen';

export const SCREENS: ScreenEntry[] = [
  { id: 'Feed', label: 'Feed', route: { name: 'tab', tab: 'feed' }, file: 'FeedScreen', story: 'FeedFollowing' },
  { id: 'BetIdea', label: 'Bet idea · Ravens +3.5', route: { name: 'idea', id: 'i-ravens' }, file: 'BetIdeaScreen', story: 'IdeaNotVoted' },
  { id: 'BetIdeaTeaser', label: 'Bet idea · Teaser', route: { name: 'idea', id: 'i-teaser' }, file: 'BetIdeaScreen', story: 'IdeaTeaser' },
  { id: 'BetIdeaX', label: 'Bet idea · posted on X', route: { name: 'idea', id: 'i-femi' }, file: 'BetIdeaScreen', story: 'IdeaFromX' },
  { id: 'BetIdeaParlay', label: 'Bet idea · Parlay', route: { name: 'idea', id: 'af04fcbc-eb2c-4390-b12b-76e60e0975cc' }, file: 'BetIdeaScreen', story: 'IdeaParlay' },
  { id: 'BetIdeaDiscord', label: 'Bet idea · posted in Discord', route: { name: 'idea', id: 'i-cody' }, file: 'BetIdeaScreen', story: 'IdeaFromDiscord' },
  { id: 'Profile', label: 'Profile · Nick Kostos', route: { name: 'capper', id: 'kostos' }, file: 'ProfileScreen', story: 'ProfileTop' },
  { id: 'ProfileKen', label: 'Profile · Ken Barkley (On the show)', route: { name: 'capper', id: 'kenbarkley' }, file: 'ProfileScreen', story: 'ProfileKenTop' },
  { id: 'ProfileCowherd', label: 'Profile · Colin Cowherd', route: { name: 'capper', id: 'cowherd' }, file: 'ProfileScreen', story: 'ProfileCowherd' },
  { id: 'Board', label: 'Board', route: { name: 'tab', tab: 'board' }, file: 'BoardScreen', story: 'Board' },
  { id: 'GameLive', label: 'Game · TB @ DAL live (replay)', route: { name: 'game', id: 'tb-dal-2026-10-08', live: true }, file: 'GameScreen', story: 'GameLive' },
  { id: 'GameFinal', label: 'Game · TB @ DAL final', route: { name: 'game', id: 'tb-dal-2026-10-08' }, file: 'GameScreen', story: 'GameFinal' },
  { id: 'GamePregame', label: 'Game · BAL @ ATL pre-game', route: { name: 'game', id: 'bal-atl-2026-10-11' }, file: 'GameScreen', story: 'GamePregame' },
  { id: 'Cappers', label: 'Cappers', route: { name: 'tab', tab: 'cappers' }, file: 'CappersScreen', story: 'Cappers' },
  { id: 'Saved', label: 'Account · Saved', route: { name: 'saved' }, file: 'SavedScreen', story: 'Empty' },
  { id: 'Inbox', label: 'Inbox (🔔)', route: { name: 'inbox' }, file: 'InboxScreen', story: 'Inbox' },
  { id: 'MyBets', label: 'Board · My bets', route: { name: 'bets' }, file: 'BoardScreen', story: 'BoardMyBets' },
  { id: 'Account', label: 'Account', route: { name: 'account' }, file: 'AccountScreen', story: 'Initials' },
  { id: 'PersonalInfo', label: 'Account · Personal information', route: { name: 'account', page: 'personal' }, file: 'PersonalInfoScreen', story: 'BothContacts' },
  { id: 'Security', label: 'Account · Security', route: { name: 'account', page: 'security' }, file: 'SecurityScreen', story: 'LockOn' },
  { id: 'ChangePin', label: 'Account · Change PIN', route: { name: 'account', page: 'pin' }, file: 'SecurityScreen', story: 'PinCurrent' },
  { id: 'Favorites', label: 'Account · Favorites', route: { name: 'account', page: 'favorites' }, file: 'FavoritesScreen', story: 'Empty' },
  { id: 'Privacy', label: 'Account · Privacy', route: { name: 'account', page: 'privacy' }, file: 'PrivacyScreen', story: 'Defaults' },
  { id: 'Notifications', label: 'Account · Notifications', route: { name: 'account', page: 'notifications' }, file: 'NotificationsScreen', story: 'Off' },
  { id: 'Review', label: 'Account · Review queue (owner)', route: { name: 'review' }, file: 'ReviewScreen', story: 'Idea' },
  { id: 'FeedbackList', label: 'Account · Feedback (owner)', route: { name: 'feedback' }, file: 'FeedbackScreen', story: 'List' },
  { id: 'ThreadTake', label: 'Comments · Sam’s take', route: { name: 'thread', kind: 'take', id: 't-sam' }, file: 'ThreadScreen', story: 'ThreadTake' },
  { id: 'ThreadMoment', label: 'Comments · Nick’s props', route: { name: 'thread', kind: 'moment', id: 'm-props' }, file: 'ThreadScreen', story: 'ThreadMoment' },
  { id: 'ThreadX', label: 'Comments · Femi’s X post', route: { name: 'thread', kind: 'moment', id: 'm-femi' }, file: 'ThreadScreen', story: 'ThreadXPost' },
  { id: 'Search', label: 'Search', route: { name: 'search' }, file: 'SearchScreen', story: 'Search' },
  { id: 'Welcome', label: 'Login · Welcome', route: { name: 'auth', step: 'welcome' }, file: 'SplashScreen', story: 'Splash' },
  { id: 'Start', label: 'Login · Phone or email', route: { name: 'auth', step: 'start' }, file: 'EnterInfoScreen', story: 'Phone' },
  { id: 'Code', label: 'Login · Code', route: { name: 'auth', step: 'code' }, file: 'CodeScreen', story: 'Empty' },
  { id: 'Name', label: 'Sign up · Name', route: { name: 'auth', step: 'name' }, file: 'NameScreen', story: 'Empty' },
  { id: 'Birthday', label: 'Sign up · Birthday', route: { name: 'auth', step: 'birthday' }, file: 'BirthdayScreen', story: 'Empty' },
  { id: 'Under21', label: 'Sign up · Under 21', route: { name: 'auth', step: 'under21' }, file: 'BirthdayScreen', story: 'UnderTwentyOne' },
  { id: 'Handle', label: 'Sign up · @handle', route: { name: 'auth', step: 'handle' }, file: 'HandleScreen', story: 'Empty' },
  { id: 'PinCreate', label: 'Sign up · Create PIN', route: { name: 'auth', step: 'pin' }, file: 'PinScreens', story: 'CreateEmpty' },
  { id: 'Unlock', label: 'Unlock · Enter PIN', route: { name: 'auth', step: 'unlock' }, file: 'PinScreens', story: 'UnlockEmpty' },
  { id: 'Onboard', label: 'Sign up · Pick who to follow', route: { name: 'auth', step: 'onboard' }, file: 'OnboardScreens', story: 'PickWhoToFollow' },
];

const TAB_LABEL = { feed: 'Feed', board: 'Board', cappers: 'Cappers' } as const;
const ACCOUNT_LABEL = { home: 'Account', personal: 'Account · Personal information', security: 'Account · Security', pin: 'Account · Change PIN', favorites: 'Account · Favorites', privacy: 'Account · Privacy', notifications: 'Account · Notifications' } as const;
const AUTH_LABEL: Record<AuthStep, string> = {
  welcome: 'Login · Welcome',
  start: 'Login · Phone or email',
  code: 'Login · Code',
  name: 'Sign up · Name',
  birthday: 'Sign up · Birthday',
  under21: 'Sign up · Under 21',
  handle: 'Sign up · @handle',
  pin: 'PIN · Create',
  unlock: 'PIN · Unlock',
  onboard: 'Sign up · Pick who to follow',
};

/** Human label for any route — used in feedback notes. */
export function routeLabel(r: Route): string {
  if (r.name === 'tab') return TAB_LABEL[r.tab];
  if (r.name === 'idea') {
    const i = fx.ideas.find((x) => x.id === r.id);
    return i ? `Bet idea · ${ideaTitle(i)}` : 'Bet idea';
  }
  if (r.name === 'capper') {
    const h = fx.handicappers.find((x) => x.id === r.id);
    return h ? `Profile · ${h.name}` : 'Profile';
  }
  if (r.name === 'thread') return 'Comments';
  if (r.name === 'game') {
    const f = fx.gameFeeds[r.id];
    return f ? `Game · ${f.away.abbr} @ ${f.home.abbr}${r.live ? ' live' : ''}` : 'Game';
  }
  if (r.name === 'account') return ACCOUNT_LABEL[r.page ?? 'home'];
  if (r.name === 'search') return 'Search';
  if (r.name === 'review') return 'Review queue';
  if (r.name === 'feedback') return 'Feedback (owner)';
  if (r.name === 'saved') return 'Saved';
  if (r.name === 'bets') return 'Board · My bets';
  if (r.name === 'inbox') return 'Inbox';
  return AUTH_LABEL[r.step];
}
