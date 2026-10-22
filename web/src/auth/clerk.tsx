/**
 * Real auth on Clerk (Core 3 custom-flow hooks, @clerk/react v6). Passwordless:
 * the instance signs in and verifies with phone_code / email_code only. Only
 * main.tsx imports this file, so Storybook never loads Clerk.
 *
 * Log-in:  signIn.create({ identifier }) → phoneCode/emailCode.sendCode() → verifyCode() → finalize()
 * Sign-up: (create says form_identifier_not_found) → signUp.create({ phoneNumber | emailAddress }) →
 *          verifications.sendPhoneCode/sendEmailCode() → verify…Code() → the app collects name,
 *          birthday, handle → signUp.update({ firstName, lastName }) → finalize()
 * The instance requires first and last name, so a verified sign-up stays "missing_requirements"
 * (no user yet) until the name arrives after the 21+ check. If names were ever optional again,
 * the code would finish the sign-up at once and the profile steps run signed in instead.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth, useClerk, useSignIn, useSignUp, useUser } from '@clerk/react';
import { AuthContext, NO_CODE, NO_CODE_CODE, type AuthAdapter, type Fail } from './types';
import { toE164, type Identifier } from './format';

interface ApiError {
  code?: string;
  message?: string;
  longMessage?: string;
}

/** Plain-English messages for the errors people actually hit. */
const FRIENDLY: Record<string, string> = {
  form_code_incorrect: 'That code isn’t right. Check it and try again.',
  verification_expired: 'That code has expired. Tap Resend code for a new one.',
  verification_failed: 'Too many wrong tries with that code. Tap Resend code for a new one.',
  too_many_requests: 'Too many tries. Wait a minute, then try again.',
  form_identifier_exists: 'That already has an account. Go back and log in instead.',
  form_param_format_invalid: 'That doesn’t look right. Check it and try again.',
  form_param_nil: 'Something’s missing. Go back and check what you entered.',
  captcha_invalid: 'We couldn’t check you’re a person. Reload the page and try again.',
  captcha_unavailable: 'We couldn’t check you’re a person. Reload the page and try again.',
  user_locked: 'This account is locked for a while after too many tries. Try again later.',
  network_error: 'Couldn’t reach the server. Check your connection and try again.',
};

function firstError(e: unknown): ApiError {
  if (!e || typeof e !== 'object') return {};
  const list = (e as { errors?: ApiError[] }).errors;
  return list?.length ? list[0] : (e as ApiError);
}

function fail(e: unknown, fallback = 'Something went wrong. Try again.'): Fail {
  const first = firstError(e);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const message = offline || (e instanceof TypeError && /fetch/i.test(e.message))
    ? FRIENDLY.network_error
    : (first.code && FRIENDLY[first.code]) || first.longMessage || first.message || fallback;
  return { ok: false, error: message, code: first.code };
}

/** finalize() without letting Clerk navigate — the app routes itself. */
const stay = { navigate: async () => {} };

const clerkIdentifier = (id: Identifier) => (id.kind === 'phone' ? toE164(id.value) : id.value);

