/**
 * Which log-in / sign-up / PIN step the app must show right now, as a pure
 * function of the session, the account and a few in-memory flags. App renders
 * from it (so in-app content never flashes before the PIN) and redirects with it.
 */
import type { AccountState } from './account';
import type { AuthStatus } from './types';
import type { AuthStep } from '../prototype/router';

export const SIGNED_OUT_STEPS: AuthStep[] = ['welcome', 'start', 'code', 'name', 'birthday', 'under21', 'handle'];
export const PROFILE_STEPS: AuthStep[] = ['name', 'birthday', 'under21', 'handle'];

export interface GateInput {
  status: AuthStatus;
  account: AccountState;
  /** The PIN is unlocked in this tab (memory only; a reload asks again). */
  unlocked: boolean;
  /** An email/phone code was verified in this tab (a PIN reset is allowed). */
  freshLogin: boolean;
  /** "Forgot PIN?" was tapped: make a new one after the code log-in. */
  forgotPin: boolean;
  /** Just signed up: pick who to follow before the feed. */
  newAccount: boolean;
  /** Logged out after too many wrong PINs: show the explanation. */
  lockedOut: boolean;
  /** Name, birthday and handle are all filled in (the sign-up draft). */
  draftReady: boolean;
  /** A log-in or sign-up code was sent in this tab (the code screen has something to check). */
  codeSent: boolean;
  /** A sign-up's code checked out: name, birthday and handle may be asked. */
  verified: boolean;
  /** Demo only: any signed-out step may be opened directly (the prototype's Jump to). */
  anyStep?: boolean;
}

export type Gate =
  | { kind: 'wait' }
  | { kind: 'error'; message: string }
  /** Signed in with a locked PIN and no fresh code log-in: log out, ask for a code. */
  | { kind: 'lockout' }
  | { kind: 'steps'; allowed: AuthStep[]; target: AuthStep }
  | { kind: 'in' };

export function gate(g: GateInput): Gate {
  if (g.status === 'loading') return { kind: 'wait' };
  if (g.status === 'signedOut') {
    if (g.lockedOut) return { kind: 'steps', allowed: ['unlock'], target: 'unlock' };
    if (g.anyStep) return { kind: 'steps', allowed: SIGNED_OUT_STEPS, target: 'welcome' };
    // Each step opens only once its turn has come, so an old link, a reload or Back never lands
    // on a code screen with no code, or a birthday screen with no verified number (2026-10-22).
    if (g.verified) return { kind: 'steps', allowed: ['welcome', 'start', ...PROFILE_STEPS], target: g.draftReady ? 'handle' : 'name' };
    if (g.codeSent) return { kind: 'steps', allowed: ['welcome', 'start', 'code'], target: 'code' };
    return { kind: 'steps', allowed: ['welcome', 'start'], target: 'welcome' };
  }
  const a = g.account;
  if (a.status === 'error') return { kind: 'error', message: a.error ?? 'Couldn’t load your account.' };
  if (a.status !== 'ready') return { kind: 'wait' };
  if (!a.complete) return { kind: 'steps', allowed: PROFILE_STEPS, target: g.draftReady ? 'handle' : 'name' };
  if (a.pin === 'locked' || g.forgotPin) return g.freshLogin ? { kind: 'steps', allowed: ['pin'], target: 'pin' } : { kind: 'lockout' };
  if (a.pin === 'none') return { kind: 'steps', allowed: ['pin'], target: 'pin' };
  if (!g.unlocked) return { kind: 'steps', allowed: ['unlock'], target: 'unlock' };
  if (g.newAccount) return { kind: 'steps', allowed: ['onboard'], target: 'onboard' };
  return { kind: 'in' };
}
