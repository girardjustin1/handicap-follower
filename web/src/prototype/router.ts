import { useCallback, useEffect, useState } from 'react';
import type { NavKey } from '../components/chrome';

/**
 * Log-in / sign-up steps, in flow order. Signed out: welcome → start → code (returning) or
 * name → birthday (→ under21) → handle → code (new). Signed in: pin (create) / unlock, then onboard.
 */
export type AuthStep = 'welcome' | 'start' | 'code' | 'name' | 'birthday' | 'under21' | 'handle' | 'pin' | 'unlock' | 'onboard';

/** Hash routes so every screen has a shareable URL and the browser back button works. */
/** Bottom-nav tabs with their own route; the Account tab is `{ name: 'account' }`. */
export type TabKey = Exclude<NavKey, 'account'>;

export type Route =
  | { name: 'tab'; tab: TabKey }
  /** Board with "My bets" selected (it was the My Bets tab). */
  | { name: 'bets' }
  | { name: 'idea'; id: string }
  | { name: 'capper'; id: string }
  | { name: 'thread'; kind: 'take' | 'moment'; id: string }
  | { name: 'game'; id: string; live?: boolean }
  | { name: 'search' }
  /** Pushed screens: Saved (from Account) and Inbox (the 🔔 in the top bar). Back returns. */
  | { name: 'saved' }
  | { name: 'inbox' }
  | { name: 'account'; page?: AccountPage }
  /** Owner only: confirm, fix or reject the bet ideas the engine wasn't sure about. */
  | { name: 'review' }
  /** Owner only: the notes friends sent from the Feedback sheet. */
  | { name: 'feedback' }
  | { name: 'auth'; step: AuthStep };

/** Account & settings pages under #/account (pushed from the Account tab). */
export type AccountPage = 'personal' | 'security' | 'pin' | 'favorites' | 'privacy' | 'notifications';

const TABS: TabKey[] = ['feed', 'board', 'cappers'];
export const STEPS: AuthStep[] = ['welcome', 'start', 'code', 'name', 'birthday', 'under21', 'handle', 'pin', 'unlock', 'onboard'];
/** Old links from the password era still land somewhere sensible. */
const LEGACY: Record<string, AuthStep> = { login: 'start', signup: 'start', verify: 'code' };

export function parse(hash: string): Route {
  const [, a, b, c] = hash.replace(/^#/, '').split('/');
  if (a === 'idea' && b) return { name: 'idea', id: b };
  if (a === 'capper' && b) return { name: 'capper', id: b };
  if (a === 'thread' && (b === 'take' || b === 'moment') && c) return { name: 'thread', kind: b, id: c };
  if (a === 'game' && b) return { name: 'game', id: b, live: c === 'live' };
  if (a === 'account') return { name: 'account', ...(b === 'security' && c === 'pin' ? { page: 'pin' as const } : ['personal', 'security', 'favorites', 'privacy', 'notifications'].includes(b) ? { page: b as AccountPage } : {}) };
  if (a === 'search') return { name: 'search' };
  if (a === 'review') return { name: 'review' };
  if (a === 'feedback') return { name: 'feedback' };
  if (a === 'saved') return { name: 'saved' };
  if (a === 'bets') return { name: 'bets' };
  // #/inbox was a tab; it's now a pushed screen at the same URL.
  if (a === 'inbox') return { name: 'inbox' };
  if (STEPS.includes(a as AuthStep)) return { name: 'auth', step: a as AuthStep };
  if (LEGACY[a]) return { name: 'auth', step: LEGACY[a] };
  if (TABS.includes(a as TabKey)) return { name: 'tab', tab: a as TabKey };
  return { name: 'tab', tab: 'feed' };
}

export function toHash(r: Route): string {
  switch (r.name) {
    case 'tab':
      return `#/${r.tab}`;
    case 'idea':
    case 'capper':
      return `#/${r.name}/${r.id}`;
    case 'thread':
      return `#/thread/${r.kind}/${r.id}`;
    case 'game':
      return `#/game/${r.id}${r.live ? '/live' : ''}`;
    case 'search':
    case 'review':
    case 'feedback':
    case 'saved':
    case 'inbox':
    case 'bets':
      return `#/${r.name}`;
    case 'account':
      return r.page === 'pin' ? '#/account/security/pin' : `#/account${r.page ? `/${r.page}` : ''}`;
    case 'auth':
      return `#/${r.step}`;
  }
}

let seq = 0;
const newEntry = () => `${Date.now().toString(36)}-${++seq}`;

/**
 * This history entry's key (components/screenMemory): tagged onto history.state the first time
 * the entry is seen, so Back returns to the same key and a new visit gets a new one.
 */
function entryKey(): string {
  const had = (window.history.state as { roarEntry?: string } | null)?.roarEntry;
  if (had) return had;
  const key = newEntry();
  window.history.replaceState({ ...(window.history.state ?? {}), roarEntry: key }, '', window.location.href);
  return key;
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  const [entry, setEntry] = useState<string>(entryKey);
  useEffect(() => {
    const on = () => {
      setRoute(parse(window.location.hash));
      setEntry(entryKey());
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((r: Route) => {
    window.location.hash = toHash(r);
  }, []);
  /** Navigate without leaving a history entry (auth redirects, Board's games / My bets). Same entry. */
  const replace = useCallback((r: Route) => {
    window.history.replaceState(window.history.state, '', toHash(r));
    setRoute(r);
  }, []);
  const back = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else window.location.hash = '#/feed';
  }, []);
  return { route, entry, go, replace, back };
}
