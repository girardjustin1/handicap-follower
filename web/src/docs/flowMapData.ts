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
  /** A small grey line under the box ("admins only"). */
  note?: string;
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
  /** Drawn along the right-hand gutter and a bus line (the Account tab's pages). */
  bus?: boolean;
}

const AUTH = 'Screens/Login & sign-up';

export const NODES: FlowNode[] = [
  { id: 'welcome', label: 'Welcome', file: 'SplashScreen', story: [`${AUTH}/Splash`, 'Splash'], x: 90, y: 30 },
  { id: 'start', label: 'Email or phone', file: 'EnterInfoScreen', story: [`${AUTH}/Enter info`, 'Phone'], x: 270, y: 30 },
  { id: 'name', label: 'Name', file: 'NameScreen', story: [`${AUTH}/Name`, 'Empty'], x: 270, y: 160 },
  { id: 'birthday', label: 'Birthday (21+)', file: 'BirthdayScreen', story: [`${AUTH}/Birthday`, 'Empty'], x: 445, y: 160 },
  { id: 'handle', label: '@handle', file: 'HandleScreen', story: [`${AUTH}/Handle`, 'Empty'], x: 620, y: 160 },
  { id: 'code', label: 'Code', file: 'CodeScreen', story: [`${AUTH}/Code`, 'Empty'], x: 620, y: 30 },
  { id: 'pin', label: 'Create PIN', file: 'PinScreens', story: [`${AUTH}/PIN`, 'CreateEmpty'], x: 790, y: 95 },
  { id: 'onboard', label: 'Pick who to follow', file: 'OnboardScreens', story: [`${AUTH}/Onboard`, 'PickWhoToFollow'], x: 900, y: 160 },
  { id: 'unlock', label: 'PIN unlock', file: 'PinScreens', story: [`${AUTH}/PIN`, 'UnlockEmpty'], x: 900, y: 30 },

  { id: 'feed', label: 'Feed', file: 'FeedScreen', story: ['Screens/Feed/Feed', 'FeedFollowing'], x: 110, y: 270 },
  { id: 'board', label: 'Board', file: 'BoardScreen', story: ['Screens/Board/Board', 'Board'], x: 310, y: 270 },
  { id: 'cappers', label: 'Cappers', file: 'CappersScreen', story: ['Screens/Cappers/Cappers', 'Cappers'], x: 510, y: 270 },
  { id: 'account', label: 'Account', file: 'AccountScreen', story: ['Screens/Account/Account', 'Initials'], x: 880, y: 270 },

  { id: 'inbox', label: 'Inbox 🔔', file: 'InboxScreen', story: ['Screens/Top bar/Inbox', 'Inbox'], x: 850, y: 410 },
  { id: 'saved', label: 'Saved ♥', file: 'SavedScreen', story: ['Screens/Account/Saved', 'All'], x: 850, y: 550 },

  { id: 'search', label: 'Search', file: 'SearchScreen', story: ['Screens/Feed/Search', 'Search'], x: 110, y: 410 },
  { id: 'game', label: 'Game', file: 'GameScreen', story: ['Screens/Board/Game', 'GamePregame'], x: 230, y: 550 },
  { id: 'profile', label: 'Profile', file: 'ProfileScreen', story: ['Screens/Cappers/Profile', 'ProfileTop'], x: 650, y: 410 },

  { id: 'thread', label: 'Comments', file: 'ThreadScreen', story: ['Screens/Feed/Comments', 'ThreadTake'], x: 420, y: 550 },
  { id: 'idea', label: 'Bet idea', file: 'BetIdeaScreen', story: ['Screens/Feed/Bet idea', 'IdeaNotVoted'], x: 420, y: 410 },
  { id: 'personal', label: 'Personal info', file: 'PersonalInfoScreen', story: ['Screens/Account/Personal information', 'BothContacts'], x: 170, y: 750 },
  { id: 'security', label: 'Security', file: 'SecurityScreen', story: ['Screens/Account/Security', 'LockOn'], x: 680, y: 750 },
  { id: 'changepin', label: 'Change PIN', file: 'SecurityScreen', story: ['Screens/Account/Security', 'PinCurrent'], x: 860, y: 750 },
  { id: 'favorites', label: 'Favorites', file: 'FavoritesScreen', story: ['Screens/Account/Favorites', 'Empty'], x: 340, y: 750 },
  { id: 'privacy', label: 'Privacy', file: 'PrivacyScreen', story: ['Screens/Account/Privacy', 'Defaults'], x: 510, y: 750 },
  { id: 'notifications', label: 'Notifications', file: 'NotificationsScreen', story: ['Screens/Account/Notifications', 'Off'], x: 510, y: 840 },
  { id: 'review', label: 'Review queue', file: 'ReviewScreen', story: ['Screens/Account/Review queue', 'Idea'], x: 860, y: 840, note: 'admins only' },
  { id: 'feedbacklist', label: 'Feedback notes', file: 'FeedbackScreen', story: ['Screens/Account/Feedback (owner)', 'List'], x: 680, y: 840, note: 'admins only' },
  { id: 'handoff', label: 'Book hand-off', file: null, story: ['App chrome/Nav, bars & overlays', 'HandoffSlip'], x: 620, y: 550 },
];

