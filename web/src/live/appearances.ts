/**
 * "On the show": the moments a handicapper is on someone's show, or talked about on it.
 * Rows are handicapper_appearances (written by the engine's `pnpm appearances` from the
 * captions), each with its episode. Signed-in users read them (RLS `authenticated`); the
 * demo uses the fixtures (fx.appearances: Ken Barkley's three real mentions).
 */
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Appearance } from '../domain/types';
import * as fx from '../fixtures';
import { LiveDataError, rowToEpisode, slugLookup, type SlugOf } from './bets';
import type { EpisodeRow, HandicapperRefRow } from './rows';
import { supabase } from './supabase';

export interface AppearanceRow {
  id: string;
  handicapper_id: string;
  t_seconds: number;
  kind: 'on_air' | 'mentioned';
  quote: string;
  episodes: EpisodeRow | null;
}

const ms = (iso: string) => new Date(iso).getTime();

/** A row → an Appearance; a row whose episode isn't visible is dropped (null). */
export function rowToAppearance(r: AppearanceRow, slugOf: SlugOf): Appearance | null {
  if (!r.episodes) return null;
  return { id: r.id, handicapperId: slugOf(r.handicapper_id), episode: rowToEpisode(r.episodes, slugOf), t: r.t_seconds, kind: r.kind === 'on_air' ? 'on_air' : 'mentioned', quote: r.quote };
}

/** Newest broadcast first; within one, in the order they were said. */
export const appearanceOrder = (a: Appearance, b: Appearance) => ms(b.episode.startedAt) - ms(a.episode.startedAt) || a.t - b.t;

export function assembleAppearances(rows: AppearanceRow[], handicappers: HandicapperRefRow[]): Appearance[] {
  const slugOf = slugLookup(handicappers);
  return rows.map((r) => rowToAppearance(r, slugOf)).filter((a): a is Appearance => !!a).sort(appearanceOrder);
}

const COLS = 'id, handicapper_id, t_seconds, kind, quote, episodes(id, handicapper_id, external_id, title, video_url, started_at, duration_sec)';

/** One handicapper's appearances (by slug). An unknown slug has none. */
export async function loadAppearances(sb: SupabaseClient, slug: string): Promise<Appearance[]> {
  const h = await sb.from('handicappers').select('id, slug, name');
  if (h.error) throw new LiveDataError('other', `Couldn’t load the show clips: ${h.error.message}`, h.error.code);
  const handicappers = (h.data ?? []) as HandicapperRefRow[];
  const id = handicappers.find((x) => x.slug === slug)?.id;
  if (!id) return [];
  const { data, error } = await sb.from('handicapper_appearances').select(COLS).eq('handicapper_id', id).limit(500);
  if (error) throw new LiveDataError('other', `Couldn’t load the show clips: ${error.message}`, error.code);
  return assembleAppearances((data ?? []) as unknown as AppearanceRow[], handicappers);
}

/** The demo's appearances for one handicapper. */
export const fixtureAppearances = (handicapperId: string) => fx.appearances.filter((a) => a.handicapperId === handicapperId).sort(appearanceOrder);

export interface AppearancesState {
  /** Null while loading. */
  appearances: Appearance[] | null;
  error: string | null;
}

/** Live (Supabase) when `live`, else the fixtures. */
export function useAppearances(handicapperId: string, live: boolean): AppearancesState {
  const [loaded, setLoaded] = useState<{ for: string; state: AppearancesState } | null>(null);
  const key = `${live ? 'live' : 'fx'}:${handicapperId}`;
  useEffect(() => {
    if (!live) return;
    let on = true;
    loadAppearances(supabase(), handicapperId).then(
      (appearances) => on && setLoaded({ for: key, state: { appearances, error: null } }),
      (e) => on && setLoaded({ for: key, state: { appearances: [], error: e instanceof Error ? e.message : String(e) } }),
    );
    return () => {
      on = false;
    };
  }, [live, handicapperId, key]);
  if (!live) return { appearances: fixtureAppearances(handicapperId), error: null };
  return loaded?.for === key ? loaded.state : { appearances: null, error: null };
}
