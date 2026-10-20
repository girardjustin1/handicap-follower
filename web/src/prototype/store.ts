/**
 * Prototype state. Two modes:
 *   * fixtures (demo, Storybook): everything lives in memory and resets on reload.
 *   * live (a real Clerk session with a profile): App seeds `ideas`, `moments` and
 *     `episodes` from Supabase (`seed`), and merges threads it loads (`thread`).
 *     The reducer still applies votes, takes, replies and reactions at once
 *     (optimistic); App sends each one to Supabase and then re-syncs from what
 *     the server returns, so counts are the database's, not ours.
 * Who's signed in lives in the auth adapter (src/auth). Saved bets, moments and
 * games: on the account for a real signed-in friend (live/saves.ts), in this
 * device's localStorage per demo user (usePersistedSaves), in memory in Storybook.
 * Hearted handicappers are Favorites, which live with the account, not here.
 */
import { useEffect, useReducer, type Dispatch } from 'react';
import type { BetIdea, Episode, FeedItem, Line, Moment, Notice, Person, Reply, Take, ThreadRef } from '../domain/types';
import { ideaTitle } from '../domain/derive';
import * as fx from '../fixtures';

export interface Toast {
  id: string;
  title: string;
  body: string;
  ideaId?: string;
  /** A mention: open its conversation instead of the idea. */
  thread?: ThreadRef;
}

/** A bookmark on fixture content. Handicappers aren't here: they're account Favorites. */
export interface SavedItem {
  kind: 'idea' | 'moment' | 'game';
  id: string;
  /** Real time it was saved (ISO), for newest-first. */
  savedAt: string;
}

export interface State {
  /** Where the bets came from. Starts on fixtures; `seed` switches to live. */
  data: 'fixtures' | 'live';
  /** The viewer's author id: 'me' on fixtures, the Clerk user id on live data. */
  me: string;
  episodes: Episode[];
  moments: Moment[];
  ideas: BetIdea[];
  takes: Take[];
  replies: Reply[];
  momentReactions: Record<string, Record<string, number>>;
  following: string[];
  notices: Notice[];
  toast: Toast | null;
  handoff: { line: Line; selection: string } | null;
  /** Live replay of the Oct 8 show: index into the replay sequence, or null when not running. */
  live: { index: number; playing: boolean; speedMs: number } | null;
  /** The prototype's clock. */
  now: number;
  /** Saved bets, moments and games, newest first. `for`: whose saves were loaded (null: not persisted). */
  saved: { for: string | null; items: SavedItem[] };
  /** Live: authors of the takes and replies loaded so far. */
  people: Person[];
  /** Live: reply counts of moment threads that haven't been opened (from one bulk query). */
  momentReplies: Record<string, number>;
}

/** What a loaded thread brings (live/social.ts `Thread`). */
export interface ThreadData {
  takes: Take[];
  replies: Reply[];
  people: Person[];
  momentReactions?: Record<string, number>;
}

/** Moments in broadcast order — what a live replay reveals. */
export const REPLAY = fx.moments
  .filter((m) => m.source.kind === 'youtube')
  .sort((a, b) => (a.source.kind === 'youtube' && b.source.kind === 'youtube' ? a.source.t - b.source.t : 0));

export const initialState = (): State => ({
  data: 'fixtures',
  me: 'me',
  episodes: [fx.episode],
  moments: fx.moments,
  ideas: fx.ideas.map((i) => ({ ...i })),
  takes: fx.takes.map((t) => ({ ...t, reactions: { ...t.reactions } })),
  replies: fx.replies.map((r) => ({ ...r })),
  momentReactions: { 'm-props': { '🔥': 9, '💰': 4 }, 'm-ravens': { '🔒': 5 } },
  // Cody Brown too, so the demo feed has his real parlay.
  following: ['kostos', 'abebefe', 'codybrown'],
  notices: [...fx.notices],
  toast: null,
  handoff: null,
  live: null,
  now: fx.NOW,
  saved: { for: null, items: [] },
  people: [],
  momentReplies: {},
});

