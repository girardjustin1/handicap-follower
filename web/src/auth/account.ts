/**
 * The app's own account data on top of the Clerk session: the profile (handle,
 * display name), the private birthday row, and the app-lock PIN. Two
 * implementations, like auth: live (Supabase, live/account.ts) and demo
 * (in memory, auth/demo.tsx). Screens never call these directly.
 */
import { createContext } from 'react';
import type { HandleCheck } from './format';

export type PinState = 'none' | 'set' | 'locked';

export interface AccountState {
  /** idle = not signed in. */
  status: 'idle' | 'loading' | 'ready' | 'error';
  profile: { handle: string; displayName: string } | null;
  /** Profile and birthday are both saved: the user can use the app. */
  complete: boolean;
  pin: PinState;
  error?: string;
}

export interface NewProfile {
  handle: string;
  displayName: string;
  /** YYYY-MM-DD */
  birthdate: string;
}

export type SaveError = 'handle_taken' | 'handle_invalid' | 'under_21' | 'name_invalid' | 'failed';
export type SaveResult = { ok: true } | { ok: false; error: SaveError; message: string };
export type PinResult = { ok: true } | { ok: false; error: 'weak' | 'invalid' | 'reauth_required' | 'failed'; message: string };
export type VerifyResult = { ok: true } | { ok: false; locked: boolean; attemptsLeft: number | null; message: string };

export interface AccountApi {
  state: AccountState;
  /** Works signed out (sign-up checks the handle before the account exists). */
  checkHandle(handle: string): Promise<HandleCheck>;
  saveProfile(p: NewProfile): Promise<SaveResult>;
  setPin(pin: string): Promise<PinResult>;
  verifyPin(pin: string): Promise<VerifyResult>;
  reload(): void;
}

export const IDLE: AccountState = { status: 'idle', profile: null, complete: false, pin: 'none' };

/** Provided by the demo auth provider; null means "use the live account". */
export const DemoAccountContext = createContext<AccountApi | null>(null);

export const SAVE_MESSAGES: Record<SaveError, string> = {
  handle_taken: 'Someone just took that handle. Pick another.',
  handle_invalid: 'That handle can’t be used. Pick another.',
  under_21: 'You need to be 21 or older to use Handicap Follower.',
  name_invalid: 'Check your name and try again.',
  failed: 'Couldn’t save your profile. Check your connection and try again.',
};

export const PIN_MESSAGES = {
  weak: 'That PIN is too easy to guess. Try a different one.',
  invalid: 'Use 4 digits.',
  reauth_required: 'For your security, log in with a code before changing your PIN.',
  failed: 'Couldn’t save your PIN. Check your connection and try again.',
  wrong: 'That PIN isn’t right.',
  offline: 'Couldn’t check your PIN. Check your connection and try again.',
} as const;
