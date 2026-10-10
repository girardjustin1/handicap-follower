/**
 * Account & settings data, behind one interface with two implementations
 * (like auth):
 *   - Demo (account/demo.ts)  — fixtures in memory, no network. Storybook, and the app with no Clerk key.
 *   - Real (account/real.tsx) — Clerk (name, photo, phone/email, sessions, re-verification)
 *                               + Supabase (handle, 21+ flag, PIN, settings, favorites).
 * main.tsx provides the real one inside ClerkProvider; App falls back to the demo.
 * Screens never call either directly: App passes data and callbacks down as props.
 */
import { createContext } from 'react';

export type ContactKind = 'email' | 'phone';

export interface Contact {
  id: string;
  kind: ContactKind;
  /** Email address, or E.164 phone (+12015550100). */
  value: string;
  verified: boolean;
  primary: boolean;
}

export interface DeviceSession {
  id: string;
  current: boolean;
  /** "iPhone", "Mac", … (whatever the browser reports). */
  device: string;
  /** "Safari 26", "Chrome 141" ('' when unknown). */
  browser: string;
  /** "Brooklyn, US" — null when unknown. */
  place: string | null;
  lastActiveAt: string;
}

export interface PrivacySettings {
  /** Show my tails and fades on my profile. */
  showVotes: boolean;
  /** Let people find me by @handle. */
  findableByHandle: boolean;
}

/**
 * PIN as the server sees it. `unavailable`: the PIN service can't be reached
 * (offline, or the PIN migration isn't on this database yet).
 */
export type PinStatus = 'none' | 'set' | 'locked' | 'unavailable';

export interface AccountSnapshot {
  status: 'loading' | 'ready' | 'error';
  error?: string;
  firstName: string;
  lastName: string;
  /** null until the profile exists. */
  handle: string | null;
  photoUrl: string | null;
  /** true = 21+ confirmed at sign-up; null = not confirmed yet. The birthday itself is never loaded. */
  ageVerified: boolean | null;
  contacts: Contact[];
  pin: PinStatus;
  /** Security lock: ask for the PIN when the app opens. */
  lock: boolean;
  /** Handicapper ids (slugs) in your Favorites list, newest first. Hearting a handicapper anywhere adds them here. */
  favorites: string[];
  /** When each favorite was added (ISO), so Saved can sort them with everything else. */
  favoritedAt?: Record<string, string>;
  privacy: PrivacySettings;
  /** Link the share button and "Invite friends" hand out. */
  inviteUrl: string;
}

/** `reverify`: Clerk / the PIN service wants a fresh code log-in first; confirm and retry. */
export type Result = { ok: true } | { ok: false; error: string; reverify?: boolean };

export type HandleCheck = 'available' | 'taken' | 'yours' | 'invalid' | 'error';

export type PinCheck = { ok: true } | { ok: false; error: string; attemptsLeft?: number; locked?: boolean };

export interface AccountSettingsApi {
  kind: 'demo' | 'real';
  account: AccountSnapshot;
  reload(): void;

  rename(first: string, last: string): Promise<Result>;
  checkHandle(handle: string): Promise<HandleCheck>;
  setHandle(handle: string): Promise<Result>;
  /** null removes the photo. */
  setPhoto(file: File | null): Promise<Result>;

  /** Adds the phone/email and sends it a code. Only one add can be pending. */
  addContact(kind: ContactKind, value: string): Promise<Result>;
  verifyContact(code: string): Promise<Result>;
  resendContactCode(): Promise<Result>;
  /** Drop an unverified add (back out of the code step). */
  cancelContact(): Promise<void>;
  removeContact(id: string): Promise<Result>;

  /** Re-verification ("Confirm it's you"): send a code to your primary phone/email. Resolves with where it went. */
  startReverify(): Promise<{ ok: true; to: string } | { ok: false; error: string }>;
  verifyReverify(code: string): Promise<Result>;

  /** Check the current PIN (counts toward the 5-try lock, like the unlock screen). */
  checkPin(pin: string): Promise<PinCheck>;
  /** Set a new PIN (`reverify` when a fresh code log-in is needed). */
  changePin(pin: string): Promise<Result>;
  setLock(on: boolean): Promise<Result>;

  listSessions(): Promise<{ ok: true; sessions: DeviceSession[] } | { ok: false; error: string }>;
  revokeSession(id: string): Promise<Result>;

  addFavorite(handicapperId: string): Promise<Result>;
  removeFavorite(handicapperId: string): Promise<Result>;

  setPrivacy(patch: Partial<PrivacySettings>): Promise<Result>;
}

/** The real implementation, provided by main.tsx when Clerk is configured. */
export const AccountSettingsContext = createContext<AccountSettingsApi | null>(null);

