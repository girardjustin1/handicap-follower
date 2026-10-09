/**
 * One auth interface, two implementations:
 *   - Demo  (auth/demo.tsx)  — fake accounts and codes; used by Storybook and when no Clerk key is set.
 *   - Clerk (auth/clerk.tsx) — real accounts, real texted/emailed one-time codes. No passwords.
 * Screens never talk to either directly: App calls these methods and passes
 * `busy` / `error` down as props, so every state can be a story.
 *
 * The flow: start(identifier) asks whether the account exists. If it does, a
 * code is sent (next: 'code'). If not (next: 'signup'), the app collects name,
 * birthday and handle first, and only then createAccount() starts the Clerk
 * sign-up and sends the code — so nothing is created for someone under 21.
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
export type AuthResult = { ok: true } | Fail;
export type StartResult = { ok: true; next: 'code' | 'signup' } | Fail;
/** `existing`: the identifier turned out to have an account after all, so a log-in code was sent instead. */
export type CreateResult = { ok: true; existing: boolean } | Fail;

export interface AuthAdapter {
  kind: 'demo' | 'clerk';
  status: AuthStatus;
  user: AuthUser | null;
  /** Where the pending code goes (and went), for "sent to (•••) •••-0100". */
  pending: Identifier | null;
  /** Which flow the pending code belongs to. */
  flow: 'signIn' | 'signUp' | null;
  /** Look the identifier up; send a log-in code if it exists. */
  start(id: Identifier): Promise<StartResult>;
  /** New account for `pending`: start the sign-up with the name, and send the code. */
  createAccount(name: { first: string; last: string }): Promise<CreateResult>;
  /** Confirm the code for whichever flow is pending; on success the session is active. */
  verifyCode(code: string): Promise<AuthResult>;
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
