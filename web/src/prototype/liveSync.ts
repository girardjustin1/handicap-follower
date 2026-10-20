/**
 * Real bets for a signed-in user: loads them from Supabase into the prototype
 * store, and sends every vote, take, reply and reaction to Supabase.
 *
 * Off (demo, Storybook, no profile yet): nothing loads, `social` is null and the
 * store keeps working on fixtures in memory, exactly as before.
 *
 * Writes are optimistic: the reducer applies them at once, then we send them and
 * re-sync from what the server says (the idea's trigger-kept counters and the
 * reloaded thread), so what's on screen ends up being the database's.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch } from 'react';
import type { Moment, Notice, PickLike, ThreadRef } from '../domain/types';
import { useBets, useIdea, type BetsState, type IdeaState } from '../live/hooks';
import { LiveDataError } from '../live/bets';
import { liveSource, type DataSource, type IdeaDetail, type SocialApi } from '../live/source';
import { supabase } from '../live/supabase';
import { fetchCapperResults } from '../live/records';
import { loadNotifications, markAllNoticesRead, markNoticeRead, subscribeNewBets, subscribeNotifications } from '../live/notifications';
import type { Action, State } from './store';

/** Everything real is loaded in one go (there are ~100 confirmed moments); older pages load on demand. */
const PAGE = 200;

export interface LiveSync {
  /** The live DataSource, or null when off. */
  source: DataSource | null;
  bets: BetsState;
  /** On, but the first page hasn't landed in the store yet (or it failed). */
  waiting: boolean;
  /** Why the first load failed: signed out, or another error. Null while loading / when fine. */
  failure: { kind: 'signed-out' | 'error'; message: string } | null;
  vote(ideaId: string, vote: 'tail' | 'fade'): void;
  postTake(ideaId: string, text: string): void;
  reply(ref: ThreadRef, text: string): void;
  react(ref: ThreadRef, emoji: string): void;
  readNotice(id: string): void;
  readAllNotices(): void;
  /** Load (or reload) a thread from Supabase into the store. */
  loadIdeaThread(ideaId: string): Promise<void>;
  loadMomentThread(momentId: string): Promise<void>;
  refreshNotices(): void;
  /** Every published pick, credited (capper_results): records and streaks use this. Null until loaded. */
  results: PickLike[] | null;
  /** Load one capper's own posts and the ones they're credited on as a guest (their profile's lists). */
  loadCapper(slug: string): void;
}

