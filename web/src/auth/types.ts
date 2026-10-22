/**
 * One auth interface, two implementations:
 *   - Demo  (auth/demo.tsx)  — fake accounts and codes; used by Storybook and when no Clerk key is set.
 *   - Clerk (auth/clerk.tsx) — real accounts, real texted/emailed one-time codes. No passwords.
 * Screens never talk to either directly: App calls these methods and passes
 * `busy` / `error` down as props, so every state can be a story.
 *
 * The flow (owner, 2026-10-22: the code comes right after the phone or email):
 * start(identifier) sends a code either way — a log-in code if the account
 * exists (flow 'signIn'), a sign-up code if not (flow 'signUp'). verifyCode()
 * then logs in (next: 'in'), or for a sign-up proves the number or email is
 * theirs (next: 'profile', `verified`). The app collects name, birthday and
 * handle, and only then createAccount() finishes the Clerk sign-up — so no
 * account is created for someone under 21.
 */
import { createContext, useContext } from 'react';
import type { Identifier } from './format';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

export interface AuthUser {
  /** Clerk user id (also the Supabase profile id), or 'me' in the demo. */
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  /** E.164, e.g. +12015550100 */
  phone: string | null;
}

export type Fail = { ok: false; error: string; code?: string };
/** No code is waiting (a reload, an old link): the code screen offers Start again. */
export const NO_CODE_CODE = 'no_pending_code';
export const NO_CODE = 'There’s no code waiting. Start again to get a new one.';
export type AuthResult = { ok: true } | Fail;
/** A code is on its way; `flow` says whether it logs in or starts a sign-up. */
export type StartResult = { ok: true; flow: 'signIn' | 'signUp' } | Fail;
/** 'in': logged in. 'profile': a sign-up's code checked out; collect name, birthday and handle next. */
export type VerifyResult = { ok: true; next: 'in' | 'profile' } | Fail;

export interface AuthAdapter {
  kind: 'demo' | 'clerk';
  status: AuthStatus;
  user: AuthUser | null;
  /** Where the pending code goes (and went), for "sent to (•••) •••-0100". */
  pending: Identifier | null;
  /** Which flow the pending code belongs to (null: no code was sent). */
  flow: 'signIn' | 'signUp' | null;
  /** A sign-up's code checked out: the app may ask for name, birthday and handle. */
  verified: boolean;
  /** Look the identifier up and send a code: log-in if it exists, sign-up if not. */
  start(id: Identifier): Promise<StartResult>;
  /** Finish the verified sign-up with the name; on success the session is active. */
  createAccount(name: { first: string; last: string }): Promise<AuthResult>;
  /** Confirm the code for whichever flow is pending. */
  verifyCode(code: string): Promise<VerifyResult>;
  resendCode(): Promise<AuthResult>;
  signOut(): Promise<void>;
  /** Session token for Supabase (null in the demo or when signed out). */
  getToken(): Promise<string | null>;
}

export const AuthContext = createContext<AuthAdapter | null>(null);

export function useAuthAdapter(): AuthAdapter {
  const a = useContext(AuthContext);
  if (!a) throw new Error('useAuthAdapter must be used inside an auth provider');
  return a;
}
