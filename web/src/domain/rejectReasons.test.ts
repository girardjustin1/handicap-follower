import { describe, expect, it } from 'vitest';
import { noteWithReason, reasonOf } from './rejectReasons';

describe('reject reasons', () => {
  it('saves the reason in front of the note and reads it back', () => {
    expect(noteWithReason('played', ' recap from Sunday ')).toBe('[reason:played] recap from Sunday');
    expect(noteWithReason('duplicate', '')).toBe('[reason:duplicate]');
    expect(noteWithReason(null, 'just a note')).toBe('just a note');
    expect(reasonOf('[reason:played] recap from Sunday')).toEqual({ reason: 'played', note: 'recap from Sunday' });
    expect(reasonOf('[reason:duplicate]')).toEqual({ reason: 'duplicate', note: '' });
  });
  it('old notes and unknown tags have no reason', () => {
    expect(reasonOf('Not a bet')).toEqual({ reason: null, note: 'Not a bet' });
    expect(reasonOf('[reason:bogus] x')).toEqual({ reason: null, note: 'x' });
    expect(reasonOf(null)).toEqual({ reason: null, note: '' });
  });
});
