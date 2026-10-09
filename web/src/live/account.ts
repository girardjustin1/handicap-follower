/**
 * The live account (Supabase): profile + private birthday row + PIN, all behind
 * the RPCs in supabase/migrations/20261009200000_handles_birthdays.sql. The
 * client never sees the PIN hash; it reads only whether a PIN is set or locked.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AuthAdapter } from '../auth/types';
import { IDLE, PIN_MESSAGES, SAVE_MESSAGES, type AccountApi, type AccountState, type SaveError } from '../auth/account';
import type { HandleCheck } from '../auth/format';
import { setSupabaseToken, supabase, supabaseConfigured } from './supabase';

interface PrivateRow {
  pin_set_at: string | null;
  pin_locked_until: string | null;
}

const pinOf = (row: PrivateRow | null): AccountState['pin'] => {
  if (!row || !row.pin_set_at) return 'none';
  if (row.pin_locked_until && (row.pin_locked_until === 'infinity' || new Date(row.pin_locked_until).getTime() > Date.now())) return 'locked';
  return 'set';
};

export function useLiveAccount(auth: AuthAdapter, enabled: boolean): AccountApi {
  setSupabaseToken(auth.getToken);
  const on = enabled && supabaseConfigured && auth.kind === 'clerk';
  const userId = on && auth.status === 'signedIn' ? (auth.user?.id ?? null) : null;
  // `for`: whose account this state describes, so a stale one is never shown for another session.
  const [state, setState] = useState<AccountState & { for?: string }>(IDLE);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    (async () => {
      const sb = supabase();
      const [p, pp] = await Promise.all([
        sb.from('profiles').select('handle, display_name').eq('id', userId).maybeSingle(),
        sb.from('profile_private').select('pin_set_at, pin_locked_until').eq('user_id', userId).maybeSingle(),
      ]);
      if (!live) return;
      if (p.error || pp.error) {
        setState({ ...IDLE, status: 'error', error: (p.error ?? pp.error)!.message, for: userId });
        return;
      }
      setState({
        for: userId,
        status: 'ready',
        profile: p.data && { handle: p.data.handle as string, displayName: p.data.display_name as string },
        complete: !!p.data && !!pp.data,
        pin: pinOf(pp.data as PrivateRow | null),
      });
    })().catch((e: Error) => live && setState({ ...IDLE, status: 'error', error: e.message, for: userId }));
    return () => {
      live = false;
    };
  }, [userId, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = useMemo<AccountState>(() => (!userId ? IDLE : state.for === userId ? state : { ...IDLE, status: 'loading' }), [userId, state]);

  return useMemo<AccountApi>(
    () => ({
      state: current,
      async checkHandle(handle) {
        if (!supabaseConfigured) return 'error';
        const { data, error } = await supabase().rpc('handle_available', { handle });
        if (error) return 'error';
        return (data ? 'available' : 'taken') as HandleCheck;
      },
      async saveProfile({ handle, displayName, birthdate }) {
        try {
          const { data, error } = await supabase().rpc('save_my_profile', { p_handle: handle, p_display_name: displayName, p_birthdate: birthdate });
          if (error) return { ok: false, error: 'failed', message: SAVE_MESSAGES.failed };
          const r = data as { ok: boolean; error?: string };
          if (!r.ok) {
            const err = (r.error && r.error in SAVE_MESSAGES ? r.error : 'failed') as SaveError;
            return { ok: false, error: err, message: SAVE_MESSAGES[err] };
          }
          setState((s) => ({ ...s, status: 'ready', profile: { handle, displayName }, complete: true }));
          return { ok: true };
        } catch {
          return { ok: false, error: 'failed', message: SAVE_MESSAGES.failed };
        }
      },
      async setPin(pin) {
        try {
          const { data, error } = await supabase().rpc('set_pin', { pin });
          if (error) return { ok: false, error: 'failed', message: PIN_MESSAGES.failed };
          const r = data as { ok: boolean; error?: string };
          if (!r.ok) {
            const err = r.error === 'weak' || r.error === 'invalid' || r.error === 'reauth_required' ? r.error : 'failed';
            return { ok: false, error: err, message: PIN_MESSAGES[err] };
          }
          setState((s) => ({ ...s, pin: 'set' }));
          return { ok: true };
        } catch {
          return { ok: false, error: 'failed', message: PIN_MESSAGES.failed };
        }
      },
      async verifyPin(pin) {
        try {
          const { data, error } = await supabase().rpc('verify_pin', { pin });
          if (error) return { ok: false, locked: false, attemptsLeft: null, message: PIN_MESSAGES.offline };
          const r = data as { ok: boolean; locked?: boolean; attempts_left?: number; error?: string };
          if (r.ok) return { ok: true };
          if (r.error === 'no_pin') {
            setState((s) => ({ ...s, pin: 'none' }));
            return { ok: false, locked: false, attemptsLeft: null, message: 'You don’t have a PIN yet. Create one.' };
          }
          if (r.locked) setState((s) => ({ ...s, pin: 'locked' }));
          return { ok: false, locked: !!r.locked, attemptsLeft: r.attempts_left ?? null, message: PIN_MESSAGES.wrong };
        } catch {
          return { ok: false, locked: false, attemptsLeft: null, message: PIN_MESSAGES.offline };
        }
      },
      reload,
    }),
    [current, reload],
  );
}