export function ClerkAuthProvider({ children }: { children: ReactNode }) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const clerk = useClerk();

  const flowRef = useRef<'signIn' | 'signUp' | null>(null);
  const [flow, setFlowState] = useState<'signIn' | 'signUp' | null>(null);
  const [pending, setPending] = useState<Identifier | null>(null);
  const pendingRef = useRef<Identifier | null>(null);
  const [verified, setVerified] = useState(false);

  const adapter = useMemo<AuthAdapter>(() => {
    const setFlow = (f: 'signIn' | 'signUp' | null) => {
      flowRef.current = f;
      setFlowState(f);
      setVerified(false);
    };
    const setTarget = (id: Identifier | null) => {
      pendingRef.current = id;
      setPending(id);
    };

    /** signIn exists for `id` (create succeeded): send the code its way. */
    const sendSignInCode = async (id: Identifier) => {
      const r = id.kind === 'phone' ? await signIn.phoneCode.sendCode() : await signIn.emailCode.sendCode();
      if (r.error) return fail(r.error);
      setFlow('signIn');
      return null;
    };

    return {
      kind: 'clerk',
      status: !isLoaded ? 'loading' : isSignedIn ? 'signedIn' : 'signedOut',
      user: user
        ? {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.primaryEmailAddress?.emailAddress ?? null,
            phone: user.primaryPhoneNumber?.phoneNumber ?? null,
          }
        : null,
      pending,
      flow,
      verified,

      async start(id) {
        setFlow(null);
        setTarget(id);
        try {
          const c = await signIn.create({ identifier: clerkIdentifier(id) });
          if (!c.error) {
            const sent = await sendSignInCode(id);
            return sent ?? { ok: true, flow: 'signIn' };
          }
          // With enumeration protection on "bulk", a single lookup still says plainly
          // when there's no account (checked against the dev instance). That's the sign-up branch.
          if (firstError(c.error).code !== 'form_identifier_not_found') return fail(c.error);
          const u = await signUp.create(id.kind === 'phone' ? { phoneNumber: clerkIdentifier(id) } : { emailAddress: id.value });
          if (u.error) return fail(u.error);
          const r = id.kind === 'phone' ? await signUp.verifications.sendPhoneCode() : await signUp.verifications.sendEmailCode();
          if (r.error) return fail(r.error);
          setFlow('signUp');
          return { ok: true, flow: 'signUp' };
        } catch (e) {
          return fail(e);
        }
      },

      async createAccount({ first, last }) {
        if (flowRef.current !== 'signUp' || !verified) return { ok: false, error: NO_CODE, code: NO_CODE_CODE };
        try {
          const u = await signUp.update({ firstName: first, lastName: last });
          if (u.error) return fail(u.error);
          if (signUp.status !== 'complete') {
            return { ok: false, error: `Your account isn’t finished yet (${signUp.missingFields.join(', ') || signUp.status}). Start again.` };
          }
          const f = await signUp.finalize(stay);
          if (f.error) return fail(f.error);
        } catch (e) {
          return fail(e);
        }
        setFlow(null);
        return { ok: true };
      },

      async verifyCode(code) {
        const id = pendingRef.current;
        try {
          if (flowRef.current === 'signUp' && id) {
            const v = id.kind === 'phone' ? await signUp.verifications.verifyPhoneCode({ code }) : await signUp.verifications.verifyEmailCode({ code });
            if (v.error) return fail(v.error);
            // Names optional on the instance: the code alone finished the sign-up. Log in and
            // let the profile steps run signed in.
            if (signUp.status === 'complete') {
              const f = await signUp.finalize(stay);
              if (f.error) return fail(f.error);
              setFlow(null);
            } else {
              setVerified(true);
            }
            return { ok: true, next: 'profile' };
          }
          if (flowRef.current === 'signIn' && id) {
            const v = id.kind === 'phone' ? await signIn.phoneCode.verifyCode({ code }) : await signIn.emailCode.verifyCode({ code });
            if (v.error) return fail(v.error);
            if (signIn.status !== 'complete') return { ok: false, error: `Couldn’t finish logging in (${signIn.status}).` };
            const f = await signIn.finalize(stay);
            if (f.error) return fail(f.error);
            setFlow(null);
            return { ok: true, next: 'in' };
          }
          return { ok: false, error: NO_CODE, code: NO_CODE_CODE };
        } catch (e) {
          return fail(e);
        }
      },

      async resendCode() {
        const id = pendingRef.current;
        if (!id || !flowRef.current) return { ok: false, error: NO_CODE, code: NO_CODE_CODE };
        try {
          const r =
            flowRef.current === 'signUp'
              ? id.kind === 'phone' ? await signUp.verifications.sendPhoneCode() : await signUp.verifications.sendEmailCode()
              : id.kind === 'phone' ? await signIn.phoneCode.sendCode() : await signIn.emailCode.sendCode();
          return r.error ? fail(r.error) : { ok: true };
        } catch (e) {
          return fail(e);
        }
      },

      async signOut() {
        setFlow(null);
        setTarget(null);
        await clerk.signOut();
      },

      getToken: async () => (await getToken()) ?? null,
    };
  }, [signIn, signUp, isLoaded, isSignedIn, getToken, user, pending, flow, verified, clerk]);

  return <AuthContext.Provider value={adapter}>{children}</AuthContext.Provider>;
}