export const EDGES: FlowEdge[] = [
  { from: 'welcome', to: 'start', via: 'onStart', main: true },
  { from: 'start', to: 'code', via: 'onNext', note: 'sends a code: log-in if the account exists, sign-up if not', main: true },
  { from: 'code', to: 'name', via: 'onSubmit', note: 'no account yet: the number is verified, sign up', main: true },
  { from: 'code', to: 'start', via: 'onStartOver', note: 'no code waiting, or a different number', tableOnly: true },
  { from: 'name', to: 'birthday', via: 'onNext', main: true },
  { from: 'birthday', to: 'handle', via: 'onNext', note: 'under 21 stops here; nothing is created', main: true },
  { from: 'handle', to: 'pin', via: 'onNext', note: 'creates the account', main: true },
  { from: 'code', to: 'pin', via: 'onSubmit', note: 'log in with no PIN yet', tableOnly: true },
  { from: 'code', to: 'feed', via: 'onSubmit', note: 'log in: back where the link pointed', tableOnly: true },
  { from: 'pin', to: 'onboard', via: 'onSubmit', main: true },
  { from: 'onboard', to: 'feed', via: 'onDone', main: true },
  { from: 'unlock', to: 'feed', via: 'onSubmit', note: 'app reopened with a session: PIN, then back in', tableOnly: true },
  { from: 'unlock', to: 'start', via: 'onForgot', note: 'Forgot PIN? sign in with a code again', tableOnly: true },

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

  { from: 'account', to: 'saved', via: 'onOpenSaved', note: 'Saved › near the top of Account', main: true, bus: true },
  { from: 'saved', to: 'idea', via: 'onOpen', note: 'a saved bet', main: true },
  { from: 'saved', to: 'profile', via: 'onOpen', note: 'a saved handicapper (your Favorites)' },
  { from: 'saved', to: 'thread', via: 'onOpen', note: 'a saved moment from the show', tableOnly: true },
  { from: 'saved', to: 'game', via: 'onOpen', note: 'a saved game', tableOnly: true },

  { from: 'cappers', to: 'inbox', via: 'onInbox', note: 'the 🔔 on every tab’s top bar (red dot: unread)' },
  { from: 'inbox', to: 'idea', via: 'onOpen', note: 'alerts about a bet', main: true },
  { from: 'inbox', to: 'profile', via: 'onOpen', note: 'alerts about a handicapper' },
  { from: 'board', to: 'board', via: 'onViewChange', note: 'All games ⇄ My bets (#/bets)', tableOnly: true },


  { from: 'idea', to: 'thread', via: 'onOpenTake', main: true },
  { from: 'idea', to: 'profile', via: 'onOpenAuthor' },
  { from: 'idea', to: 'game', via: 'onOpenGame' },
  { from: 'idea', to: 'handoff', via: 'BookHandoffContext', note: 'tap a book button', main: true },
  { from: 'thread', to: 'idea', via: 'onOpenIdea' },

  { from: 'account', to: 'personal', via: 'onOpenPersonal', note: 'also Edit profile and the @handle pill', main: true, bus: true },
  { from: 'account', to: 'security', via: 'onOpenSecurity', main: true, bus: true },
  { from: 'security', to: 'changepin', via: 'onChangePin', note: 'Change (or Create) PIN' },
  { from: 'account', to: 'favorites', via: 'onOpenFavorites', note: 'same list as the ♥ on a handicapper', bus: true },
  { from: 'account', to: 'privacy', via: 'onOpenPrivacy', bus: true },
  { from: 'account', to: 'notifications', via: 'onOpenNotifications', note: 'Web Push on this device; per-kind switches', bus: true },
  { from: 'account', to: 'review', via: 'onOpenReview', note: 'admins only (is_admin): confirm, fix or reject unsure bet ideas', bus: true },
  { from: 'account', to: 'feedbacklist', via: 'onOpenFeedbackList', note: 'admins only (is_admin): every note sent from the Feedback sheet', bus: true },
  { from: 'account', to: 'welcome', via: 'onSignOut', note: 'Sign out', tableOnly: true },
];

/** The four tabs share the bottom nav (`onNavigate`); drawn as one bar, not as edges. */
export const TAB_IDS = ['feed', 'board', 'cappers', 'account'];
