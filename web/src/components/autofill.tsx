import { createContext, useContext } from 'react';

/**
 * Prototype convenience: when on, tapping an empty field fills it with a
 * sample value so testers can move through flows without typing. The
 * prototype turns it on; plain screen stories leave it off.
 */
export const AutofillContext = createContext(false);

/** Sample values, one per kind of field. */
export const SAMPLES = {
  name: 'Jordan Tester',
  firstName: 'Jordan',
  lastName: 'Tester',
  email: 'tester@handicapfollower.app',
  /** A fictional 555-01xx number (never a real line). */
  phone: '2015550123',
  /** MMDDYYYY */
  birthday: '05011990',
  handle: 'jordan',
  code: '123456',
  search: 'Nick',
  comment: 'Tailing this one — the hook at +3.5 matters.',
  take: 'Line is still +3.5 at DraftKings, grabbing it before it moves.',
  feedback: 'Loved the live replay. I’d want to see his record on teasers before tailing.',
} as const;

/**
 * `onFocus` handler: fills the field with `sample` if it's empty and autofill is on.
 * Use with a controlled input: `onFocus={autofill(value, setValue, SAMPLES.email)}`.
 */
export function useAutofill() {
  const on = useContext(AutofillContext);
  return (value: string, set: (v: string) => void, sample: string) => () => {
    if (on && !value) set(sample);
  };
}
