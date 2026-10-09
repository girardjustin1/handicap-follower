/**
 * Demo account settings: the same behaviour as the real app on fixture data,
 * in memory, with no network. Used by Storybook and whenever Clerk isn't configured.
 *
 *   - Codes: any 6 digits except 000000 (wrong code).
 *   - PIN: any 4 digits except 0000 are "your PIN"; weak PINs (1111, 1234…) are refused.
 *   - Handles: @nick, @kostos, @femi and a few staff-looking words are taken.
 *   - Photo: kept as a local object URL; nothing is uploaded.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEMO_ACCOUNT, DEMO_SESSIONS, DEMO_TAKEN } from './fixtures';
import {
  HANDLE_RULE,
  MESSAGES,
  isLastLogin,
  isWeakPin,
  maskContact,
  normalizeHandle,
  type AccountSettingsApi,
  type AccountSnapshot,
  type Contact,
  type DeviceSession,
} from './types';

const DELAY_MS = 600;
const wait = <T>(v: T, ms = DELAY_MS) => new Promise<T>((r) => setTimeout(() => r(v), ms));
const ok = { ok: true } as const;
const fail = (error: string) => ({ ok: false as const, error });
const okCode = (code: string) => /^\d{6}$/.test(code) && code !== '000000';

export interface DemoAccountSeed extends Partial<AccountSnapshot> {
  /** Sessions the Signed-in devices list starts with. */
  sessions?: DeviceSession[];
}

/** Demo favorites on this device (the app with no Clerk key keeps them across reloads). */
const favKey = (k: string) => `hf-prototype-favorites:${k}`;
function readFavorites(k: string): { favorites: string[]; favoritedAt: Record<string, string> } | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(favKey(k)) ?? 'null') as { favorites?: unknown; favoritedAt?: unknown } | null;
    if (!v || !Array.isArray(v.favorites)) return null;
    return { favorites: v.favorites.filter((x): x is string => typeof x === 'string'), favoritedAt: (v.favoritedAt as Record<string, string>) ?? {} };
  } catch {
    return null;
  }
}
function writeFavorites(k: string, favorites: string[], favoritedAt: Record<string, string> = {}) {
  try {
    window.localStorage.setItem(favKey(k), JSON.stringify({ favorites, favoritedAt }));
  } catch {
    /* private mode: won't persist */
  }
}

/**
 * `persistFavoritesFor`: a user id to keep Favorites under in localStorage (the
 * demo app); omitted (Storybook) they're memory only.
 */
