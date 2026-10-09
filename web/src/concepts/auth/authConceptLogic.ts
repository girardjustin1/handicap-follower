/**
 * Non-visual helpers for the login concept. The shared ones were promoted to
 * src/auth/format.ts when the concept shipped; this file keeps only what the
 * concept's clickable flows need on top.
 */
import type { Person } from '../../domain/types';

export {
  CODE_LENGTH,
  RESEND_AFTER,
  countdownAnnouncement,
  formatCode,
  formatPhone,
  isEmail,
  isPhone,
  maskEmail,
  maskPhone,
  onlyDigits,
  useCountdown,
  type InfoMode,
} from '../../auth/format';

/** In the clickable flows, this code is "wrong" so testers can see the error. */
export const WRONG_CODE = '000000';

/** Prototype autofill values that the shared SAMPLES table doesn't have. */
export const CONCEPT_SAMPLES = { phone: '5550104821' } as const;

export type CodeMethod = 'email' | 'text';

/** A remembered account on this device. */
export interface RememberedAccount {
  person: Person;
  email: string;
  phone?: string;
}
