/**
 * Non-visual helpers for the login concept: masking, code formatting, the resend
 * countdown. Kept out of AuthConcept.tsx so that file only exports components.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Person } from '../../domain/types';

/** How long before "Resend code" unlocks, in seconds. */
export const RESEND_AFTER = 59;
export const CODE_LENGTH = 6;
/** In the clickable flows, this code is "wrong" so testers can see the error. */
export const WRONG_CODE = '000000';

/** Prototype autofill values that the shared SAMPLES table doesn't have. */
export const CONCEPT_SAMPLES = { phone: '5550104821' } as const;

export type CodeMethod = 'email' | 'text';
export type InfoMode = 'phone' | 'email';

/** A remembered account on this device. */
export interface RememberedAccount {
  person: Person;
  email: string;
  phone?: string;
}

/** "jordan@example.com" → "j•••••@example.com" */
export function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name[0]}${'•'.repeat(Math.max(3, name.length - 1))}@${domain}`;
}

/** "5550104821" → "(•••) •••-4821" */
export function maskPhone(phone: string) {
  const d = phone.replace(/\D/g, '');
  return `(•••) •••-${d.slice(-4)}`;
}

export const onlyDigits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max);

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

export const isEmail = (s: string) => /^\S+@\S+\.\S+$/.test(s.trim());
export const isPhone = (digits: string) => digits.length === 10;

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