export function useDemoAccountSettings(seed?: DemoAccountSeed, persistFavoritesFor?: string | null): AccountSettingsApi {
  const [account, setAccount] = useState<AccountSnapshot>(() => ({ ...DEMO_ACCOUNT, ...seed }));
  const [favFor, setFavFor] = useState<string | null>(null);
  useEffect(() => {
    if (!persistFavoritesFor || favFor === persistFavoritesFor) return;
    const stored = readFavorites(persistFavoritesFor);
    if (stored) setAccount((a) => ({ ...a, ...stored }));
    setFavFor(persistFavoritesFor);
  }, [persistFavoritesFor, favFor]);
  useEffect(() => {
    if (persistFavoritesFor && favFor === persistFavoritesFor) writeFavorites(persistFavoritesFor, account.favorites, account.favoritedAt);
  }, [persistFavoritesFor, favFor, account.favorites, account.favoritedAt]);
  const [sessions, setSessions] = useState<DeviceSession[]>(() => seed?.sessions ?? DEMO_SESSIONS());
  const pending = useRef<Contact | null>(null);
  const tries = useRef(0);

  return useMemo<AccountSettingsApi>(() => {
    const patch = (p: Partial<AccountSnapshot>) => setAccount((a) => ({ ...a, ...p }));
    return {
      kind: 'demo',
      account,
      reload: () => {},

      rename: async (first, last) => {
        if (!first.trim()) return wait(fail('Enter your first name.'));
        await wait(null);
        patch({ firstName: first.trim(), lastName: last.trim() });
        return ok;
      },
      checkHandle: async (typed) => {
        const h = normalizeHandle(typed);
        if (h === account.handle) return 'yours';
        if (!HANDLE_RULE.test(h)) return 'invalid';
        return wait(DEMO_TAKEN.includes(h) ? 'taken' : 'available', 250);
      },
      setHandle: async (typed) => {
        const h = normalizeHandle(typed);
        if (!HANDLE_RULE.test(h)) return fail(MESSAGES.handleInvalid);
        if (DEMO_TAKEN.includes(h)) return wait(fail(MESSAGES.handleTaken));
        await wait(null);
        patch({ handle: h });
        return ok;
      },
      setPhoto: async (file) => {
        await wait(null);
        patch({ photoUrl: file ? URL.createObjectURL(file) : null });
        return ok;
      },

      addContact: async (kind, value) => {
        const v = kind === 'email' ? value.trim().toLowerCase() : value;
        if (account.contacts.some((c) => c.kind === kind && c.value === v)) {
          return wait(fail(kind === 'email' ? 'That email is already on your account.' : 'That phone is already on your account.'));
        }
        await wait(null);
        pending.current = { id: `${kind}-${Date.now()}`, kind, value: v, verified: false, primary: false };
        return ok;
      },
      verifyContact: async (code) => {
        const c = pending.current;
        if (!c) return fail('There’s no code waiting. Start again.');
        if (!okCode(code)) return wait(fail(MESSAGES.codeWrong));
        await wait(null);
        pending.current = null;
        setAccount((a) => ({
          ...a,
          contacts: [...a.contacts, { ...c, verified: true, primary: !a.contacts.some((x) => x.kind === c.kind && x.primary) }],
        }));
        return ok;
      },
      resendContactCode: async () => (pending.current ? wait(ok) : fail('There’s no code waiting. Start again.')),
      cancelContact: async () => {
        pending.current = null;
      },
      removeContact: async (id) => {
        if (isLastLogin(account.contacts, id)) return fail(MESSAGES.lastContact);
        await wait(null);
        setAccount((a) => {
          const gone = a.contacts.find((c) => c.id === id);
          const rest = a.contacts.filter((c) => c.id !== id);
          // Like Clerk: if the primary of that kind goes, the next one of that kind becomes primary.
          if (gone?.primary) {
            const next = rest.find((c) => c.kind === gone.kind);
            if (next) next.primary = true;
          }
          return { ...a, contacts: rest.map((c) => ({ ...c })) };
        });
        return ok;
      },

      startReverify: async () => {
        const to = account.contacts.find((c) => c.kind === 'phone' && c.primary) ?? account.contacts.find((c) => c.primary);
        return wait(to ? { ok: true as const, to: maskContact(to) } : { ok: false as const, error: 'Add a phone or email first.' });
      },
      verifyReverify: async (code) => (okCode(code) ? wait(ok) : wait(fail(MESSAGES.codeWrong))),

      checkPin: async (pin) => {
        await wait(null, 400);
        if (account.pin === 'locked') return { ok: false, error: MESSAGES.pinLocked, locked: true, attemptsLeft: 0 };
        if (pin !== '0000') {
          tries.current = 0;
          return ok;
        }
        tries.current += 1;
        const left = Math.max(5 - tries.current, 0);
        if (left === 0) patch({ pin: 'locked' });
        return { ok: false, error: left === 0 ? MESSAGES.pinLocked : MESSAGES.pinWrong, attemptsLeft: left, locked: left === 0 };
      },
      changePin: async (pin) => {
        if (!/^\d{4}$/.test(pin)) return fail('Use 4 digits.');
        if (isWeakPin(pin)) return wait(fail(MESSAGES.pinWeak));
        await wait(null);
        patch({ pin: 'set' });
        return ok;
      },
      setLock: async (on) => {
        await wait(null, 300);
        patch({ lock: on });
        return ok;
      },

      listSessions: async () => wait({ ok: true as const, sessions }),
      revokeSession: async (id) => {
        await wait(null);
        setSessions((s) => s.filter((x) => x.id !== id));
        return ok;
      },

      addFavorite: async (id) => {
        await wait(null, 300);
        setAccount((a) => (a.favorites.includes(id) ? a : { ...a, favorites: [id, ...a.favorites], favoritedAt: { ...a.favoritedAt, [id]: new Date().toISOString() } }));
        return ok;
      },
      removeFavorite: async (id) => {
        await wait(null, 300);
        setAccount((a) => ({ ...a, favorites: a.favorites.filter((f) => f !== id) }));
        return ok;
      },

      setPrivacy: async (p) => {
        await wait(null, 300);
        setAccount((a) => ({ ...a, privacy: { ...a.privacy, ...p } }));
        return ok;
      },
    };
  }, [account, sessions]);
}
