/**
 * React hooks over a DataSource (live/source.ts). `useBets` / `useIdea` work with
 * either source; `useLiveBets` / `useLiveIdea` are the Supabase versions, on the
 * app's shared client (live/supabase.ts — call setSupabaseToken(auth.getToken)
 * first, as live/cappers.ts does, so requests carry the Clerk session).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Episode, Moment } from '../domain/types';
import type { BetsQuery, LiveIdea } from './bets';
import { liveSource, type BetsPage, type DataSource, type IdeaDetail } from './source';
import { supabase, supabaseConfigured } from './supabase';

export interface BetsState<I = BetsPage['ideas'][number]> {
  episodes: Episode[];
  moments: Moment[];
  ideas: I[];
  loading: boolean;
  error: Error | null;
  /** More (older) moments are available. */
  hasMore: boolean;
  /** Append the next page. No-op while loading or on the last page. */
  loadMore: () => void;
  /** Start over from the newest page. */
  reload: () => void;
}

const mergeById = <T extends { id: string }>(a: T[], b: T[]) => {
  const seen = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !seen.has(x.id))];
};

interface Loaded {
  /** Which (source, query, generation) this page belongs to. */
  for: string;
  page: Omit<BetsPage, 'nextCursor'>;
  cursor: string | null;
  error: Error | null;
  /** A loadMore request is in flight. */
  more: boolean;
}

const EMPTY: Omit<BetsPage, 'nextCursor'> = { episodes: [], moments: [], ideas: [] };
let sourceSeq = 0;
const sourceIds = new WeakMap<DataSource, number>();
const sourceId = (s: DataSource) => sourceIds.get(s) ?? (sourceIds.set(s, ++sourceSeq), sourceSeq);

/** Pages of bets from any DataSource, newest first. `source = null` → idle (nothing loads). */
export function useBets(source: DataSource | null, query: Omit<BetsQuery, 'cursor'> = {}): BetsState {
  // Re-run only when the query's content changes, not its identity.
  const key = JSON.stringify([query.handicapperIds ?? null, query.since ?? null, query.limit ?? null, query.confirmedOnly ?? false, query.viewerId ?? null]);
  const q = useMemo((): BetsQuery => {
    const [handicapperIds, since, limit, confirmedOnly, viewerId] = JSON.parse(key) as [string[] | null, string | null, number | null, boolean, string | null];
    return { handicapperIds: handicapperIds ?? undefined, since: since ?? undefined, limit: limit ?? undefined, confirmedOnly, viewerId: viewerId ?? undefined };
  }, [key]);
  const [generation, setGeneration] = useState(0);
  const current = source ? `${sourceId(source)}|${key}|${generation}` : null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // First page whenever the source, the query or `reload` changes.
  useEffect(() => {
    if (!source || !current) return;
    let live = true;
    source.listBets(q).then(
      (res) => live && setLoaded({ for: current, page: { episodes: res.episodes, moments: res.moments, ideas: res.ideas }, cursor: res.nextCursor, error: null, more: false }),
      (e) => live && setLoaded({ for: current, page: EMPTY, cursor: null, error: e instanceof Error ? e : new Error(String(e)), more: false }),
    );
    return () => {
      live = false;
    };
  }, [source, q, current]);

  const mine = loaded && loaded.for === current ? loaded : null;
  const loadMore = useCallback(() => {
    if (!source || !mine || mine.more || !mine.cursor) return;
    const at = mine.for;
    setLoaded({ ...mine, more: true });
    source.listBets({ ...q, cursor: mine.cursor }).then(
      (res) =>
        setLoaded((l) =>
          l && l.for === at
            ? {
                ...l,
                page: { episodes: mergeById(l.page.episodes, res.episodes), moments: mergeById(l.page.moments, res.moments), ideas: mergeById(l.page.ideas, res.ideas) },
                cursor: res.nextCursor,
                error: null,
                more: false,
              }
            : l,
        ),
      (e) => setLoaded((l) => (l && l.for === at ? { ...l, error: e instanceof Error ? e : new Error(String(e)), more: false } : l)),
    );
  }, [source, q, mine]);
  const reload = useCallback(() => setGeneration((g) => g + 1), []);

  const page = mine?.page ?? EMPTY;
  return {
    ...page,
    loading: !!source && (!mine || mine.more),
    error: mine?.error ?? null,
    hasMore: !!mine?.cursor,
    loadMore,
    reload,
  };
}

export interface IdeaState {
  detail: IdeaDetail | null;
  loading: boolean;
  error: Error | null;
  /** True once loaded and the idea doesn't exist / isn't visible. */
  notFound: boolean;
}

export function useIdea(source: DataSource | null, id: string | null): IdeaState {
  const current = source && id ? `${sourceId(source)}|${id}` : null;
  const [loaded, setLoaded] = useState<{ for: string; detail: IdeaDetail | null; error: Error | null } | null>(null);
  useEffect(() => {
    if (!source || !id || !current) return;
    let live = true;
    source.getIdea(id).then(
      (detail) => live && setLoaded({ for: current, detail, error: null }),
      (e) => live && setLoaded({ for: current, detail: null, error: e instanceof Error ? e : new Error(String(e)) }),
    );
    return () => {
      live = false;
    };
  }, [source, id, current]);
  const mine = loaded && loaded.for === current ? loaded : null;
  return {
    detail: mine?.detail ?? null,
    loading: !!current && !mine,
    error: mine?.error ?? null,
    notFound: !!mine && !mine.error && !mine.detail,
  };
}

// ---- Supabase versions ------------------------------------------------------------------

export interface LiveOptions {
  /** Default true. Pass false while signed out — anon can't read bets (RLS), so don't ask. */
  enabled?: boolean;
  /** The signed-in Clerk user id, for `myVote` and social writes. */
  viewerId?: string | null;
}

/** The live DataSource on the shared client, or null when Supabase isn't configured / disabled. */
export function useLiveSource({ enabled = true, viewerId = null }: LiveOptions = {}): DataSource | null {
  return useMemo(() => (enabled && supabaseConfigured ? liveSource(supabase(), viewerId) : null), [enabled, viewerId]);
}

/** Real moments + bet ideas, newest first. `{ episodes, moments, ideas, loading, error, hasMore, loadMore, reload }`. */
export function useLiveBets(query: Omit<BetsQuery, 'cursor' | 'viewerId'> = {}, opts: LiveOptions = {}): BetsState<LiveIdea> {
  const source = useLiveSource(opts);
  return useBets(source, query) as BetsState<LiveIdea>;
}

export function useLiveIdea(id: string | null, opts: LiveOptions = {}): IdeaState {
  return useIdea(useLiveSource(opts), id);
}
