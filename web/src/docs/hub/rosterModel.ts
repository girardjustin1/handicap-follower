/**
 * The roster's data, worked out once: each database row joined to the photo and banner the app
 * ships, plus every total the page quotes. Kept apart from the components so the numbers and the
 * list can never disagree.
 */
import { handicappers as appProfiles } from '../../fixtures';
import type { Handicapper } from '../../domain/types';
import { ROSTER, ROSTER_READ_ON, type RosterRow } from './roster.data';

export interface RosterEntry extends RosterRow {
  person: Handicapper;
  /** A placeholder: a name and a colour, so a guest's picks can be credited before a profile is written. */
  stub: boolean;
  /** False when the handle is only a stand-in (the slug), which is never shown as if it were real. */
  realHandle: boolean;
}

/** One database row as the app shows it: the app's own photo, banner and fallbacks, keyed by slug. */
function toEntry(r: RosterRow): RosterEntry {
  const f = appProfiles.find((h) => h.id === r.slug);
  return {
    ...r,
    stub: !f,
    realHandle: r.handle !== r.slug,
    person: {
      id: r.slug,
      kind: 'handicapper',
      name: r.name,
      handle: r.handle,
      hue: r.hue,
      avatarUrl: f?.avatarUrl,
      bannerUrl: f?.bannerUrl,
      verified: r.verified || !!f?.verified,
      tagline: r.tagline || f?.tagline || '',
      bio: r.bio || f?.bio || '',
      followers: 0,
      following: 0,
      sources: r.sources.length ? r.sources : (f?.sources ?? []),
    },
  };
}

export const ROSTER_ENTRIES: RosterEntry[] = ROSTER.map(toEntry);

export const has = (e: RosterEntry, kind: 'youtube' | 'x') => e.person.sources.some((s) => s.kind === kind);
const sum = (pick: (e: RosterEntry) => number) => ROSTER_ENTRIES.reduce((a, e) => a + pick(e), 0);
export const num = (v: number) => v.toLocaleString('en-US');

/** Everything the page counts, worked out from the rows so the numbers cannot drift from the list. */
export const ROSTER_TOTALS = {
  readOn: ROSTER_READ_ON,
  all: ROSTER_ENTRIES.length,
  written: ROSTER_ENTRIES.filter((e) => !e.stub).length,
  stubs: ROSTER_ENTRIES.filter((e) => e.stub).length,
  photos: ROSTER_ENTRIES.filter((e) => e.person.avatarUrl).length,
  banners: ROSTER_ENTRIES.filter((e) => e.person.bannerUrl).length,
  youtube: ROSTER_ENTRIES.filter((e) => has(e, 'youtube')).length,
  x: ROSTER_ENTRIES.filter((e) => has(e, 'x')).length,
  picks: sum((e) => e.picks),
  graded: sum((e) => e.won + e.lost + e.push),
  pending: sum((e) => e.pending),
  shows: sum((e) => e.episodes),
  appearances: sum((e) => e.appearances),
};

export const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** How many were added on each day (Eastern time), in order. */
export const ROSTER_BY_DAY: { day: string; count: number }[] = [...new Set(ROSTER.map((r) => r.addedOn))]
  .sort()
  .map((d) => ({ day: day(d), count: ROSTER.filter((r) => r.addedOn === d).length }));

/** The day the most were added. */
export const ROSTER_BIGGEST_DAY = ROSTER_BY_DAY.reduce((a, b) => (b.count > a.count ? b : a));
