/**
 * What's new, one entry per Vercel deploy (newest first). Add an entry and bump
 * web/package.json's version in the same PR as the feature: minor for features, patch for fixes.
 */
export interface Release {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '0.6.0',
    date: '2026-10-10',
    title: 'Version tracking',
    items: [
      'Account shows which ROAR you’re on: version, build and date.',
      'Tap it for What’s new — every release, newest first.',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-10-10',
    title: 'Live board, open calls, Cody Brown',
    items: [
      'Board: Upcoming · Live · Final pills.',
      'Feed shows calls with no outcome yet; Trending ranks them by engagement; new bets arrive live.',
      'Pull to refresh on Feed and Board.',
      'Profiles: tap Pending to see ungraded calls; Share opens your phone’s share sheet.',
      'Cody Brown (@CodyBrownBets) joins, with his picks since Sep 28.',
      'Push notifications (Account › Notifications), X posts, WNBA.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-10-09',
    title: 'Alerts, installable app, share banner',
    items: [
      'Inbox alerts for new calls, results, line moves and The Daily ROAR.',
      'Add ROAR to your Home Screen with the R icon; a share banner on every link.',
      'Saved items follow your account; votes lock at kickoff; feedback is saved.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-10-09',
    title: 'ROAR',
    items: [
      'The ROAR brand, Welcome screen and voice.',
      'Code-only login with email or phone, birthday 21+, @handle and a PIN.',
      'Real bets, lines and grades for signed-in friends; Account & settings; new navigation.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-10-09',
    title: 'Game screen and real login',
    items: ['Game screen with score, plays and line history.', 'First real Clerk login and the bet engine.'],
  },
  {
    version: '0.1.0',
    date: '2026-10-09',
    title: 'First prototype',
    items: ['Clickable prototype and Storybook, published together.'],
  },
];