export type Action =
  | { type: 'signIn'; fresh?: boolean }
  | { type: 'signOut' }
  | { type: 'vote'; ideaId: string; vote: 'tail' | 'fade' }
  | { type: 'postTake'; ideaId: string; text: string }
  | { type: 'reply'; ref: ThreadRef; text: string }
  | { type: 'react'; ref: ThreadRef; emoji: string }
  | { type: 'toggleFollow'; id: string }
  | { type: 'handoff'; line: Line; selection: string }
  | { type: 'closeHandoff' }
  | { type: 'toast'; toast: Toast }
  | { type: 'dismissToast' }
  | { type: 'readNotice'; id: string }
  | { type: 'readAllNotices' }
  /** New alerts while the app is open (Realtime, a burst at a time): add them on top and say so. */
  | { type: 'noticesArrived'; notices: Notice[] }
  | { type: 'liveStart' }
  | { type: 'liveToggle' }
  | { type: 'liveTick' }
  | { type: 'liveStop' }
  | { type: 'speed'; ms: number }
  | { type: 'toggleSave'; kind: SavedItem['kind']; id: string; at: string }
  /** Put back an item removed from Saved (Undo), keeping where it was. */
  | { type: 'restoreSave'; item: SavedItem }
  | { type: 'loadSaved'; for: string; items: SavedItem[] }
  | { type: 'reset' }
  /** Live data arrived (first load or a reload): the viewer, and newest-first episodes, moments and ideas. */
  | { type: 'seed'; me: string; episodes: Episode[]; moments: Moment[]; ideas: BetIdea[] }
  /** More live posts (a profile's older ones): updated in place, new ones after the rest. */
  | { type: 'more'; episodes: Episode[]; moments: Moment[]; ideas: BetIdea[] }
  /** One idea loaded on its own (a direct link): add or replace it, its moment and episode. */
  | { type: 'addDetail'; episode: Episode | null; moment: Moment; ideas: BetIdea[] }
  /** The idea's counters as the database has them (after a write, or from Realtime). */
  | { type: 'ideaCounts'; ideaId: string; counts: { tails: number; fades: number; comments: number } }
  /** A thread as loaded from Supabase: replaces what we had for that idea or moment. */
  | { type: 'thread'; ideaId?: string; momentId?: string; thread: ThreadData }
  | { type: 'momentReplies'; counts: Record<string, number> }
  | { type: 'notices'; notices: Notice[] };

const iso = (ms: number) => new Date(ms).toISOString();
export const toast = (title: string, body: string, ideaId?: string): Toast => ({ id: `t-${Date.now()}-${Math.random()}`, title, body, ideaId });

/** One alert: its own words. Several at once: how many, naming the first two (mentions, then final whistles first). */
const ARRIVAL_ORDER: Notice['kind'][] = ['mention', 'result', 'new_call', 'line_moved', 'daily'];
export function arrivalToast(fresh: Notice[]): Toast {
  if (fresh.length === 1) return fresh[0].thread ? { ...toast(fresh[0].title, fresh[0].body, fresh[0].ideaId), thread: fresh[0].thread } : toast(fresh[0].title, fresh[0].body, fresh[0].ideaId);
  const named = [...fresh].sort((x, y) => ARRIVAL_ORDER.indexOf(x.kind) - ARRIVAL_ORDER.indexOf(y.kind)).slice(0, 2).map((n) => n.title);
  const rest = fresh.length - named.length;
  return toast(`${fresh.length} new alerts`, `${named.join(' ')}${rest ? ` And ${rest} more in your Inbox.` : ''}`);
}
const bump = (r: Record<string, number>, e: string) => ({ ...r, [e]: (r[e] ?? 0) + 1 });

/** The viewer's take on an idea, if any. */
export const myTake = (s: State, ideaId: string) => s.takes.find((t) => t.authorId === s.me && t.ideaId === ideaId);

