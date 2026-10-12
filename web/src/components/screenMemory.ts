/**
 * What a screen looked like when you left it (its tab, filter, scroll), so Back returns to it as
 * it was. The app gives every history entry its own key (prototype/router.ts) and provides it
 * here; a screen's remembered state belongs to that entry, so a fresh visit to the same page
 * starts clean and Back finds what you left. Without a provider (Storybook) it is plain state.
 */
import { createContext, useCallback, useContext, useState } from 'react';

/** The current history entry's key, or null (nothing is remembered). */
export const ScreenMemory = createContext<string | null>(null);

/** Entries kept: enough for any back stack someone walks; the oldest are dropped. */
const KEEP = 60;
const store = new Map<string, Map<string, unknown>>();

export function recall<T>(entry: string | null, name: string): T | undefined {
  return entry ? (store.get(entry)?.get(name) as T | undefined) : undefined;
}

export function remember(entry: string | null, name: string, value: unknown) {
  if (!entry) return;
  let bucket = store.get(entry);
  if (!bucket) {
    bucket = new Map();
    store.set(entry, bucket);
    while (store.size > KEEP) store.delete(store.keys().next().value!);
  }
  bucket.set(name, value);
}

/** useState that the current history entry remembers (`name` is unique within a screen). */
export function useRemembered<T>(name: string, initial: T | (() => T)): [T, (v: T) => void] {
  const entry = useContext(ScreenMemory);
  const [value, setValue] = useState<T>(() => {
    const had = entry ? store.get(entry)?.has(name) : false;
    return had ? (recall<T>(entry, name) as T) : typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  const set = useCallback((v: T) => {
    setValue(v);
    remember(entry, name, v);
  }, [entry, name]);
  return [value, set];
}

/** For tests: forget everything. */
export const forgetAll = () => store.clear();
