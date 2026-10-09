/**
 * Real auth on Clerk (Core 3 custom-flow hooks). Only main.tsx imports this
 * file, so Storybook never loads Clerk.
 *
 * Sign-up: password({ emailAddress, password, firstName }) → emailed code → finalize.
 * Log-in:  password({ emailAddress, password }) → finalize, or, on a new device
 *          (status 'needs_client_trust'), an emailed code first.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth, useClerk, useSignIn, useSignUp, useUser } from '@clerk/react';
import { AuthContext, type AuthAdapter, type AuthResult } from './types';

interface ApiError {
  code?: string;
  message?: string;
  longMessage?: string;
}

/** Plain-English messages for the errors people actually hit. */
const FRIENDLY: Record<string, string> = {
  form_password_incorrect: 'That password isn’t right. Try again.',
  form_identifier_not_found: 'We couldn’t find an account with that email.',
  form_identifier_exists: 'That email already has an account. Log in instead.',
  form_code_incorrect: 'That code isn’t right. Check the email and try again.',
  verification_expired: 'That code has expired. Send a new one.',
  verification_failed: 'Too many tries with that code. Send a new one.',
  form_password_length_too_short: 'Use at least 8 characters for your password.',
  form_param_format_invalid: 'That email doesn’t look right.',
};

function clerkMessage(e: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!e || typeof e !== 'object') return fallback;
  const list = (e as { errors?: ApiError[] }).errors;
  const first: ApiError = list?.length ? list[0] : (e as ApiError);
  return (first.code && FRIENDLY[first.code]) || first.longMessage || first.message || fallback;
}

/** finalize() without letting Clerk navigate — the app routes itself. */
const stay = { navigate: async () => {} };

export function ClerkAuthProvider({ children }: { children: ReactNode }) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const clerk = useClerk();

  const flow = useRef<'signIn' | 'signUp' | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  const adapter = useMemo<AuthAdapter>(() => {
    const fail = (e: unknown): AuthResult => ({ ok: false, error: clerkMessage(e) });
    const done: AuthResult = { ok: true, next: 'done' };
    const verify: AuthResult = { ok: true, next: 'verify' };

    return {
      kind: 'clerk',
      status: !isLoaded ? 'loading' : isSignedIn ? 'signedIn' : 'signedOut',
      user: user ? { id: user.id, firstName: user.firstName, email: user.primaryEmailAddress?.emailAddress ?? null } : null,
      pendingEmail,

      async signIn(email, password) {
        const { error } = await signIn.password({ emailAddress: email, password });
        if (error) return fail(error);
        if (signIn.status === 'complete') {
          const f = await signIn.finalize(stay);
          return f.error ? fail(f.error) : done;
        }
        // New device (device trust) or account MFA: confirm with an emailed code.
        if (signIn.status === 'needs_client_trust' || signIn.status === 'needs_second_factor') {
          if (!signIn.supportedSecondFactors.some((f) => f.strategy === 'email_code')) {
            return { ok: false, error: 'This account needs a sign-in method the app doesn’t support yet.' };
          }
          const s = await signIn.mfa.sendEmailCode();
          if (s.error) return fail(s.error);
          flow.current = 'signIn';
          setPendingEmail(email);
          return verify;
        }
        return { ok: false, error: `Couldn’t finish logging in (${signIn.status}).` };
      },

      async signUp(name, email, password) {
        const { error } = await signUp.password({ emailAddress: email, password, firstName: name.trim() || undefined });
        if (error) return fail(error);
        if (signUp.status === 'complete') {
          const f = await signUp.finalize(stay);
          return f.error ? fail(f.error) : done;
        }
        const s = await signUp.verifications.sendEmailCode();
        if (s.error) return fail(s.error);
        flow.current = 'signUp';
        setPendingEmail(email);
        return verify;
      },

      async verifyCode(code) {
        if (flow.current === 'signUp') {
          const { error } = await signUp.verifications.verifyEmailCode({ code });
          if (error) return fail(error);
          if (signUp.status !== 'complete') return { ok: false, error: `Your account isn’t finished yet (${signUp.missingFields.join(', ') || signUp.status}).` };
          const f = await signUp.finalize(stay);
          if (f.error) return fail(f.error);
        } else if (flow.current === 'signIn') {
          const { error } = await signIn.mfa.verifyEmailCode({ code });
          if (error) return fail(error);
          if (signIn.status !== 'complete') return { ok: false, error: `Couldn’t finish logging in (${signIn.status}).` };
          const f = await signIn.finalize(stay);
          if (f.error) return fail(f.error);
        } else {
          return { ok: false, error: 'Start again — there’s no code waiting.' };
        }
        flow.current = null;
        setPendingEmail(null);
        return done;
      },

      async resendCode() {
        const r = flow.current === 'signUp' ? await signUp.verifications.sendEmailCode() : flow.current === 'signIn' ? await signIn.mfa.sendEmailCode() : null;
        if (!r) return { ok: false, error: 'Start again — there’s no code waiting.' };
        return r.error ? fail(r.error) : verify;
      },

      async signOut() {
        flow.current = null;
        setPendingEmail(null);
        await clerk.signOut();
      },

      getToken: async () => (await getToken()) ?? null,
    };
  }, [signIn, signUp, isLoaded, isSignedIn, getToken, user, pendingEmail, clerk]);

  return <AuthContext.Provider value={adapter}>{children}</AuthContext.Provider>;
}
