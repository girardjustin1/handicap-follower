/**
 * One auth interface, two implementations:
 *   - Demo  (auth/demo.tsx)  — any 6-digit code works; used by Storybook and when no Clerk key is set.
 *   - Clerk (auth/clerk.tsx) — real accounts, real emailed codes.
 * Screens never talk to either directly: App calls these methods and passes
 * `busy` / `error` down as props, so every state can be a story.
 */
import { createContext, useContext } from 'react';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

export interface AuthUser {
  /** Clerk user id (also the Supabase profile id), or 'me' in the demo. */
  id: string;
  firstName: string | null;
  email: string | null;
}

/** What the screen should do next after a step succeeds. */
export type AuthStep = 'verify' | 'done';
export type AuthResult = { ok: true; next: AuthStep } | { ok: false; error: string };

export interface AuthAdapter {
  kind: 'demo' | 'clerk';
  status: AuthStatus;
  user: AuthUser | null;
  /** Email the pending code was sent to (for the "we sent it to …" hint). */
  pendingEmail: string | null;
  /** Log in. `next: 'verify'` when the account must confirm an emailed code (new device). */
  signIn(email: string, password: string): Promise<AuthResult>;
  /** Create an account and email a verification code (`next: 'verify'`). */
  signUp(name: string, email: string, password: string): Promise<AuthResult>;
  /** Confirm the emailed code for whichever flow is pending. */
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

/** "jordan@example.com" → "j•••••@example.com" */
export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return 'your email';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(3, Math.min(local.length - 1, 6)))}@${domain}`;
}
