/**
 * Demo auth + account: the same flow as the real app with fake data and no
 * network. Used by Storybook and whenever no Clerk key is set.
 *
 *   - New vs returning: (201) 555-0188 and jordan@example.com already have an
 *     account, and so does anything you signed up with in this browser. Anything
 *     else goes through sign-up.
 *   - Codes: any 6 digits except 000000.
 *   - Handles: @nick, @kostos and a few staff-looking words are taken.
 *   - Birthday: the real 21+ check.
 *   - PIN: kept in memory. After a reload any PIN works except 0000 (wrong PIN).
 *
 * The signed-in flag and the demo profile are remembered in localStorage so a
 * reload keeps you logged in (and asks for the PIN, like the real app).
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { AuthContext, NO_CODE, NO_CODE_CODE, type AuthAdapter, type AuthUser } from './types';
import { DemoAccountContext, PIN_MESSAGES, SAVE_MESSAGES, type AccountApi, type AccountState, type PinState } from './account';
import { MIN_AGE, PIN_MAX_ATTEMPTS, ageOn, isWeakPin, localToday, normalizeHandle, toE164, type Identifier } from './format';

const SESSION_KEY = 'hf-prototype-session';
const PROFILE_KEY = 'hf-prototype-profile';
const KNOWN_KEY = 'hf-prototype-accounts';
const ID_KEY = 'hf-prototype-identifier';

const read = (k: string) => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) window.localStorage.removeItem(k);
    else window.localStorage.setItem(k, v);
  } catch {
    /* private mode: just won't persist */
  }
};

interface DemoProfile {
  handle: string;
  displayName: string;
  first: string;
  last: string;
}

const JORDAN: DemoProfile = { handle: 'jordan_t', displayName: 'Jordan Tester', first: 'Jordan', last: 'Tester' };
const FIXED_ACCOUNTS = ['phone:2015550188', 'email:jordan@example.com'];
const DEMO_TAKEN = ['nick', 'kostos', 'thekostos', 'femi', 'admin', 'support', 'engine', 'handicapper'];

const keyOf = (id: Identifier) => `${id.kind}:${id.value}`;
const knownAccounts = (): string[] => {
  try {
    return [...FIXED_ACCOUNTS, ...(JSON.parse(read(KNOWN_KEY) ?? '[]') as string[])];
  } catch {
    return FIXED_ACCOUNTS;
  }
};
const readIdentifier = (): Identifier | null => {
  try {
    return JSON.parse(read(ID_KEY) ?? 'null') as Identifier | null;
  } catch {
    return null;
  }
};
const readProfile = (): DemoProfile | null => {
  try {
    return JSON.parse(read(PROFILE_KEY) ?? 'null') as DemoProfile | null;
  } catch {
    return null;
  }
};

/** Feels like a network round-trip so the busy states show. */
const DELAY_MS = 700;
const wait = <T,>(v: T, ms = DELAY_MS) => new Promise<T>((r) => setTimeout(() => r(v), ms));

/** Starting state for stories: signed in or not, with or without a profile / PIN. */
export interface DemoSeed {
  signedIn: boolean;
  /** Has a saved profile + birthday (default: true when signed in). */
  profile?: boolean;
  pin?: PinState;
}

