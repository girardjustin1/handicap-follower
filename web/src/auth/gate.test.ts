import { describe, expect, it } from 'vitest';
import { gate, type GateInput } from './gate';

const ready = { status: 'ready', profile: { handle: 'jordan_t', displayName: 'Jordan Tester' }, complete: true, pin: 'set' } as const;
const base: GateInput = { status: 'signedIn', account: ready, unlocked: true, freshLogin: false, forgotPin: false, newAccount: false, lockedOut: false, draftReady: false, codeSent: false, verified: false };
const at = (o: Partial<GateInput>) => gate({ ...base, ...o });

describe('auth gate', () => {
  it('sends signed-out visitors to the welcome screen', () => {
    expect(at({ status: 'signedOut' })).toMatchObject({ kind: 'steps', target: 'welcome' });
    expect(at({ status: 'signedOut', lockedOut: true })).toEqual({ kind: 'steps', allowed: ['unlock'], target: 'unlock' });
  });
  it('opens each signed-out step only once its turn has come', () => {
    expect(at({ status: 'signedOut' })).toEqual({ kind: 'steps', allowed: ['welcome', 'start'], target: 'welcome' });
    expect(at({ status: 'signedOut', codeSent: true })).toEqual({ kind: 'steps', allowed: ['welcome', 'start', 'code'], target: 'code' });
    const verified = at({ status: 'signedOut', codeSent: true, verified: true });
    expect(verified).toMatchObject({ kind: 'steps', target: 'name' });
    expect(verified.kind === 'steps' && verified.allowed).toEqual(['welcome', 'start', 'name', 'birthday', 'under21', 'handle']);
    expect(at({ status: 'signedOut', codeSent: true, verified: true, draftReady: true })).toMatchObject({ target: 'handle' });
    // The demo's Jump to may open any of them.
    expect(at({ status: 'signedOut', anyStep: true })).toMatchObject({ allowed: ['welcome', 'start', 'code', 'name', 'birthday', 'under21', 'handle'] });
  });
  it('finishes the profile before anything else', () => {
    const noProfile = { ...ready, profile: null, complete: false };
    expect(at({ account: noProfile })).toMatchObject({ kind: 'steps', target: 'name' });
    expect(at({ account: noProfile, draftReady: true })).toMatchObject({ kind: 'steps', target: 'handle' });
  });
  it('asks for a PIN: create when there is none, unlock when locked in this tab', () => {
    expect(at({ account: { ...ready, pin: 'none' } })).toMatchObject({ target: 'pin' });
    expect(at({ unlocked: false })).toMatchObject({ target: 'unlock' });
  });
  it('only lets a fresh code log-in reset a locked or forgotten PIN', () => {
    expect(at({ account: { ...ready, pin: 'locked' } })).toEqual({ kind: 'lockout' });
    expect(at({ account: { ...ready, pin: 'locked' }, freshLogin: true })).toMatchObject({ target: 'pin' });
    expect(at({ forgotPin: true, freshLogin: true, unlocked: false })).toMatchObject({ target: 'pin' });
  });
  it('onboards new accounts after the PIN, then lets them in', () => {
    expect(at({ newAccount: true })).toMatchObject({ target: 'onboard' });
    expect(at({ newAccount: true, unlocked: false })).toMatchObject({ target: 'unlock' });
    expect(at({})).toEqual({ kind: 'in' });
  });
  it('waits for the session and the account to load', () => {
    expect(at({ status: 'loading' })).toEqual({ kind: 'wait' });
    expect(at({ account: { ...ready, status: 'loading' } })).toEqual({ kind: 'wait' });
  });
});
