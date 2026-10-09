/**
 * Non-visual helpers for log-in and sign-up: phone/email/code formatting and
 * masking, the resend countdown, and the birthday / handle / PIN rules. Pure
 * functions (plus one hook), so they're unit-tested in format.test.ts.
 */
import { useCallback, useEffect, useState } from 'react';

/** How long before "Resend code" unlocks, in seconds. */
export const RESEND_AFTER = 59;
export const CODE_LENGTH = 6;
export const PIN_LENGTH = 4;
/** Wrong PINs allowed before the PIN locks (the server enforces the same number). */
export const PIN_MAX_ATTEMPTS = 5;
/** Coming back to the app after this long in the background asks for the PIN again. */
export const RELOCK_AFTER_MS = 5 * 60 * 1000;
export const MIN_AGE = 21;

export type InfoMode = 'phone' | 'email';

/** What the user typed on the first screen: 10 US digits, or an email address. */
export interface Identifier {
  kind: InfoMode;
  value: string;
}

export const onlyDigits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max);

/** "jordan@example.com" → "j•••••@example.com" */
export function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name[0]}${'•'.repeat(Math.max(3, Math.min(name.length - 1, 6)))}@${domain}`;
}

/** "5550104821" (or "+15550104821") → "(•••) •••-4821" */
export function maskPhone(phone: string) {
  const d = phone.replace(/\D/g, '');
  return `(•••) •••-${d.slice(-4)}`;
}

export const maskIdentifier = (id: Identifier) => (id.kind === 'email' ? maskEmail(id.value) : maskPhone(id.value));

/** "046148" → "046-148" (partial input stays partial: "04" → "04", "0461" → "046-1"). */
export function formatCode(digits: string) {
  return digits.length > 3 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
}

/** "5550104821" → "(555) 010-4821", formatting as the user types. */
export function formatPhone(digits: string) {
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** Typed phone → 10 national digits. Drops a leading country code 1 ("+1 (201) 555-0100", "12015550100"). */
export function phoneDigits(typed: string) {
  const d = typed.replace(/\D/g, '');
  return (d.length === 11 && d.startsWith('1') ? d.slice(1) : d).slice(0, 10);
}

/** "2015550100" → "+12015550100" (US only for now). */
export const toE164 = (digits: string) => `+1${digits}`;

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
/** 10 digits, and a real-looking US number: area code and exchange can't start with 0 or 1. */
export const isPhone = (digits: string) => /^[2-9]\d{2}[2-9]\d{6}$/.test(digits);

/** Counts down once a second to 0. `restart()` starts it over. */
export function useCountdown(from: number) {
  const [left, setLeft] = useState(from);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  const restart = useCallback(() => setLeft(from), [from]);
  return [left, restart] as const;
}

/**
 * What screen readers hear about the countdown. The visible number ticks every
 * second; announcing every tick would be noise, so this only changes a few times.
 */
export function countdownAnnouncement(secondsLeft: number) {
  if (secondsLeft <= 0) return 'You can request another code now.';
  if (secondsLeft > 30) return 'You can request another code in under a minute.';
  return 'You can request another code in under 30 seconds.';
}

// ---- birthday ---------------------------------------------------------------------------

/** A calendar date with no time zone (what a birthday is). */
export interface Ymd {
  y: number;
  m: number; // 1–12
  d: number;
}

/** Today in the user's own time zone. */
export function localToday(now = new Date()): Ymd {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

/** "MMDDYYYY" digits → a real calendar date, or null (Feb 30, month 13, partial input…). */
export function parseBirthday(digits: string): Ymd | null {
  if (!/^\d{8}$/.test(digits)) return null;
  const m = Number(digits.slice(0, 2));
  const d = Number(digits.slice(2, 4));
  const y = Number(digits.slice(4));
  if (m < 1 || m > 12 || d < 1 || y < 1900) return null;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > days) return null;
  return { y, m, d };
}

const cmp = (a: Ymd, b: Ymd) => a.y - b.y || a.m - b.m || a.d - b.d;

/** Whole years between `birth` and `today` (both calendar dates). */
export function ageOn(birth: Ymd, today: Ymd) {
  let age = today.y - birth.y;
  if (today.m < birth.m || (today.m === birth.m && today.d < birth.d)) age -= 1;
  return age;
}

export type BirthdayCheck = { ok: true; birth: Ymd; age: number } | { ok: false; reason: 'incomplete' | 'invalid' | 'future' };

/** Is this a valid past date? (Age is checked by the caller so under-21 gets its own screen.) */
export function checkBirthday(digits: string, today: Ymd = localToday()): BirthdayCheck {
  if (digits.length < 8) return { ok: false, reason: 'incomplete' };
  const birth = parseBirthday(digits);
  if (!birth) return { ok: false, reason: 'invalid' };
  if (cmp(birth, today) >= 0) return { ok: false, reason: 'future' };
  return { ok: true, birth, age: ageOn(birth, today) };
}

/** "05011990" → "05/01/1990", partial input stays partial ("0501" → "05/01"). */
export function formatBirthday(digits: string) {
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** { y: 1990, m: 5, d: 1 } → "1990-05-01" (Postgres date). */
export const toIsoDate = (b: Ymd) => `${b.y}-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}`;

// ---- handle -------------------------------------------------------------------------------

/** Same rule as the database check on profiles.handle. */
export const HANDLE_RE = /^[a-z][a-z0-9_]{2,19}$/;
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;

/** As typed: lowercase, no "@", no spaces, only allowed characters, capped at 20. */
export function normalizeHandle(typed: string) {
  return typed
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, HANDLE_MAX);
}

export type HandleProblem = 'empty' | 'short' | 'start';
/** Answer from the availability check. */
export type HandleCheck = 'available' | 'taken' | 'error';

/** Why a (normalized) handle can't be used yet, or null if it's well-formed. */
export function handleProblem(h: string): HandleProblem | null {
  if (!h) return 'empty';
  if (!/^[a-z]/.test(h)) return 'start';
  if (h.length < HANDLE_MIN) return 'short';
  return HANDLE_RE.test(h) ? null : 'start';
}

/** A few alternatives for a taken handle, built from the handle and the user's name. */
export function handleSuggestions(taken: string, first = '', last = '', seed = 7): string[] {
  const clean = (s: string) => normalizeHandle(s).replace(/^[^a-z]+/, '');
  const f = clean(first);
  const l = clean(last);
  const base = clean(taken) || f || 'fan';
  const n = (k: number) => String(((seed * 37 + k * 53) % 89) + 10);
  const raw = [
    f && l ? `${f}_${l}` : '',
    f && l ? `${f}${l[0]}` : '',
    `${base}_${n(1)}`,
    `${base}${n(2)}`,
    `the_${base}`,
    `${base}_bets`,
  ];
  const out: string[] = [];
  for (const r of raw) {
    const h = r.slice(0, HANDLE_MAX);
    if (h && h !== taken && HANDLE_RE.test(h) && !out.includes(h)) out.push(h);
    if (out.length === 3) break;
  }
  return out;
}

// ---- PIN -------------------------------------------------------------------------------------

/** The PINs the server refuses (same list as set_pin): all one digit, and a few obvious runs. */
export function isWeakPin(pin: string) {
  return /^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123', '3210', '1212', '2580'].includes(pin);
}

// ---- name --------------------------------------------------------------------------------

export const NAME_MAX = 40;
export const cleanName = (s: string) => s.replace(/\s+/g, ' ').trimStart().slice(0, NAME_MAX);
export const displayNameOf = (first: string, last: string) => `${first.trim()} ${last.trim()}`.trim().slice(0, 60);