export function replyCount(s: State, ref: ThreadRef) {
  const loaded = s.replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id).length;
  // Live moments we haven't opened: the bulk count (never less than what's loaded).
  return ref.kind === 'moment' ? Math.max(loaded, s.momentReplies[ref.id] ?? 0) : loaded;
}

const mergeById = <T extends { id: string }>(old: T[], fresh: T[]) => {
  const ids = new Set(fresh.map((x) => x.id));
  return [...fresh, ...old.filter((x) => !ids.has(x.id))];
};

/** Like mergeById, but the list keeps its order: known ones are replaced where they sit. */
const appendById = <T extends { id: string }>(old: T[], more: T[]) => {
  const byId = new Map(more.map((x) => [x.id, x]));
  const had = new Set(old.map((x) => x.id));
  return [...old.map((x) => byId.get(x.id) ?? x), ...more.filter((x) => !had.has(x.id))];
};

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'signIn':
      // New accounts start empty and pick who to follow during onboarding.
      return { ...s, following: a.fresh ? [] : s.following };
    case 'signOut':
      return initialState();

    case 'vote': {
      const idea = s.ideas.find((i) => i.id === a.ideaId)!;
      const prev = idea.myVote;
      if (prev === a.vote) return s;
      const ideas = s.ideas.map((i) =>
        i.id !== a.ideaId
          ? i
          : {
              ...i,
              myVote: a.vote,
              tails: i.tails + (a.vote === 'tail' ? 1 : 0) - (prev === 'tail' ? 1 : 0),
              fades: i.fades + (a.vote === 'fade' ? 1 : 0) - (prev === 'fade' ? 1 : 0),
            },
      );
      const mine = myTake(s, a.ideaId);
      const takes = mine
        ? s.takes.map((t) => (t.id === mine.id ? { ...t, action: a.vote, postedAt: iso(s.now) } : t))
        : [{ id: `t-me-${a.ideaId}`, ideaId: a.ideaId, authorId: s.me, action: a.vote, postedAt: iso(s.now), reactions: {}, private: true }, ...s.takes];
      return {
        ...s,
        ideas,
        takes,
        toast:
          a.vote === 'tail'
            ? toast('Tailed — added to My Bets', `${ideaTitle(idea)}. Say why and it’s shared with everyone.`)
            : toast('Faded', `${ideaTitle(idea)}. We’ll track how it lands.`),
      };
    }

    case 'postTake': {
      const idea = s.ideas.find((i) => i.id === a.ideaId)!;
      const mine = myTake(s, a.ideaId);
      const take: Take = mine
        ? { ...mine, text: a.text, private: false, postedAt: iso(s.now) }
        : { id: `t-me-${a.ideaId}`, ideaId: a.ideaId, authorId: s.me, action: idea.myVote, text: a.text, postedAt: iso(s.now), reactions: {} };
      return {
        ...s,
        takes: [take, ...s.takes.filter((t) => t.id !== take.id)],
        ideas: s.ideas.map((i) => (i.id === a.ideaId ? { ...i, comments: i.comments + 1 } : i)),
        toast: toast('Posted', 'Your take is live in “The conversation.”'),
      };
    }

    case 'reply': {
      const r: Reply = { id: `r-${Date.now()}`, parent: a.ref, authorId: s.me, text: a.text, postedAt: iso(s.now), reactions: {} };
      const ideaId = a.ref.kind === 'take' ? s.takes.find((t) => t.id === a.ref.id)?.ideaId : undefined;
      return {
        ...s,
        replies: [...s.replies, r],
        ideas: ideaId ? s.ideas.map((i) => (i.id === ideaId ? { ...i, comments: i.comments + 1 } : i)) : s.ideas,
      };
    }

    case 'react':
      return a.ref.kind === 'take'
        ? { ...s, takes: s.takes.map((t) => (t.id === a.ref.id ? { ...t, reactions: bump(t.reactions, a.emoji) } : t)) }
        : { ...s, momentReactions: { ...s.momentReactions, [a.ref.id]: bump(s.momentReactions[a.ref.id] ?? {}, a.emoji) } };

    case 'toggleFollow':
      return { ...s, following: s.following.includes(a.id) ? s.following.filter((x) => x !== a.id) : [...s.following, a.id] };
    case 'handoff':
      return { ...s, handoff: { line: a.line, selection: a.selection } };
    case 'closeHandoff':
      return { ...s, handoff: null };
    case 'toast':
      return { ...s, toast: a.toast };
    case 'dismissToast':
      return { ...s, toast: null };
    case 'readNotice':
      return { ...s, notices: s.notices.map((n) => (n.id === a.id ? { ...n, read: true } : n)) };
    case 'readAllNotices':
      return s.notices.some((n) => !n.read) ? { ...s, notices: s.notices.map((n) => (n.read ? n : { ...n, read: true })) } : s;
    case 'noticesArrived': {
      const have = new Set(s.notices.map((n) => n.id));
      const fresh = a.notices.filter((n, i) => !have.has(n.id) && a.notices.findIndex((m) => m.id === n.id) === i);
      if (!fresh.length) return s;
      return {
        ...s,
        notices: [...fresh, ...s.notices].sort((x, y) => y.postedAt.localeCompare(x.postedAt)),
        toast: arrivalToast(fresh),
      };
    }

    case 'liveStart': {
      const first = REPLAY[0];
      return { ...s, live: { index: 0, playing: true, speedMs: s.live?.speedMs ?? 4000 }, now: new Date(first.postedAt).getTime() + 20_000 };
    }
    case 'liveToggle':
      return s.live ? { ...s, live: { ...s.live, playing: !s.live.playing } } : s;
    case 'speed':
      return { ...s, live: s.live ? { ...s.live, speedMs: a.ms } : s.live };
    case 'liveTick': {
      if (!s.live) return s;
      const next = s.live.index + 1;
      if (next >= REPLAY.length) {
        const named = s.ideas.filter((i) => i.handicapperId === 'kostos' && i.attribution !== 'lean').length;
        return { ...s, live: null, now: fx.NOW, toast: toast('Show’s over', `${REPLAY.length} moments and ${named} bets from today’s episode.`) };
      }
      const m = REPLAY[next];
      const named = m.ideaIds.map((id) => s.ideas.find((i) => i.id === id)!).filter((i) => i.attribution !== 'lean');
      const now = new Date(m.postedAt).getTime() + 20_000;
      if (!named.length) return { ...s, live: { ...s.live, index: next }, now };
      // "Kostos called Ravens +3.5. See the reasoning and current line." — last names, like a broadcast.
      const who = (named[0].attribution === 'guest' ? named[0].guestName : undefined) ?? 'Nick Kostos';
      const caller = who.split(' ').at(-1) ?? who;
      const t = named.length > 1
        ? toast(`${caller} called ${named.length} bets`, `${named.map(ideaTitle).join(' · ')}. See the reasoning and current lines.`, named[0].id)
        : toast(`${caller} called ${ideaTitle(named[0])}`, 'See the reasoning and current line.', named[0].id);
      const notice: Notice = { id: `n-${m.id}`, kind: 'new_call', title: `${t.title}.`, body: t.body, postedAt: iso(now), ideaId: named[0].id };
      return { ...s, live: { ...s.live, index: next }, now, toast: t, notices: [notice, ...s.notices] };
    }
    case 'liveStop':
      return { ...s, live: null, now: fx.NOW };

    case 'toggleSave': {
      const has = s.saved.items.some((x) => x.kind === a.kind && x.id === a.id);
      const items = has ? s.saved.items.filter((x) => !(x.kind === a.kind && x.id === a.id)) : [{ kind: a.kind, id: a.id, savedAt: a.at }, ...s.saved.items];
      return { ...s, saved: { ...s.saved, items } };
    }
    case 'restoreSave':
      if (s.saved.items.some((x) => x.kind === a.item.kind && x.id === a.item.id)) return s;
      return { ...s, saved: { ...s.saved, items: [...s.saved.items, a.item].sort((x, y) => y.savedAt.localeCompare(x.savedAt)) } };
    case 'loadSaved':
      return { ...s, saved: { for: a.for, items: a.items } };
    case 'reset':
      // Live votes and comments are real rows: nothing to reset here (App reloads instead).
      if (s.data === 'live') return s;
      // Saves are the viewer's bookmarks, not demo state: a reset keeps them.
      return { ...initialState(), saved: s.saved };

    case 'seed': {
      // Leaving fixtures: none of the sample social layer, alerts or replay carries over.
      const fresh = s.data !== 'live' || s.me !== a.me;
      return {
        ...s,
        data: 'live',
        me: a.me,
        // A reload keeps anything loaded on its own (a direct link) that the pages don't have.
        episodes: fresh ? a.episodes : mergeById(s.episodes, a.episodes),
        moments: fresh ? a.moments : mergeById(s.moments, a.moments),
        ideas: fresh ? a.ideas : mergeById(s.ideas, a.ideas),
        ...(fresh ? { takes: [], replies: [], momentReactions: {}, notices: [], people: [], momentReplies: {}, live: null, now: Date.now() } : { now: Date.now() }),
      };
    }
    case 'more':
      // Only onto live data: a late page must not land on fixtures or a signed-out store.
      if (s.data !== 'live') return s;
      return { ...s, episodes: appendById(s.episodes, a.episodes), moments: appendById(s.moments, a.moments), ideas: appendById(s.ideas, a.ideas) };
    case 'addDetail': {
      const episodes = a.episode ? mergeById(s.episodes, [a.episode]) : s.episodes;
      const keep = new Map(s.ideas.map((i) => [i.id, i]));
      // Keep where an idea already sits in the list; new ones go after the rest.
      const ideas = s.ideas.map((i) => a.ideas.find((x) => x.id === i.id) ?? i).concat(a.ideas.filter((x) => !keep.has(x.id)));
      const moments = s.moments.some((m) => m.id === a.moment.id) ? s.moments.map((m) => (m.id === a.moment.id ? a.moment : m)) : [...s.moments, a.moment];
      return { ...s, episodes, moments, ideas };
    }
    case 'ideaCounts':
      return { ...s, ideas: s.ideas.map((i) => (i.id === a.ideaId ? { ...i, ...a.counts } : i)) };
    case 'thread': {
      const t = a.thread;
      let { takes, replies, momentReactions } = s;
      if (a.ideaId) {
        const mine = myTake({ ...s, takes: t.takes }, a.ideaId);
        takes = [...t.takes, ...s.takes.filter((x) => x.ideaId !== a.ideaId)];
        const takeIds = new Set(s.takes.filter((x) => x.ideaId === a.ideaId).map((x) => x.id).concat(t.takes.map((x) => x.id)));
        replies = [...s.replies.filter((r) => !(r.parent.kind === 'take' && takeIds.has(r.parent.id))), ...t.replies];
        // The viewer's vote as the server has it.
        const ideas = s.ideas.map((i) => {
          if (i.id !== a.ideaId) return i;
          const next = { ...i };
          if (mine?.action) next.myVote = mine.action;
          else delete next.myVote;
          return next;
        });
        return { ...s, takes, replies, ideas, people: mergeById(s.people, t.people) };
      }
      if (a.momentId) {
        replies = [...s.replies.filter((r) => !(r.parent.kind === 'moment' && r.parent.id === a.momentId)), ...t.replies];
        momentReactions = { ...s.momentReactions, [a.momentId]: t.momentReactions ?? {} };
        return { ...s, replies, momentReactions, people: mergeById(s.people, t.people), momentReplies: { ...s.momentReplies, [a.momentId]: t.replies.length } };
      }
      return s;
    }
    case 'momentReplies':
      return { ...s, momentReplies: { ...s.momentReplies, ...a.counts } };
    case 'notices':
      return { ...s, notices: a.notices };
  }
}

