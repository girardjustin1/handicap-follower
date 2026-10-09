import { describe, expect, it } from 'vitest';
import { HANDLE_RE, handleCandidate, handleFromEmail } from './handle';

describe('profile handles', () => {
  it.each([
    ['jordan@example.com', 'jordan'],
    ['Jordan.Tester+bets@example.com', 'Jordan_Tester_bets'],
    ['e2e+clerk_test1760000000@example.com', 'e2e_clerk_test1760000000'],
    ['a@example.com', 'a_fan'],
    ['++@example.com', 'fan'],
    ['x'.repeat(40) + '@example.com', 'x'.repeat(30)],
  ])('%s → %s', (email, handle) => {
    expect(handleFromEmail(email)).toBe(handle);
    expect(handleFromEmail(email)).toMatch(HANDLE_RE);
  });

  it('makes valid, distinct candidates when the handle is taken', () => {
    const base = 'x'.repeat(30);
    const tries = Array.from({ length: 8 }, (_, i) => handleCandidate(base, i));
    for (const t of tries) expect(t).toMatch(HANDLE_RE);
    expect(new Set(tries.slice(0, 5)).size).toBe(5);
    expect(handleCandidate('jordan', 1)).toBe('jordan_2');
  });
});
