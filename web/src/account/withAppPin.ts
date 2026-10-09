/**
 * Settings use the app's one PIN: the same AccountApi the unlock screen uses
 * (auth/account.ts — demo in memory, or live/account.ts on the Supabase
 * set_pin / verify_pin functions). So a PIN changed in Security is the PIN the
 * unlock screen asks for, a lock-out from wrong tries logs you out the same
 * way, and a rename or new @handle refreshes the profile the gate shows.
 */
import type { AccountApi } from '../auth/account';
import { MESSAGES, type AccountSettingsApi, type PinStatus } from './types';

export function withAppPin(settings: AccountSettingsApi, app: AccountApi): AccountSettingsApi {
  const st = app.state;
  // Before the app account has loaded we can't say; a failed load means the PIN service is unreachable.
  const pin: PinStatus = st.status === 'ready' ? st.pin : st.status === 'error' ? 'unavailable' : settings.account.pin;
  return {
    ...settings,
    account: { ...settings.account, pin },
    async checkPin(p) {
      const r = await app.verifyPin(p);
      if (r.ok) return { ok: true };
      return { ok: false, error: r.locked ? MESSAGES.pinLocked : r.message, attemptsLeft: r.attemptsLeft ?? undefined, locked: r.locked };
    },
    async changePin(p) {
      const r = await app.setPin(p);
      if (r.ok) return { ok: true };
      return r.error === 'reauth_required' ? { ok: false, error: r.message, reverify: true } : { ok: false, error: r.message };
    },
    async rename(first, last) {
      const r = await settings.rename(first, last);
      if (r.ok) app.reload();
      return r;
    },
    async setHandle(h) {
      const r = await settings.setHandle(h);
      if (r.ok) app.reload();
      return r;
    },
  };
}