const tOf = (m: Moment) => (m.source.kind === 'youtube' ? m.source.t : 0);

/**
 * Feed items for real moments: newest episode first, and inside an episode the latest
 * moment first, so one show's calls stay together. X posts sort by when they were posted.
 */
export function momentFeed(moments: Moment[], episodes: Episode[]): FeedItem[] {
  const started = new Map(episodes.map((e) => [e.id, Date.parse(e.startedAt)]));
  const when = (m: Moment) => (m.source.kind === 'youtube' ? (started.get(m.source.episodeId) ?? Date.parse(m.postedAt)) : Date.parse(m.postedAt));
  return [...moments]
    .filter((m) => m.ideaIds.length > 0)
    .sort((a, b) => when(b) - when(a) || tOf(b) - tOf(a) || Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .map((m): FeedItem => ({ kind: 'moment', id: `f-${m.id}`, momentId: m.id }));
}

/** Feed items for the current moment in the prototype. */
export function feedFor(s: State): FeedItem[] {
  const base = s.data === 'live'
    ? momentFeed(s.moments, s.episodes)
    : s.live
    ? [
        { kind: 'live', id: 'f-live', episodeId: fx.episode.id, listeners: 1800 + s.live.index * 61 } as FeedItem,
        ...REPLAY.slice(0, s.live.index + 1)
          .reverse()
          .map((m, i): FeedItem => ({ kind: 'moment', id: `live-${m.id}`, momentId: m.id, pinned: i === 0 })),
      ]
    : fx.feed;
  const shown = new Set(base.flatMap((it) => (it.kind === 'take' ? [it.takeId] : [])));
  const mine = s.takes
    // Your own takes with something to say (a bare vote is private).
    .filter((t) => t.authorId === s.me && !shown.has(t.id) && (s.data !== 'live' || !!t.text))
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt))
    .map((t): FeedItem => ({ kind: 'take', id: `f-${t.id}`, takeId: t.id }));
  return s.live ? [base[0], ...mine, ...base.slice(1)] : [...mine, ...base];
}

