/**
 * The link the share button sends for a bet, in the browser.
 *
 * On Vercel (www.roarbet.app and previews) it's the crawler-readable /s/idea/<id>, whose
 * preview shows the bet's own image. Where there are no functions (the GitHub Pages
 * prototype, served under a sub-path), it falls back to the app's own #/idea/<id> link.
 */
import type { BetIdea, Person } from '../domain/types';
import { appUrl } from '../account/types';
import { fromIdea, shareTarget, shareable } from './card';

export interface ShareTarget {
  url: string;
  title: string;
  text?: string;
}

type Who = Pick<Person, 'id' | 'name' | 'handle' | 'hue' | 'verified'>;

/** What sharing this bet sends, or null when it can't be shared yet (not confirmed). */
export function ideaShareTarget(idea: BetIdea, author: Who, guest?: Who): ShareTarget | null {
  if (!shareable(idea)) return null;
  const card = fromIdea(idea, author, guest);
  const onVercel = typeof window !== 'undefined' && import.meta.env.BASE_URL === '/';
  const t = shareTarget(card, onVercel ? window.location.origin : '');
  return onVercel ? t : { ...t, url: appUrl(`#/idea/${idea.id}`) };
}

/** A post with several bets shares its first confirmed one. */
export const postShareTarget = (ideas: BetIdea[], author: Who): ShareTarget | null => {
  const first = ideas.find(shareable);
  return first ? ideaShareTarget(first, author) : null;
};
