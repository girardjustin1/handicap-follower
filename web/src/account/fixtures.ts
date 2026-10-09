/**
 * Sample account data for the demo and Storybook. Clerk test-style values
 * (555-01xx numbers, example.com) so nothing here is a real person.
 */
import type { AccountSnapshot, Contact, DeviceSession } from './types';

export const DEMO_INVITE_URL = 'https://girardjustin1.github.io/handicap-follower/';

export const EMAIL: Contact = { id: 'em-1', kind: 'email', value: 'jordan@example.com', verified: true, primary: true };
export const PHONE: Contact = { id: 'ph-1', kind: 'phone', value: '+12015550188', verified: true, primary: true };

/** A small square photo (an SVG data URL, so no network). */
export const DEMO_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2F4BFF"/><stop offset="1" stop-color="#0E9F6E"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><circle cx="60" cy="48" r="22" fill="#fff" opacity=".92"/><path d="M20 120c4-26 20-40 40-40s36 14 40 40z" fill="#fff" opacity=".92"/></svg>',
  );

export const DEMO_ACCOUNT: AccountSnapshot = {
  status: 'ready',
  firstName: 'Jordan',
  lastName: 'Tester',
  handle: 'jordan_t',
  photoUrl: null,
  ageVerified: true,
  contacts: [PHONE, EMAIL],
  pin: 'set',
  lock: true,
  favorites: [],
  privacy: { showVotes: false, findableByHandle: true },
  inviteUrl: DEMO_INVITE_URL,
};

const minsAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();

export const DEMO_SESSIONS = (): DeviceSession[] => [
  { id: 'sess-this', current: true, device: 'Mac', browser: 'Chrome 141', place: 'Brooklyn, US', lastActiveAt: minsAgo(0) },
  { id: 'sess-phone', current: false, device: 'iPhone', browser: 'Safari 26', place: 'Hoboken, US', lastActiveAt: minsAgo(185) },
];

/** Handles the demo treats as taken (plus a few staff-looking words). */
export const DEMO_TAKEN = ['nick', 'kostos', 'thekostos', 'femi', 'admin', 'support', 'engine', 'handicapper', 'sam_bets'];
