/**
 * Demo auth: today's prototype behaviour. Any email/password, any 6-digit code.
 * Sign-in is remembered in the browser so a reload keeps you in.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthAdapter, type AuthResult } from './types';

const SESSION_KEY = 'hf-prototype-session';
const readSession = () => {
  try {
    return window.localStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
};
const writeSession = (on: boolean) => {
  try {
    if (on) window.localStorage.setItem(SESSION_KEY, '1');
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode: sign-in just won't persist */
  }
};

/** Feels like a network round-trip so the busy state shows. */
const DELAY_MS = 900;
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), DELAY_MS));

export function DemoAuthProvider({ initialSignedIn, children }: { initialSignedIn?: boolean; children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(() => initialSignedIn ?? readSession());
  const [pending, setPending] = useState<{ email: string; name: string | null } | null>(null);
  const [name, setName] = useState<string | null>(null);

  const adapter = useMemo<AuthAdapter>(() => {
    const ok = (next: 'verify' | 'done'): AuthResult => ({ ok: true, next });
    return {
      kind: 'demo',
      status: signedIn ? 'signedIn' : 'signedOut',
      user: signedIn ? { id: 'me', firstName: name, email: pending?.email ?? null } : null,
      pendingEmail: pending?.email ?? null,
      // The prototype always asks for a code, so testers see that screen.
      signIn: async (email) => {
        setPending({ email, name: null });
        return wait(ok('verify'));
      },
      signUp: async (n, email) => {
        setPending({ email, name: n });
        return wait(ok('verify'));
      },
      verifyCode: async (code) => {
        if (!/^\d{6}$/.test(code)) return { ok: false, error: 'Enter the 6-digit code.' };
        const r = await wait(ok('done'));
        writeSession(true);
        setName(pending?.name ?? null);
        setSignedIn(true);
        return r;
      },
      resendCode: async () => wait(ok('verify')),
      signOut: async () => {
        writeSession(false);
        setPending(null);
        setSignedIn(false);
      },
      getToken: async () => null,
    };
  }, [signedIn, pending, name]);

  return <AuthContext.Provider value={adapter}>{children}</AuthContext.Provider>;
}
