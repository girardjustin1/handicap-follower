/**
 * How the screens connect, read off App.tsx: each edge is a navigation the
 * prototype actually performs, named by the screen prop that triggers it
 * (`via`). The sync test checks every screen file is a node here and every
 * `via` still appears in App.tsx, so a new screen or a removed link shows up.
 */
export interface FlowNode {
  id: string;
  label: string;
  /** Screen file in src/screens (null for overlays). */
  file: string | null;
  /** Story to open when the node is clicked: [title, export name]. */
  story: [string, string];
  x: number;
  y: number;
}

export interface FlowEdge {
  from: string;
  to: string;
  /** The prop in App.tsx that performs this navigation. */
  via: string;
  /** Short note shown in the table. */
  note?: string;
  /** Part of a main journey (drawn bold in the diagram). */
  main?: boolean;
  /** Listed in the table but not drawn (it would cross the whole map). */
  tableOnly?: boolean;
}

const AUTH = 'Screens/Login & sign-up/Login & sign-up';

export const NODES: FlowNode[] = [
  { id: 'welcome', label: 'Welcome', file: 'AuthScreens', story: [AUTH, 'AuthSplash'], x: 90, y: 70 },
  { id: 'login', label: 'Log in', file: 'AuthScreens', story: [AUTH, 'AuthLogin'], x: 290, y: 30 },
  { id: 'signup', label: 'Sign up', file: 'AuthScreens', story: [AUTH, 'AuthSignup'], x: 290, y: 110 },
  { id: 'verify', label: 'Code', file: 'AuthScreens', story: [AUTH, 'AuthVerify'], x: 490, y: 70 },
  { id: 'onboard', label: 'Pick who to follow', file: 'AuthScreens', story: [AUTH, 'AuthOnboard'], x: 700, y: 110 },

  { id: 'feed', label: 'Feed', file: 'FeedScreen', story: ['Screens/Feed/Feed', 'FeedFollowing'], x: 110, y: 270 },
  { id: 'board', label: 'Board', file: 'BoardScreen', story: ['Screens/Board/Board', 'Board'], x: 310, y: 270 },
  { id: 'cappers', label: 'Cappers', file: 'CappersScreen', story: ['Screens/Cappers/Cappers', 'Cappers'], x: 510, y: 270 },
  { id: 'inbox', label: 'Inbox', file: 'InboxScreen', story: ['Screens/Inbox/Inbox', 'Inbox'], x: 710, y: 270 },
  { id: 'bets', label: 'My Bets', file: 'MyBetsScreen', story: ['Screens/My Bets/My Bets', 'MyBets'], x: 900, y: 270 },

  { id: 'search', label: 'Search', file: 'SearchScreen', story: ['Screens/Feed/Search', 'Search'], x: 110, y: 410 },
  { id: 'game', label: 'Game', file: 'GameScreen', story: ['Screens/Board/Game', 'GamePregame'], x: 230, y: 550 },
  { id: 'profile', label: 'Profile', file: 'ProfileScreen', story: ['Screens/Cappers/Profile', 'ProfileTop'], x: 650, y: 410 },

  { id: 'thread', label: 'Comments', file: 'ThreadScreen', story: ['Screens/Feed/Comments', 'ThreadTake'], x: 420, y: 550 },
  { id: 'idea', label: 'Bet idea', file: 'BetIdeaScreen', story: ['Screens/Feed/Bet idea', 'IdeaNotVoted'], x: 420, y: 410 },
  { id: 'account', label: 'Account', file: 'AccountScreen', story: ['Screens/Account/Account', 'Initials'], x: 900, y: 410 },
  { id: 'personal', label: 'Personal info', file: 'PersonalInfoScreen', story: ['Screens/Account/Personal information', 'BothContacts'], x: 170, y: 700 },
  { id: 'security', label: 'Security', file: 'SecurityScreen', story: ['Screens/Account/Security', 'LockOn'], x: 980, y: 550 },
  { id: 'pin', label: 'Change PIN', file: 'SecurityScreen', story: ['Screens/Account/Security', 'PinCurrent'], x: 1060, y: 660 },
  { id: 'favorites', label: 'Favorites', file: 'FavoritesScreen', story: ['Screens/Account/Favorites', 'Empty'], x: 820, y: 660 },
  { id: 'privacy', label: 'Privacy', file: 'PrivacyScreen', story: ['Screens/Account/Privacy', 'Defaults'], x: 940, y: 730 },
  { id: 'handoff', label: 'Book hand-off', file: null, story: ['App chrome/Nav, bars & overlays', 'HandoffSlip'], x: 620, y: 550 },
];

