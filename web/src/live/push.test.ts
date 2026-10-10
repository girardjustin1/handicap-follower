import { describe, expect, it } from 'vitest';
import { DEFAULT_PUSH_PREFS, prefsFromRow, prefsToRow, pushSupport, urlBase64ToBytes, type PushEnv } from './push';
import { parse, toHash } from '../prototype/router';

const env = (o: Partial<PushEnv> = {}): PushEnv => ({
  prod: true, vapidKey: 'BKey', serviceWorker: true, pushManager: true, notification: true, platform: 'other', standalone: false, ...o,
});

describe('pushSupport', () => {
  it('a production build with a key on a capable browser can subscribe', () => {
    expect(pushSupport(env())).toBe('ok');
    expect(pushSupport(env({ platform: 'android' }))).toBe('ok');
  });
  it('iPhone in a Safari tab: add to the Home Screen first (even though Push looks missing)', () => {
    expect(pushSupport(env({ platform: 'ios', pushManager: false, notification: false }))).toBe('ios-install');
  });
  it('iPhone from the Home Screen works; an old iOS without Push says unsupported', () => {
    expect(pushSupport(env({ platform: 'ios', standalone: true }))).toBe('ok');
    expect(pushSupport(env({ platform: 'ios', standalone: true, pushManager: false }))).toBe('unsupported');
  });
  it('no service worker / Push / Notification → unsupported', () => {
    expect(pushSupport(env({ serviceWorker: false }))).toBe('unsupported');
    expect(pushSupport(env({ notification: false }))).toBe('unsupported');
  });
  it('dev server or no VAPID key → unavailable (never registers a worker)', () => {
    expect(pushSupport(env({ prod: false }))).toBe('unavailable');
    expect(pushSupport(env({ vapidKey: '' }))).toBe('unavailable');
  });
});

describe('VAPID key decoding', () => {
  it('decodes base64url without padding', () => {
    expect([...urlBase64ToBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239]);
  });
  it('a real 65-byte P-256 public key', () => {
    const key = 'BKv48MtC5Bssc3swh6rtymqUlaMXIJmupVefkAyPGly4ZRZnWLujjZd5LqQs0Ur1igD3oOhDxcR3RLs3ikHZzP0';
    const b = urlBase64ToBytes(key);
    expect(b.length).toBe(65);
    expect(b[0]).toBe(4);
  });
});

describe('per-kind switches ⇄ profile_settings', () => {
  it('missing row = defaults (calls, results, line moves, mentions on; daily off)', () => {
    expect(prefsFromRow(null)).toEqual(DEFAULT_PUSH_PREFS);
    expect(DEFAULT_PUSH_PREFS).toEqual({ newCall: true, results: true, lineMoves: true, daily: false, mentions: true });
  });
  it('reads the push_* columns', () => {
    expect(prefsFromRow({ push_new_call: false, push_results: true, push_line_moves: false, push_daily: true })).toEqual({ newCall: false, results: true, lineMoves: false, daily: true, mentions: true });
    expect(prefsFromRow({ push_mentions: false }).mentions).toBe(false);
  });
  it('writes only what changed', () => {
    expect(prefsToRow({ daily: true })).toEqual({ push_daily: true });
    expect(prefsToRow({ mentions: false })).toEqual({ push_mentions: false });
    expect(prefsToRow({ newCall: false, lineMoves: true })).toEqual({ push_new_call: false, push_line_moves: true });
  });
});

describe('route', () => {
  it('#/account/notifications round-trips', () => {
    expect(parse('#/account/notifications')).toEqual({ name: 'account', page: 'notifications' });
    expect(toHash({ name: 'account', page: 'notifications' })).toBe('#/account/notifications');
  });
});
