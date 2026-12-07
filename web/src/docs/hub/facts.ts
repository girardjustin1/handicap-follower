/**
 * The one home for every number the front pages quote. Change it here and every page follows.
 *
 * DB: counted in the ROAR database, read-only, on Dec 6, 2026.
 * REPO: counted in this repository at main (0.46.0) on Dec 6, 2026. The two story counts were
 * recounted at 0.46.3, after the early concepts were restored and the component guidance was added.
 * Nothing on these pages is an estimate: a figure that could not be counted is not shown.
 */
export const DB = {
  readOn: 'Dec 6, 2026',
  /** The Mac engine jobs came back after a restart and ran Dec 1 to Dec 6, when they were switched off for good. */
  engineLastRan: 'Dec 6, 2026',
  handicappers: 53,
  channels: 46,
  episodes: 429,
  moments: 7017,
  momentsYouTube: 4965,
  momentsX: 2052,
  ideas: 9187,
  confirmed: 7580,
  needsReview: 1070,
  rejected: 537,
  legs: 12478,
  games: 627,
  snapshots: 76946,
  won: 2769,
  lost: 3748,
  push: 54,
  pending: 1007,
  reviewDecisions: 1551,
  accounts: 13,
  follows: 81,
  takes: 3,
  replies: 0,
  reactions: 0,
  alerts: 1999,
} as const;

export const REPO = {
  countedOn: 'Dec 6, 2026',
  releases: 74,
  featureReleases: 45,
  patchReleases: 29,
  releaseDays: 12,
  releasesInOctober: 72,
  busiestDay: 'Oct 20',
  busiestDayReleases: 18,
  firstRelease: 'Oct 9, 2026',
  lastRelease: 'Nov 25, 2026',
  /** The friends beta ended with the 0.46.0 notice. */
  betaEnded: 'Nov 25, 2026',
  pullRequests: 74,
  commits: 268,
  screens: 26,
  storyFiles: 54,
  stories: 592,
  flows: 9,
  testFiles: 56,
  worktrees: 50,
  migrations: 56,
} as const;

export const graded = DB.won + DB.lost + DB.push;
export const n = (v: number) => v.toLocaleString('en-US');
export const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;

/** Releases per day, from web/src/app/changelog.ts (Eastern time). */
export const RELEASES_BY_DAY: [string, number][] = [
  ['Oct 9', 10], ['Oct 10', 11], ['Oct 11', 13], ['Oct 12', 2], ['Oct 14', 5], ['Oct 20', 18],
  ['Oct 21', 3], ['Oct 22', 3], ['Oct 23', 5], ['Oct 31', 2], ['Nov 13', 1], ['Nov 25', 1],
];
