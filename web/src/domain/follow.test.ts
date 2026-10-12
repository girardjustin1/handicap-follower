import { describe, expect, it } from 'vitest';
import { followedIdeas, pickerOf } from './derive';
import { ideas } from '../fixtures';

const base = ideas[0];
const own = { ...base, id: 'own', handicapperId: 'kostos', attribution: 'own' as const, guestId: undefined };
const guest = { ...base, id: 'guest', handicapperId: 'kostos', attribution: 'guest' as const, guestName: 'Femi Abebefe', guestId: 'abebefe' };
const guestLean = { ...guest, id: 'guest-lean', attribution: 'lean' as const };

describe('what you see: only the people you follow', () => {
  it('a guest’s call belongs to the guest; anything else to the show’s handicapper', () => {
    expect([pickerOf(own), pickerOf(guest), pickerOf(guestLean)]).toEqual(['kostos', 'abebefe', 'abebefe']);
  });

  it('following the host shows his own calls, not his guests’ (the guest’s follow counts)', () => {
    expect(followedIdeas([own, guest, guestLean], ['kostos']).map((i) => i.id)).toEqual(['own']);
    expect(followedIdeas([own, guest, guestLean], ['abebefe']).map((i) => i.id)).toEqual(['guest', 'guest-lean']);
  });

  it('following nobody: nothing', () => {
    expect(followedIdeas([own, guest], [])).toEqual([]);
  });
});
