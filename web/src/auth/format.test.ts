import { describe, expect, it } from 'vitest';
import {
  HANDLE_RE,
  ageOn,
  checkBirthday,
  formatBirthday,
  formatPhone,
  handleProblem,
  handleSuggestions,
  isEmail,
  isPhone,
  isWeakPin,
  maskPhone,
  normalizeHandle,
  phoneDigits,
  toE164,
  toIsoDate,
} from './format';

const today = { y: 2026, m: 10, d: 9 };

describe('birthday and the 21+ gate', () => {
  it('turns 21 on the birthday itself, not the day before', () => {
    expect(ageOn({ y: 2005, m: 10, d: 9 }, today)).toBe(21);
    expect(ageOn({ y: 2005, m: 10, d: 10 }, today)).toBe(20);
    expect(ageOn({ y: 2005, m: 11, d: 1 }, today)).toBe(20);
  });
  it('accepts real past dates only', () => {
    expect(checkBirthday('0501', today)).toEqual({ ok: false, reason: 'incomplete' });
    expect(checkBirthday('02301990', today)).toEqual({ ok: false, reason: 'invalid' });
    expect(checkBirthday('13011990', today)).toEqual({ ok: false, reason: 'invalid' });
    expect(checkBirthday('02292001', today)).toEqual({ ok: false, reason: 'invalid' }); // not a leap year
    expect(checkBirthday('02292000', today)).toMatchObject({ ok: true, age: 26 });
    expect(checkBirthday('10092026', today)).toEqual({ ok: false, reason: 'future' });
    expect(checkBirthday('05011990', today)).toMatchObject({ ok: true, age: 36 });
  });
  it('formats as typed and for Postgres', () => {
    expect(formatBirthday('0501')).toBe('05/01');
    expect(formatBirthday('05011990')).toBe('05/01/1990');
    expect(toIsoDate({ y: 1990, m: 5, d: 1 })).toBe('1990-05-01');
  });
});

describe('phone and email', () => {
  it('formats, normalizes and validates US numbers', () => {
    expect(formatPhone('2015550100')).toBe('(201) 555-0100');
    expect(phoneDigits('+1 (201) 555-0100')).toBe('2015550100');
    expect(toE164('2015550100')).toBe('+12015550100');
    expect(isPhone('2015550100')).toBe(true);
    expect(isPhone('1115550100')).toBe(false);
    expect(maskPhone('+12015550100')).toBe('(•••) •••-0100');
  });
  it('checks emails', () => {
    expect(isEmail('e2e+clerk_test@example.com')).toBe(true);
    expect(isEmail('jordan@example')).toBe(false);
  });
});

describe('handles', () => {
  it('normalizes to the rules as you type', () => {
    expect(normalizeHandle('@Jordan.Tester!')).toBe('jordantester');
    expect(normalizeHandle('x'.repeat(30))).toHaveLength(20);
  });
  it('explains what is wrong', () => {
    expect(handleProblem('')).toBe('empty');
    expect(handleProblem('jo')).toBe('short');
    expect(handleProblem('1jordan')).toBe('start');
    expect(handleProblem('_jordan')).toBe('start');
    expect(handleProblem('jordan_t')).toBeNull();
  });
  it('suggests valid, distinct alternatives', () => {
    const s = handleSuggestions('nick', 'Jordan', 'Tester');
    expect(s).toHaveLength(3);
    for (const h of s) expect(h).toMatch(HANDLE_RE);
    expect(new Set(s).size).toBe(3);
    expect(s).not.toContain('nick');
  });
});

describe('PIN', () => {
  it('refuses the same weak PINs as the server', () => {
    for (const p of ['0000', '1111', '1234', '4321', '0123', '1212', '2580']) expect(isWeakPin(p)).toBe(true);
    for (const p of ['4826', '7391', '1235']) expect(isWeakPin(p)).toBe(false);
  });
});
