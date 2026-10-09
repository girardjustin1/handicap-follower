/**
 * Prototype state. Everything lives in memory and resets on reload — this is
 * for testing the experience, not a backend. Who's signed in lives in the auth
 * adapter (src/auth); with a real Clerk session, follows come from Supabase.
 * The one exception is Saved: hearted bets, moments and games are kept in
 * localStorage per signed-in user (usePersistedSaves) until real bets are live.
 * Hearted handicappers are Favorites, which live with the account, not here.
 */
import { useEffect, useReducer, type Dispatch } from 'react';
import type { BetIdea, FeedItem, Line, Notice, Reply, Take, ThreadRef } from '../domain/types';
import { ideaTitle } from '../domain/derive';
import * as fx from '../fixtures';

export interface Toast {
  id: string;
  title: string;
  body: string;
  ideaId?: string;
}

/** A bookmark on fixture content. Handicappers aren't here: they're account Favorites. */
export interface SavedItem {
  kind: 'idea' | 'moment' | 'game';
  id: string;
  /** Real time it was saved (ISO), for newest-first. */
  savedAt: string;
}

export interface State {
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
}

/** Moments in broadcast order — what a live replay reveals. */
export const REPLAY = fx.moments
  .filter((m) => m.source.kind === 'youtube')
  .sort((a, b) => (a.source.kind === 'youtube' && b.source.kind === 'youtube' ? a.source.t - b.source.t : 0));

export const initialState = (): State => ({
  ideas: fx.ideas.map((i) => ({ ...i })),
  takes: fx.takes.map((t) => ({ ...t, reactions: { ...t.reactions } })),
  replies: fx.replies.map((r) => ({ ...r })),
  momentReactions: { 'm-props': { '🔥': 9, '💰': 4 }, 'm-ravens': { '🔒': 5 } },
  following: ['kostos', 'abebefe'],
  notices: [...fx.notices],
  toast: null,
  handoff: null,
  live: null,
  now: fx.NOW,
  saved: { for: null, items: [] },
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
  | { type: 'liveStart' }
  | { type: 'liveToggle' }
  | { type: 'liveTick' }
  | { type: 'liveStop' }
  | { type: 'speed'; ms: number }
  | { type: 'toggleSave'; kind: SavedItem['kind']; id: string; at: string }
  /** Put back an item removed from Saved (Undo), keeping where it was. */
  | { type: 'restoreSave'; item: SavedItem }
  | { type: 'loadSaved'; for: string; items: SavedItem[] }
  | { type: 'reset' };

const iso = (ms: number) => new Date(ms).toISOString();
export const toast = (title: string, body: string, ideaId?: string): Toast => ({ id: `t-${Date.now()}-${Math.random()}`, title, body, ideaId });
const bump = (r: Record<string, number>, e: string) => ({ ...r, [e]: (r[e] ?? 0) + 1 });

/** The viewer's take on an idea, if any. */
export const myTake = (s: State, ideaId: string) => s.takes.find((t) => t.authorId === 'me' && t.ideaId === ideaId);

export function replyCount(s: State, ref: ThreadRef) {
  return s.replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id).length;
}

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
        : [{ id: `t-me-${a.ideaId}`, ideaId: a.ideaId, authorId: 'me', action: a.vote, postedAt: iso(s.now), reactions: {}, private: true }, ...s.takes];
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
        : { id: `t-me-${a.ideaId}`, ideaId: a.ideaId, authorId: 'me', action: idea.myVote, text: a.text, postedAt: iso(s.now), reactions: {} };
      return {
        ...s,
        takes: [take, ...s.takes.filter((t) => t.id !== take.id)],
        ideas: s.ideas.map((i) => (i.id === a.ideaId ? { ...i, comments: i.comments + 1 } : i)),
        toast: toast('Posted', 'Your take is live in “The conversation.”'),
      };
    }

    case 'reply': {
      const r: Reply = { id: `r-${Date.now()}`, parent: a.ref, authorId: 'me', text: a.text, postedAt: iso(s.now), reactions: {} };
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
      const notice: Notice = { id: `n-${m.id}`, kind: 'bet', title: t.title, body: t.body, postedAt: iso(now), ideaId: named[0].id };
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
      // Saves are the viewer's bookmarks, not demo state: a reset keeps them.
      return { ...initialState(), saved: s.saved };
  }
}

/** Feed items for the current moment in the prototype. */
export function feedFor(s: State): FeedItem[] {
  const base = s.live
    ? [
        { kind: 'live', id: 'f-live', episodeId: fx.episode.id, listeners: 1800 + s.live.index * 61 } as FeedItem,
        ...REPLAY.slice(0, s.live.index + 1)
          .reverse()
          .map((m, i): FeedItem => ({ kind: 'moment', id: `live-${m.id}`, momentId: m.id, pinned: i === 0 })),
      ]
    : fx.feed;
  const shown = new Set(base.flatMap((it) => (it.kind === 'take' ? [it.takeId] : [])));
  const mine = s.takes
    .filter((t) => t.authorId === 'me' && !shown.has(t.id))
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

const savedKey = (userId: string) => `hf-saved:${userId}`;

function readSaved(userId: string): SavedItem[] {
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