export const EDGES: FlowEdge[] = [
  { from: 'welcome', to: 'login', via: 'onLogin', main: true },
  { from: 'welcome', to: 'signup', via: 'onCreate', main: true },
  { from: 'login', to: 'signup', via: 'onSwitch', note: 'switch between log in and sign up' },
  { from: 'login', to: 'verify', via: 'onSubmit', main: true },
  { from: 'signup', to: 'verify', via: 'onSubmit', main: true },
  { from: 'verify', to: 'onboard', via: 'onSubmit', note: 'new accounts', main: true },
  { from: 'verify', to: 'feed', via: 'onSubmit', note: 'log in: back where the link pointed (Feed by default)', main: true },
  { from: 'onboard', to: 'feed', via: 'onDone', main: true },

  { from: 'feed', to: 'idea', via: 'onOpenIdea', main: true },
  { from: 'feed', to: 'thread', via: 'onOpenThread', note: 'a take or a moment' },
  { from: 'feed', to: 'profile', via: 'onOpenHandicapper' },
  { from: 'feed', to: 'search', via: 'onSearch', main: true },
  { from: 'search', to: 'profile', via: 'onOpenHandicapper', main: true },
  { from: 'search', to: 'idea', via: 'onOpenIdea' },

  { from: 'board', to: 'game', via: 'onOpenGame', main: true },
  { from: 'board', to: 'idea', via: 'onOpenIdea' },
  { from: 'game', to: 'idea', via: 'onOpenIdea', main: true },
  { from: 'game', to: 'game', via: 'onWatchReplay', note: 'final → replay it play by play', tableOnly: true },

  { from: 'cappers', to: 'profile', via: 'onOpen', main: true },
  { from: 'profile', to: 'idea', via: 'onOpenIdea' },

  { from: 'inbox', to: 'idea', via: 'onOpen', note: 'alerts about a bet', main: true },
  { from: 'inbox', to: 'profile', via: 'onOpen', note: 'alerts about a handicapper' },

  { from: 'bets', to: 'idea', via: 'onOpenIdea' },
  { from: 'bets', to: 'profile', via: 'onOpenHandicapper' },
  { from: 'bets', to: 'welcome', via: 'onSignOut', note: 'sign out', tableOnly: true },

  { from: 'idea', to: 'thread', via: 'onOpenTake', main: true },
  { from: 'idea', to: 'profile', via: 'onOpenAuthor' },
  { from: 'idea', to: 'game', via: 'onOpenGame' },
  { from: 'idea', to: 'handoff', via: 'BookHandoffContext', note: 'tap a book button', main: true },
  { from: 'thread', to: 'idea', via: 'onOpenIdea' },

  { from: 'bets', to: 'account', via: 'MenuContext', note: 'the ☰ button on every tab’s top bar', main: true },
  { from: 'account', to: 'personal', via: 'onOpenPersonal', note: 'also Edit profile and the @handle pill', main: true },
  { from: 'account', to: 'security', via: 'onOpenSecurity', main: true },
  { from: 'security', to: 'pin', via: 'onChangePin', note: 'Change (or Create) PIN' },
  { from: 'account', to: 'favorites', via: 'onOpenFavorites' },
  { from: 'account', to: 'privacy', via: 'onOpenPrivacy' },
  { from: 'account', to: 'welcome', via: 'onSignOut', note: 'Sign out', tableOnly: true },
];

/** The five tabs share the bottom nav (`onNavigate`); drawn as one bar, not as edges. */
export const TAB_IDS = ['feed', 'board', 'cappers', 'inbox', 'bets'];
