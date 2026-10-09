/**
 * Real account settings: Clerk for who you are and how you log in (name, photo,
 * phones/emails, sessions, re-verification), Supabase for the app's own data
 * (handle, 21+ flag, PIN, settings, favorites). Only main.tsx imports this, so
 * Storybook never loads Clerk.
 *
 * Clerk calls used (checked against @clerk/shared 4.39 types):
 *   user.update · user.setProfileImage · user.createEmailAddress / createPhoneNumber
 *   → resource.prepareVerification → attemptVerification · resource.destroy
 *   user.getSessions → session.revoke
 *   session.startVerification → prepareFirstFactorVerification → attemptFirstFactorVerification
 * Sensitive Clerk calls can fail with `session_reverification_required`; those
 * return `reverify: true` so the screen asks for a code and retries.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSession, useUser } from '@clerk/react';
import type { EmailAddressResource, PhoneNumberResource, SessionWithActivitiesResource } from '@clerk/react/types';
import {
  AccountSettingsContext,
  HANDLE_RULE,
  MESSAGES,
  isLastLogin,
  normalizeHandle,
  type AccountSettingsApi,
  type AccountSnapshot,
  type Contact,
  type Result,
} from './types';
import {
  deleteFavorite,
  handleAvailable,
  insertFavorite,
  loadAccountRows,
  rpcSetPin,
  rpcVerifyPin,
  saveDisplayName,
  saveHandle,
  saveSettings,
  settingsConfigured,
  settingsDb,
  type AccountRows,
} from '../live/settings';

interface ApiError {
  code?: string;
  message?: string;
  longMessage?: string;
}

const FRIENDLY: Record<string, string> = {
  form_code_incorrect: MESSAGES.codeWrong,
  verification_expired: 'That code has expired. Send a new one.',
  verification_failed: 'Too many wrong tries with that code. Send a new one.',
  form_identifier_exists: 'That’s already on an account.',
  form_param_format_invalid: 'That doesn’t look right. Check it and try again.',
  too_many_requests: 'Too many tries. Wait a minute, then try again.',
  session_reverification_required: 'Confirm it’s you with a code first.',
};

function errorsOf(e: unknown): ApiError[] {
  if (!e || typeof e !== 'object') return [];
  const list = (e as { errors?: ApiError[] }).errors;
  return list?.length ? list : [e as ApiError];
}

function fail(e: unknown): { ok: false; error: string; reverify?: boolean } {
  const list = errorsOf(e);
  const reverify = list.some((x) => x.code === 'session_reverification_required');
  const first = list[0] ?? {};
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const error = offline ? MESSAGES.offline : (first.code && FRIENDLY[first.code]) || first.longMessage || first.message || 'Something went wrong. Try again.';
  return reverify ? { ok: false, error, reverify } : { ok: false, error };
}

const OK: Result = { ok: true };

export function ClerkAccountSettingsProvider({ children }: { children: ReactNode }) {
  const { user, isLoaded } = useUser();
  const { session } = useSession();
  const userId = user?.id ?? null;
  const on = settingsConfigured && !!userId;

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const getToken = useCallback(async () => (sessionRef.current ? await sessionRef.current.getToken() : null), []);
  const db = useCallback(() => settingsDb(getToken), [getToken]);

  const [rows, setRows] = useState<(AccountRows & { for: string }) | null>(null);
  const [loadError, setLoadError] = useState<{ for: string; message: string } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!on || !userId) return;
    let live = true;
    loadAccountRows(db(), userId)
      .then((r) => {
        if (!live) return;
        setRows({ ...r, for: userId });
        setLoadError(null);
      })
      .catch((e: Error) => live && setLoadError({ for: userId, message: e.message || MESSAGES.offline }));
    return () => {
      live = false;
    };
  }, [on, userId, version, db]);

  const pending = useRef<EmailAddressResource | PhoneNumberResource | null>(null);
  const reverifyWith = useRef<'phone_code' | 'email_code' | null>(null);
  const sessions = useRef(new Map<string, SessionWithActivitiesResource>());

  const api = useMemo<AccountSettingsApi>(() => {
    const contacts: Contact[] = user
      ? [
          ...user.phoneNumbers.map((p) => ({
            id: p.id,
            kind: 'phone' as const,
            value: p.phoneNumber,
            verified: p.verification?.status === 'verified',
            primary: p.id === user.primaryPhoneNumberId,
          })),
          ...user.emailAddresses.map((e) => ({
            id: e.id,
            kind: 'email' as const,
            value: e.emailAddress,
            verified: e.verification?.status === 'verified',
            primary: e.id === user.primaryEmailAddressId,
          })),
        ].filter((c) => c.verified)
      : [];
    const mine = rows && rows.for === userId ? rows : null;
    const status: AccountSnapshot['status'] = !isLoaded || !user ? 'loading' : loadError?.for === userId ? 'error' : mine || !settingsConfigured ? 'ready' : 'loading';
    const account: AccountSnapshot = {
      status,
      error: loadError?.for === userId ? loadError.message : undefined,
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      handle: mine?.handle ?? null,
      photoUrl: user?.hasImage ? user.imageUrl : null,
      ageVerified: mine?.ageVerified ?? null,
      contacts,
      pin: mine?.pin ?? 'unavailable',
      lock: mine?.lock ?? true,
      favorites: mine?.favorites ?? [],
      privacy: mine?.privacy ?? { showVotes: false, findableByHandle: true },
      inviteUrl: typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`,
    };
    const patchRows = (p: Partial<AccountRows>) => setRows((r) => (r && r.for === userId ? { ...r, ...p } : r));
    const noUser = { ok: false as const, error: 'You’re signed out. Log in again.' };

    return {
      kind: 'real',
      account,
      reload,

      async rename(first, last) {
        if (!user) return noUser;
        if (!first.trim()) return { ok: false, error: 'Enter your first name.' };
        try {
          await user.update({ firstName: first.trim(), lastName: last.trim() });
        } catch (e) {
          return fail(e);
        }
        if (on) {
          const err = await saveDisplayName(db(), user.id, `${first.trim()} ${last.trim()}`.trim());
          if (err) return { ok: false, error: `Your name changed for log-in, but not on your profile: ${err}` };
          patchRows({ displayName: `${first.trim()} ${last.trim()}`.trim() });
        }
        return OK;
      },

      async checkHandle(typed) {
        const h = normalizeHandle(typed);
        if (h === account.handle) return 'yours';
        if (!HANDLE_RULE.test(h)) return 'invalid';
        if (!on) return 'error';
        const free = await handleAvailable(db(), h);
        return free === null ? 'error' : free ? 'available' : 'taken';
      },

      async setHandle(typed) {
        if (!user || !on) return noUser;
        const h = normalizeHandle(typed);
        if (!HANDLE_RULE.test(h)) return { ok: false, error: MESSAGES.handleInvalid };
        const err = await saveHandle(db(), user.id, h);
        if (err) return { ok: false, error: err };
        patchRows({ handle: h });
        return OK;
      },

      async setPhoto(file) {
        if (!user) return noUser;
        try {
          await user.setProfileImage({ file });
          await user.reload();
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async addContact(kind, value) {
        if (!user) return noUser;
        try {
          if (pending.current) await pending.current.destroy().catch(() => {});
          pending.current = null;
          if (kind === 'email') {
            const r = await user.createEmailAddress({ email: value.trim() });
            await r.prepareVerification({ strategy: 'email_code' });
            pending.current = r;
          } else {
            const r = await user.createPhoneNumber({ phoneNumber: value });
            await r.prepareVerification();
            pending.current = r;
          }
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async verifyContact(code) {
        const r = pending.current;
        if (!r || !user) return { ok: false, error: 'There’s no code waiting. Start again.' };
        try {
          const v = await r.attemptVerification({ code });
          if (v.verification?.status !== 'verified') return { ok: false, error: MESSAGES.codeWrong };
          pending.current = null;
          await user.reload();
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async resendContactCode() {
        const r = pending.current;
        if (!r) return { ok: false, error: 'There’s no code waiting. Start again.' };
        try {
          if ('emailAddress' in r) await r.prepareVerification({ strategy: 'email_code' });
          else await r.prepareVerification();
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async cancelContact() {
        const r = pending.current;
        pending.current = null;
        if (r && r.verification?.status !== 'verified') {
          await r.destroy().catch(() => {});
          await user?.reload().catch(() => {});
        }
      },

      async removeContact(id) {
        if (!user) return noUser;
        if (isLastLogin(contacts, id)) return { ok: false, error: MESSAGES.lastContact };
        const phone = user.phoneNumbers.find((p) => p.id === id);
        const email = user.emailAddresses.find((e) => e.id === id);
        const target = phone ?? email;
        if (!target) return { ok: false, error: 'That’s already gone.' };
        try {
          // Clerk won't delete a primary while another of its kind could take over: hand it over first.
          if (phone && phone.id === user.primaryPhoneNumberId) {
            const next = user.phoneNumbers.find((p) => p.id !== id && p.verification?.status === 'verified');
            if (next) await user.update({ primaryPhoneNumberId: next.id });
          }
          if (email && email.id === user.primaryEmailAddressId) {
            const next = user.emailAddresses.find((e) => e.id !== id && e.verification?.status === 'verified');
            if (next) await user.update({ primaryEmailAddressId: next.id });
          }
          await target.destroy();
          await user.reload();
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async startReverify() {
        const s = sessionRef.current;
        if (!s) return noUser;
        try {
          const v = await s.startVerification({ level: 'first_factor' });
          const factors = v.supportedFirstFactors ?? [];
          const phone = factors.find((f) => f.strategy === 'phone_code');
          const email = factors.find((f) => f.strategy === 'email_code');
          if (phone && phone.strategy === 'phone_code') {
            await s.prepareFirstFactorVerification({ strategy: 'phone_code', phoneNumberId: phone.phoneNumberId });
            reverifyWith.current = 'phone_code';
            return { ok: true, to: phone.safeIdentifier };
          }
          if (email && email.strategy === 'email_code') {
            await s.prepareFirstFactorVerification({ strategy: 'email_code', emailAddressId: email.emailAddressId });
            reverifyWith.current = 'email_code';
            return { ok: true, to: email.safeIdentifier };
          }
          return { ok: false, error: 'Add a phone or email first.' };
        } catch (e) {
          return fail(e);
        }
      },

      async verifyReverify(code) {
        const s = sessionRef.current;
        const strategy = reverifyWith.current;
        if (!s || !strategy) return { ok: false, error: 'There’s no code waiting. Start again.' };
        try {
          const v = await s.attemptFirstFactorVerification({ strategy, code });
          if (v.status !== 'complete') return { ok: false, error: MESSAGES.codeWrong };
          reverifyWith.current = null;
          // A fresh token carries the new "verified just now" age (fva) to Supabase.
          await s.getToken({ skipCache: true });
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async checkPin(pin) {
        if (!on) return { ok: false, error: MESSAGES.pinUnavailable };
        const r = await rpcVerifyPin(db(), pin);
        if (!r.ok && r.locked) patchRows({ pin: 'locked' });
        if (!r.ok && r.noPin) patchRows({ pin: 'none' });
        return r.ok ? OK : { ok: false, error: r.error, attemptsLeft: r.attemptsLeft, locked: r.locked };
      },

      async changePin(pin) {
        if (!on) return { ok: false, error: MESSAGES.pinUnavailable };
        const r = await rpcSetPin(db(), pin);
        if (r.ok) {
          patchRows({ pin: 'set' });
          return OK;
        }
        return r.reverify ? { ok: false, error: r.error, reverify: true } : { ok: false, error: r.error };
      },

      async setLock(value) {
        if (!on) return noUser;
        const err = await saveSettings(db(), { app_lock: value });
        if (err) return { ok: false, error: err };
        patchRows({ lock: value });
        return OK;
      },

      async listSessions() {
        if (!user) return noUser;
        try {
          const list = await user.getSessions();
          sessions.current = new Map(list.map((s) => [s.id, s]));
          return {
            ok: true,
            sessions: list
              .filter((s) => s.status === 'active')
              .map((s) => {
                const a = s.latestActivity ?? {};
                const major = a.browserVersion?.split('.')[0];
                return {
                  id: s.id,
                  current: s.id === sessionRef.current?.id,
                  device: a.deviceType || (a.isMobile ? 'Phone' : a.browserName ? 'Computer' : 'Unknown device'),
                  browser: [a.browserName, major].filter(Boolean).join(' '),
                  place: [a.city, a.country].filter(Boolean).join(', ') || null,
                  lastActiveAt: new Date(s.lastActiveAt).toISOString(),
                };
              })
              .sort((x, y) => Number(y.current) - Number(x.current) || y.lastActiveAt.localeCompare(x.lastActiveAt)),
          };
        } catch (e) {
          return fail(e);
        }
      },

      async revokeSession(id) {
        const s = sessions.current.get(id);
        if (!s) return { ok: false, error: 'That device already signed out.' };
        try {
          await s.revoke();
          sessions.current.delete(id);
          return OK;
        } catch (e) {
          return fail(e);
        }
      },

      async addFavorite(slug) {
        if (!user || !on) return noUser;
        const err = await insertFavorite(db(), slug);
        if (err) return { ok: false, error: err };
        setRows((r) => (r && r.for === userId && !r.favorites.includes(slug) ? { ...r, favorites: [slug, ...r.favorites] } : r));
        return OK;
      },

      async removeFavorite(slug) {
        if (!user || !on) return noUser;
        const err = await deleteFavorite(db(), user.id, slug);
        if (err) return { ok: false, error: err };
        setRows((r) => (r && r.for === userId ? { ...r, favorites: r.favorites.filter((f) => f !== slug) } : r));
        return OK;
      },

      async setPrivacy(p) {
        if (!on) return noUser;
        const err = await saveSettings(db(), {
          ...(p.showVotes !== undefined && { show_votes: p.showVotes }),
          ...(p.findableByHandle !== undefined && { findable_by_handle: p.findableByHandle }),
        });
        if (err) return { ok: false, error: err };
        setRows((r) => (r && r.for === userId ? { ...r, privacy: { ...r.privacy, ...p } } : r));
        return OK;
      },
    };
  }, [user, isLoaded, userId, rows, loadError, on, db, reload]);

  return <AccountSettingsContext.Provider value={api}>{children}</AccountSettingsContext.Provider>;
}