/** Shared copy for the errors people hit. */
export const MESSAGES = {
  offline: 'Couldn’t reach the server. Check your connection and try again.',
  handleTaken: 'That handle is taken. Try another.',
  handleInvalid: 'Handles are 3–20 letters, numbers or underscores, starting with a letter.',
  handleReserved: 'That handle can’t be used. Try another.',
  noProfile: 'Finish setting up your account first.',
  pinWrong: 'That PIN isn’t right.',
  pinWeak: 'That PIN is too easy to guess. Try a different one.',
  pinUnavailable: 'PIN isn’t set up yet on this server. Try again later.',
  pinLocked: 'Too many wrong PINs. Log out and back in with a code to set a new one.',
  codeWrong: 'That code isn’t right. Check it and try again.',
  lastContact: 'This is the only way you log in, so it can’t be removed. Add another phone or email first.',
} as const;

/** A whole name for display: "Jordan Tester". */
export const fullName = (a: Pick<AccountSnapshot, 'firstName' | 'lastName'>) => `${a.firstName} ${a.lastName}`.trim();

/** "JT" from "Jordan Tester"; "?" when there's no name. */
export function initials(a: Pick<AccountSnapshot, 'firstName' | 'lastName'>) {
  const s = `${a.firstName.trim().charAt(0)}${a.lastName.trim().charAt(0)}`.toUpperCase();
  return s || '?';
}

/** Only one verified way to log in left: it can't be removed. */
export function isLastLogin(contacts: Contact[], id: string) {
  const verified = contacts.filter((c) => c.verified);
  return verified.length <= 1 && verified.some((c) => c.id === id);
}

/** "+12015550100" → "(201) 555-0100"; anything else as is. */
export function formatContact(c: Pick<Contact, 'kind' | 'value'>) {
  if (c.kind !== 'phone') return c.value;
  const d = c.value.replace(/\D/g, '');
  const n = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : c.value;
}

/** Masked destination for "We sent a code to …". */
export function maskContact(c: Pick<Contact, 'kind' | 'value'>) {
  if (c.kind === 'phone') return `(•••) •••-${c.value.replace(/\D/g, '').slice(-4)}`;
  const [local, domain] = c.value.split('@');
  if (!domain) return c.value;
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(3, Math.min(local.length - 1, 6)))}@${domain}`;
}

/** Same rule as the database check on profiles.handle. */
export const HANDLE_RULE = /^[a-z][a-z0-9_]{2,19}$/;
export const normalizeHandle = (typed: string) =>
  typed.toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 20);

/** The PINs the server refuses (same list as set_pin). */
export const isWeakPin = (pin: string) => /^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123', '3210', '1212', '2580'].includes(pin);

/** Typed US phone → 10 digits (drops a leading 1). */
export function phoneDigits(typed: string) {
  const d = typed.replace(/\D/g, '');
  return (d.length === 11 && d.startsWith('1') ? d.slice(1) : d).slice(0, 10);
}
export const isPhoneDigits = (d: string) => /^[2-9]\d{2}[2-9]\d{6}$/.test(d);
export const isEmailAddress = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

/** "Last active 5 min ago" style, from an ISO time. */
export function lastActive(iso: string, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 2) return 'Active now';
  if (mins < 60) return `Active ${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `Active ${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  return `Active ${days} day${days === 1 ? '' : 's'} ago`;
}

/**
 * Open the phone's native share sheet for a link (iPhone/Android, and browsers that have one),
 * else copy it. Resolves with a note for the user when the link was copied, '' when the sheet
 * handled it, or null when it was dismissed or failed.
 */
export async function shareUrl({ url, title, text }: { url: string; title: string; text?: string }): Promise<string | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text, url });
      return '';
    }
    await navigator.clipboard.writeText(url);
    return 'Link copied.';
  } catch {
    return null;
  }
}

/** The app's address for a route, e.g. https://www.roarbet.app/#/capper/kostos. */
export const appUrl = (hash: string) =>
  typeof window === 'undefined' ? hash : `${window.location.origin}${window.location.pathname.replace(/iframe\.html$/, '')}${hash}`;

/** Share a link with the phone's share sheet, or copy it on a laptop. Resolves with what to tell the user (null: dismissed). */
export async function shareLink(url: string, title = 'Join me on ROAR'): Promise<string | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text: 'Follow the call with me: every pick from the handicappers I follow, with the current line and how it finished.', url });
      return 'Invite sent.';
    }
    await navigator.clipboard.writeText(url);
    return 'Invite link copied. Paste it into a text or email.';
  } catch {
    return null;
  }
}
