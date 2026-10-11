/**
 * The link the share button sends for a bet or a profile, in the browser.
 *
 * On Vercel (www.roarbet.app and previews) it's the crawler-readable /s/idea/<id> or
 * /s/capper/<slug>, whose preview shows its own image. Where there are no functions (the GitHub
 * Pages prototype, served under a sub-path), it falls back to the app's own # link.
 */
import type { BetIdea, Handicapper, Person } from '../domain/types';
import { appUrl } from '../account/types';
import { fromIdea, shareTarget, shareable } from './card';
import { capperFromProfile, capperShareTarget } from './capper';

export interface ShareTarget {
  url: string;
  title: string;
  text?: string;
}

type Who = Pick<Person, 'id' | 'name' | 'handle' | 'hue' | 'verified'>;

const onVercel = () => typeof window !== 'undefined' && import.meta.env.BASE_URL === '/';

/** What sharing this bet sends, or null when it can't be shared yet (not confirmed). */
export function ideaShareTarget(idea: BetIdea, author: Who, guest?: Who): ShareTarget | null {
  if (!shareable(idea)) return null;
  const card = fromIdea(idea, author, guest);
  const t = shareTarget(card, onVercel() ? window.location.origin : '');
  return onVercel() ? t : { ...t, url: appUrl(`#/idea/${idea.id}`) };
}

/** A post with several bets shares its first confirmed one. */
export const postShareTarget = (ideas: BetIdea[], author: Who): ShareTarget | null => {
  const first = ideas.find(shareable);
  return first ? ideaShareTarget(first, author) : null;
};

/** What sharing a handicapper's profile sends: its preview shows their photo and record. */
export function capperShareLink(h: Pick<Handicapper, 'id' | 'name' | 'handle' | 'hue' | 'verified' | 'tagline'>, ideas: BetIdea[]): ShareTarget {
  const t = capperShareTarget(capperFromProfile(h, ideas), onVercel() ? window.location.origin : '');
  return onVercel() ? t : { ...t, url: appUrl(`#/capper/${h.id}`) };
}