export function DemoAuthProvider({ seed, children }: { seed?: DemoSeed; children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(() => seed?.signedIn ?? read(SESSION_KEY) === '1');
  const [profile, setProfile] = useState<DemoProfile | null>(() => {
    if (seed) return seed.signedIn && seed.profile !== false ? JORDAN : null;
    return read(SESSION_KEY) === '1' ? (readProfile() ?? JORDAN) : null;
  });
  const [pinState, setPinState] = useState<PinState>(() => (seed ? (seed.pin ?? 'set') : read(SESSION_KEY) === '1' ? 'set' : 'none'));
  const pin = useRef<string | null>(null);
  const fails = useRef(0);
  // Who's logged in (the demo has no server to ask after a reload).
  const [pending, setPending] = useState<Identifier | null>(() => (!seed && read(SESSION_KEY) === '1' ? readIdentifier() : null));
  const [flow, setFlowState] = useState<'signIn' | 'signUp' | null>(null);
  const [verified, setVerified] = useState(false);
  const [name, setName] = useState<{ first: string; last: string } | null>(null);
  const setFlow = (f: 'signIn' | 'signUp' | null) => {
    setFlowState(f);
    setVerified(false);
  };

  const auth = useMemo<AuthAdapter>(() => {
    const user: AuthUser | null = signedIn
      ? {
          id: 'me',
          firstName: profile?.first ?? name?.first ?? null,
          lastName: profile?.last ?? name?.last ?? null,
          email: pending?.kind === 'email' ? pending.value : null,
          phone: pending?.kind === 'phone' ? toE164(pending.value) : null,
        }
      : null;
    return {
      kind: 'demo',
      status: signedIn ? 'signedIn' : 'signedOut',
      user,
      pending,
      flow,
      verified,
      start: async (id) => {
        setPending(id);
        const f = knownAccounts().includes(keyOf(id)) ? 'signIn' : 'signUp';
        setFlow(f);
        return wait({ ok: true, flow: f });
      },
      createAccount: async (n) => {
        if (flow !== 'signUp' || !verified || !pending) return { ok: false, error: NO_CODE, code: NO_CODE_CODE };
        await wait(null);
        setName(n);
        write(KNOWN_KEY, JSON.stringify([...knownAccounts().filter((k) => !FIXED_ACCOUNTS.includes(k)), keyOf(pending)]));
        write(SESSION_KEY, '1');
        write(ID_KEY, JSON.stringify(pending));
        setProfile(null);
        setPinState('none');
        setSignedIn(true);
        setFlow(null);
        return { ok: true };
      },
      verifyCode: async (code) => {
        if (!flow || !pending) return { ok: false, error: NO_CODE, code: NO_CODE_CODE };
        if (!/^\d{6}$/.test(code)) return { ok: false, error: 'Enter the 6-digit code.' };
        if (code === '000000') return wait({ ok: false, error: 'That code isn’t right. Check it and try again.', code: 'form_code_incorrect' });
        await wait(null);
        // A sign-up's code only proves the number is theirs; the account comes after the 21+ check.
        if (flow === 'signUp') {
          setVerified(true);
          return { ok: true, next: 'profile' };
        }
        setProfile(readProfile() ?? JORDAN);
        setPinState((s) => (s === 'none' ? 'set' : s));
        write(SESSION_KEY, '1');
        write(ID_KEY, JSON.stringify(pending));
        setSignedIn(true);
        setFlow(null);
        return { ok: true, next: 'in' };
      },
      resendCode: async () => (flow ? wait({ ok: true }) : { ok: false, error: NO_CODE, code: NO_CODE_CODE }),
      signOut: async () => {
        write(SESSION_KEY, null);
        setSignedIn(false);
        setFlow(null);
      },
      getToken: async () => null,
    };
  }, [signedIn, profile, pending, flow, verified, name]);

  const account = useMemo<AccountApi>(() => {
    const state: AccountState = signedIn
      ? { status: 'ready', profile: profile && { handle: profile.handle, displayName: profile.displayName }, complete: !!profile, pin: pinState }
      : { status: 'idle', profile: null, complete: false, pin: 'none' };
    return {
      state,
      checkHandle: async (h) => wait(DEMO_TAKEN.includes(normalizeHandle(h)) ? 'taken' : 'available', 250),
      saveProfile: async ({ handle, displayName, birthdate }) => {
        const [y, m, d] = birthdate.split('-').map(Number);
        if (ageOn({ y, m, d }, localToday()) < MIN_AGE) return wait({ ok: false, error: 'under_21', message: SAVE_MESSAGES.under_21 });
        if (DEMO_TAKEN.includes(handle)) return wait({ ok: false, error: 'handle_taken', message: SAVE_MESSAGES.handle_taken });
        const p: DemoProfile = { handle, displayName, first: name?.first ?? displayName.split(' ')[0], last: name?.last ?? '' };
        await wait(null);
        write(PROFILE_KEY, JSON.stringify(p));
        setProfile(p);
        return { ok: true };
      },
      setPin: async (p) => {
        if (!/^\d{4}$/.test(p)) return { ok: false, error: 'invalid', message: PIN_MESSAGES.invalid };
        if (isWeakPin(p)) return wait({ ok: false, error: 'weak', message: PIN_MESSAGES.weak });
        await wait(null);
        pin.current = p;
        fails.current = 0;
        setPinState('set');
        return { ok: true };
      },
      verifyPin: async (p) => {
        await wait(null, 500);
        if (pinState === 'locked') return { ok: false, locked: true, attemptsLeft: 0, message: PIN_MESSAGES.wrong };
        const right = pin.current ? p === pin.current : p !== '0000';
        if (right) {
          fails.current = 0;
          return { ok: true };
        }
        fails.current += 1;
        const left = Math.max(PIN_MAX_ATTEMPTS - fails.current, 0);
        if (left === 0) setPinState('locked');
        return { ok: false, locked: left === 0, attemptsLeft: left, message: PIN_MESSAGES.wrong };
      },
      reload: () => {},
    };
  }, [signedIn, profile, pinState, name]);

  return (
    <AuthContext.Provider value={auth}>
      <DemoAccountContext.Provider value={account}>{children}</DemoAccountContext.Provider>
    </AuthContext.Provider>
  );
}