export function useLiveSync({ active, viewerId, state: s, dispatch, say }: {
  active: boolean;
  viewerId: string | null;
  state: State;
  dispatch: Dispatch<Action>;
  say: (title: string, msg: string) => void;
}): LiveSync {
  const source = useMemo(() => (active && viewerId ? liveSource(supabase(), viewerId) : null), [active, viewerId]);
  const social: SocialApi | null = source?.social ?? null;
  // Friends see confirmed ideas only; needs-review ones wait for the owner's review screen.
  const bets = useBets(source, { confirmedOnly: true, limit: PAGE });

  // ---- records: every published pick, credited (not just the feed's page) ------------------
  const [results, setResults] = useState<PickLike[] | null>(null);
  useEffect(() => {
    if (!source || !viewerId || bets.loading) return;
    let live = true;
    // Refetched whenever the feed reloads, so a new grade shows on records too.
    fetchCapperResults(supabase()).then((r) => live && setResults(r), () => undefined);
    return () => { live = false; };
  }, [source, viewerId, bets.loading, bets.moments]);

  // ---- a profile: that capper's own posts and guest credits, whatever their age -----------
  const loadedCappers = useRef(new Set<string>());
  const loadCapper = useCallback((slug: string) => {
    if (!source || !viewerId || loadedCappers.current.has(slug)) return;
    loadedCappers.current.add(slug);
    void Promise.all([
      source.listBets({ handicapperIds: [slug], confirmedOnly: true, limit: PAGE }),
      source.listBets({ guestIds: [slug], confirmedOnly: true, limit: PAGE }),
    ]).then((pages) => {
      for (const p of pages) dispatch({ type: 'more', episodes: p.episodes, moments: p.moments, ideas: p.ideas });
    }, () => loadedCappers.current.delete(slug));
  }, [source, viewerId, dispatch]);

  // ---- load into the store ---------------------------------------------------------------
  useEffect(() => {
    if (!source || !viewerId || bets.loading || bets.error) return;
    dispatch({ type: 'seed', me: viewerId, episodes: bets.episodes, moments: bets.moments, ideas: bets.ideas });
  }, [source, viewerId, bets.loading, bets.error, bets.episodes, bets.moments, bets.ideas, dispatch]);

  // Comment counts for every moment in the feed (one query, not one per moment).
  const momentIds = useMemo(() => bets.moments.map((m: Moment) => m.id), [bets.moments]);
  useEffect(() => {
    if (!social || !momentIds.length) return;
    let live = true;
    social.momentReplyCounts(momentIds).then(
      (counts) => live && dispatch({ type: 'momentReplies', counts }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [social, momentIds, dispatch]);

  const refreshNotices = useCallback(() => {
    if (!source) return;
    loadNotifications(supabase()).then(
      (notices) => dispatch({ type: 'notices', notices }),
      (e) => say('Couldn’t load your inbox', e instanceof Error ? e.message : String(e)),
    );
  }, [source, dispatch, say]);
  const seeded = s.data === 'live';
  useEffect(() => {
    if (seeded) refreshNotices();
  }, [seeded, refreshNotices]);
  // New alerts while the app is open: on top of the Inbox, plus a toast. On (re)join,
  // reload once so anything written while the socket was down shows up too.
  useEffect(() => {
    if (!source || !viewerId || !seeded) return;
    let joined = false;
    // pnpm notify writes a batch at once: gather a burst into one toast.
    let burst: Notice[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeNotifications(supabase(), viewerId, {
      onNotice: (notice) => {
        burst.push(notice);
        clearTimeout(timer);
        timer = setTimeout(() => {
          dispatch({ type: 'noticesArrived', notices: burst });
          burst = [];
        }, 600);
      },
      onStatus: (status) => {
        if (status !== 'SUBSCRIBED') return;
        if (joined) refreshNotices();
        joined = true;
      },
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [source, viewerId, seeded, dispatch, refreshNotices]);

  // New bets from the engine (or confirmed in review) show up in the feed without a refresh.
  const reloadBets = bets.reload;
  useEffect(() => {
    if (!source || !viewerId || !seeded) return;
    return subscribeNewBets(supabase(), reloadBets);
  }, [source, viewerId, seeded, reloadBets]);

  // ---- re-sync helpers -----------------------------------------------------------------
  const loadIdeaThread = useCallback(
    async (ideaId: string) => {
      if (!social) return;
      const thread = await social.ideaThread(ideaId);
      if (thread.error) return say('Couldn’t load the conversation', thread.error);
      dispatch({ type: 'thread', ideaId, thread });
    },
    [social, dispatch, say],
  );
  const loadMomentThread = useCallback(
    async (momentId: string) => {
      if (!social) return;
      const thread = await social.momentThread(momentId);
      if (thread.error) return say('Couldn’t load the comments', thread.error);
      dispatch({ type: 'thread', momentId, thread });
    },
    [social, dispatch, say],
  );
  const syncCounts = useCallback(
    async (ideaId: string, counts?: { tails: number; fades: number; comments: number }) => {
      const c = counts ?? (await social?.ideaCounts(ideaId));
      if (c) dispatch({ type: 'ideaCounts', ideaId, counts: c });
    },
    [social, dispatch],
  );

  // Writes read the latest store through a ref (the take → idea lookup for replies).
  const latest = useRef(s);
  useEffect(() => {
    latest.current = s;
  });

  const vote = useCallback(
    (ideaId: string, v: 'tail' | 'fade') => {
      dispatch({ type: 'vote', ideaId, vote: v });
      if (!social) return;
      void (async () => {
        const r = await social.vote(ideaId, v);
        if (r.error) say('Couldn’t save your vote', r.error);
        await syncCounts(ideaId, r.counts);
        await loadIdeaThread(ideaId);
      })();
    },
    [social, dispatch, say, syncCounts, loadIdeaThread],
  );

  const postTake = useCallback(
    (ideaId: string, text: string) => {
      dispatch({ type: 'postTake', ideaId, text });
      if (!social) return;
      void (async () => {
        const r = await social.postTake(ideaId, text);
        if (r.error) say('Couldn’t post your take', r.error);
        await syncCounts(ideaId, r.counts);
        await loadIdeaThread(ideaId);
      })();
    },
    [social, dispatch, say, syncCounts, loadIdeaThread],
  );

  const reply = useCallback(
    (ref: ThreadRef, text: string) => {
      dispatch({ type: 'reply', ref, text });
      if (!social) return;
      const ideaId = ref.kind === 'take' ? latest.current.takes.find((t) => t.id === ref.id)?.ideaId : undefined;
      void (async () => {
        const r = await social.reply(ref, text);
        if (r.error) say('Couldn’t post your comment', r.error);
        if (ideaId) {
          await syncCounts(ideaId);
          await loadIdeaThread(ideaId);
        } else if (ref.kind === 'moment') {
          await loadMomentThread(ref.id);
        }
      })();
    },
    [social, dispatch, say, syncCounts, loadIdeaThread, loadMomentThread],
  );

  const react = useCallback(
    (ref: ThreadRef, emoji: string) => {
      dispatch({ type: 'react', ref, emoji });
      if (!social) return;
      const ideaId = ref.kind === 'take' ? latest.current.takes.find((t) => t.id === ref.id)?.ideaId : undefined;
      void (async () => {
        const r = await social.react(ref, emoji, true);
        if (r.error) say('Couldn’t add your reaction', r.error);
        if (ideaId) await loadIdeaThread(ideaId);
        else if (ref.kind === 'moment') await loadMomentThread(ref.id);
      })();
    },
    [social, dispatch, say, loadIdeaThread, loadMomentThread],
  );

  const readNotice = useCallback(
    (id: string) => {
      dispatch({ type: 'readNotice', id });
      if (source) void markNoticeRead(supabase(), id);
    },
    [source, dispatch],
  );

  const readAllNotices = useCallback(() => {
    dispatch({ type: 'readAllNotices' });
    if (source && viewerId) {
      void markAllNoticesRead(supabase(), viewerId).then((r) => {
        if (r.error) say('Couldn’t mark your alerts read', r.error);
      });
    }
  }, [source, viewerId, dispatch, say]);

  const failure = bets.error
    ? bets.error instanceof LiveDataError && bets.error.kind === 'signed-out'
      ? { kind: 'signed-out' as const, message: bets.error.message }
      : { kind: 'error' as const, message: bets.error.message }
    : null;

  return {
    source,
    bets,
    waiting: !!source && !seeded,
    failure: seeded ? null : failure,
    vote,
    postTake,
    reply,
    react,
    readNotice,
    readAllNotices,
    loadIdeaThread,
    loadMomentThread,
    refreshNotices,
    results,
    loadCapper,
  };
}

/**
 * On a live idea page: load its conversation, and follow its counts and new takes
 * over Realtime (another tab's tail shows up here without a reload).
 */
export function useLiveIdeaPage(sync: LiveSync, ideaId: string | null, dispatch: Dispatch<Action>) {
  const social = sync.source?.social ?? null;
  const { loadIdeaThread } = sync;
  useEffect(() => {
    if (!social || !ideaId) return;
    void loadIdeaThread(ideaId);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = social.subscribeIdea(ideaId, {
      onCounts: (counts) => dispatch({ type: 'ideaCounts', ideaId, counts }),
      // New or edited takes: reload the thread (it brings the authors' profiles too).
      onTake: () => {
        clearTimeout(timer);
        timer = setTimeout(() => void loadIdeaThread(ideaId), 400);
      },
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [social, ideaId, loadIdeaThread, dispatch]);
}

/** On a live moment thread: load its replies and reactions. */
export function useLiveMomentPage(sync: LiveSync, momentId: string | null) {
  const social = sync.source?.social ?? null;
  const { loadMomentThread } = sync;
  useEffect(() => {
    if (social && momentId) void loadMomentThread(momentId);
  }, [social, momentId, loadMomentThread]);
}

/**
 * A live idea that isn't in the loaded pages (a shared link to an older bet): fetch it
 * on its own and add it to the store — confirmed ideas only.
 */
export function useLiveIdeaFallback(sync: LiveSync, id: string | null, have: boolean, dispatch: Dispatch<Action>): IdeaState & { hidden: boolean } {
  const want = sync.source && id && !have && !sync.waiting ? id : null;
  const st = useIdea(want ? sync.source : null, want);
  const detail = st.detail;
  // Friends only ever see confirmed ideas: needs-review (and anything else) stays hidden here.
  const confirmed = !!detail && (detail.idea as { reviewStatus?: string }).reviewStatus === 'confirmed';
  useEffect(() => {
    if (detail && confirmed) {
      const ok = detail.siblings.filter((i) => (i as { reviewStatus?: string }).reviewStatus === 'confirmed');
      dispatch({ type: 'addDetail', episode: detail.episode, moment: { ...detail.moment, ideaIds: ok.map((i) => i.id) }, ideas: ok });
    }
  }, [detail, confirmed, dispatch]);
  return { ...st, hidden: !!detail && !confirmed };
}

/**
 * A shared link to a take (#/thread/take/<id>) opened cold: the take isn't in the store
 * until its bet's conversation loads. Fetch the take (RLS: a private vote only for its
 * author), then its bet idea, then the conversation. A bet that's still needs_review
 * stays "not available" unless the viewer is an admin (`admin` true).
 */
export function useLiveTakeFallback(sync: LiveSync, takeId: string | null, have: boolean, admin: boolean | null, ideasInStore: string[], dispatch: Dispatch<Action>) {
  const social = sync.source?.social ?? null;
  const source = sync.source;
  const want = social && source && takeId && !have && !sync.waiting ? takeId : null;
  const [st, setSt] = useState<{ for: string; phase: 'missing' | 'review' | 'loaded'; ideaId?: string; detail?: IdeaDetail } | null>(null);
  const known = useRef(ideasInStore);
  useEffect(() => {
    known.current = ideasInStore;
  });
  const { loadIdeaThread } = sync;

  useEffect(() => {
    if (!want || !social || !source) return;
    let live = true;
    void (async () => {
      const r = await social.take(want);
      if (!live) return;
      if (!r.take) return setSt({ for: want, phase: 'missing' });
      const ideaId = r.take.ideaId;
      if (!known.current.includes(ideaId)) {
        const detail = await source.getIdea(ideaId).catch(() => null);
        if (!live) return;
        if (!detail) return setSt({ for: want, phase: 'missing' });
        if ((detail.idea as { reviewStatus?: string }).reviewStatus !== 'confirmed') return setSt({ for: want, phase: 'review', ideaId, detail });
        addDetail(detail, dispatch);
      }
      await loadIdeaThread(ideaId);
      if (live) setSt({ for: want, phase: 'loaded', ideaId });
    })();
    return () => {
      live = false;
    };
  }, [want, social, source, loadIdeaThread, dispatch]);

  const mine = st && st.for === want ? st : null;
  // An admin may open a take on a bet that's still being checked.
  useEffect(() => {
    if (!mine || mine.phase !== 'review' || admin !== true || !mine.detail || !mine.ideaId) return;
    const { ideaId, for: at } = mine;
    addDetail(mine.detail, dispatch, ideaId);
    void loadIdeaThread(ideaId).then(() => setSt((x) => (x && x.for === at ? { ...x, phase: 'loaded' } : x)));
  }, [mine, admin, dispatch, loadIdeaThread]);

  return {
    // Loaded but still not in the store (the thread didn't bring it): reads as missing.
    loading: !!want && (!mine || (mine.phase === 'review' && admin === true)),
    hidden: !!mine && mine.phase === 'review' && admin !== true,
  };
}

/** Add a directly-loaded idea (and its confirmed siblings, plus `alsoId`) to the store. */
function addDetail(detail: IdeaDetail, dispatch: Dispatch<Action>, alsoId?: string) {
  const ok = detail.siblings.filter((i) => (i as { reviewStatus?: string }).reviewStatus === 'confirmed' || i.id === alsoId);
  dispatch({ type: 'addDetail', episode: detail.episode, moment: { ...detail.moment, ideaIds: ok.map((i) => i.id) }, ideas: ok });
}