export function usePrototype() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);

  // live replay clock
  useEffect(() => {
    if (!state.live?.playing) return;
    const t = setTimeout(() => dispatch({ type: 'liveTick' }), state.live.speedMs);
    return () => clearTimeout(t);
  }, [state.live?.playing, state.live?.index, state.live?.speedMs]);

  // auto-dismiss toasts
  useEffect(() => {
    if (!state.toast) return;
    const t = setTimeout(() => dispatch({ type: 'dismissToast' }), 4500);
    return () => clearTimeout(t);
  }, [state.toast?.id]);

  return [state, dispatch] as const;
}

// ---- Saved, persisted per user ---------------------------------------------------------------

/** Where this device kept a user's saves before they moved to the account (live/saves.ts imports them once). */
export const savedKey = (userId: string) => `hf-saved:${userId}`;

export function readSaved(userId: string): SavedItem[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(savedKey(userId)) ?? '[]') as SavedItem[];
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string' && ['idea', 'moment', 'game'].includes(x.kind)) : [];
  } catch {
    return [];
  }
}

function writeSaved(userId: string, items: SavedItem[]) {
  try {
    window.localStorage.setItem(savedKey(userId), JSON.stringify(items));
  } catch {
    /* private mode: saves just won't survive a reload */
  }
}

/**
 * Loads the signed-in user's saves from this device and writes them back on
 * every change. `userId` null (signed out, or Storybook): memory only.
 */
export function usePersistedSaves(s: State, dispatch: Dispatch<Action>, userId: string | null) {
  useEffect(() => {
    if (userId && s.saved.for !== userId) dispatch({ type: 'loadSaved', for: userId, items: readSaved(userId) });
  }, [userId, s.saved.for, dispatch]);
  useEffect(() => {
    if (userId && s.saved.for === userId) writeSaved(userId, s.saved.items);
  }, [userId, s.saved.for, s.saved.items]);
}
