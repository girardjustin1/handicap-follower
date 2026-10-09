/**
 * One interface for "where bets come from", so App.tsx can switch between the
 * design fixtures and Supabase with one line:
 *
 *   const source = liveActive ? liveSource(supabase(), auth.user.id) : fixturesSource;
 *
 * Both return the app's domain types. Ids: fixtures use `i-ravens` / `m-props` /
 * `ep-100826`; live data uses UUIDs. Either kind fits the router as-is
 * (#/idea/<id>, #/thread/moment/<id>). Handicapper ids are slugs in both.
 *
 * Social writes: the live source exposes them (`social`); the fixtures source
 * leaves `social` null and the prototype's reducer keeps doing them in memory.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BetIdea, Episode, Moment, Take, ThreadRef } from '../domain/types';
import * as fx from '../fixtures';
import { DEFAULT_LIMIT, MAX_LIMIT, loadLiveBets, loadLiveIdea, videoAt as liveVideoAt, type BetsQuery } from './bets';
import * as social from './social';

export type { BetsQuery } from './bets';

export interface BetsPage {
  /** Episodes the page's moments come from, newest broadcast first. */
  episodes: Episode[];
  /** Newest first. */
  moments: Moment[];
  /** Newest moment first. Live ideas are `LiveIdea` (a BetIdea with extra fields). */
  ideas: BetIdea[];
  /** Pass back as `cursor` for the next (older) page; null on the last page. */
  nextCursor: string | null;
}

export interface IdeaDetail {
  idea: BetIdea;
  moment: Moment;
  /** Null for an X post. */
  episode: Episode | null;
  /** Every idea from the same moment, this one included. */
  siblings: BetIdea[];
}

/** Social writes on real rows. All need a signed-in viewer with a profile. */
export interface SocialApi {
  vote(ideaId: string, vote: 'tail' | 'fade' | null): Promise<social.WriteResult>;
  postTake(ideaId: string, text: string): Promise<social.WriteResult>;
  deleteTake(takeId: string): Promise<social.WriteResult>;
  reply(parent: ThreadRef, text: string): Promise<{ error: string | null }>;
  deleteReply(replyId: string): Promise<{ error: string | null }>;
  react(target: social.ReactionTarget, emoji: string, on: boolean): Promise<{ error: string | null }>;
  ideaThread(ideaId: string): Promise<social.Thread>;
  /** One take by id (null: gone, or someone else's private vote). */
  take(takeId: string): Promise<{ take: Take | null; error: string | null }>;
  momentThread(momentId: string): Promise<social.Thread>;
  /** Live counts for one idea; returns unsubscribe. */
  subscribeIdea(ideaId: string, handlers: social.IdeaSubscription): () => void;
  /** The idea's tails / fades / comments as the triggers keep them. */
  ideaCounts(ideaId: string): Promise<social.IdeaCounts | undefined>;
  /** Reply counts for moment threads (bulk, for the feed). */
  momentReplyCounts(momentIds: string[]): Promise<Record<string, number>>;
}

export interface DataSource {
  readonly kind: 'fixtures' | 'live';
  /** False for real TheRundown prices; true for the fixtures' invented ones. */
  readonly linesAreSample: boolean;
  /** One page of moments and their bet ideas, newest first. */
  listBets(query?: BetsQuery): Promise<BetsPage>;
  /** One idea with its moment and episode; null when it doesn't exist or isn't visible. */
  getIdea(id: string): Promise<IdeaDetail | null>;
  /** A timestamped link into an episode's video. */
  videoAt(episode: Episode, t: number): string;
  /** Null: the caller handles social actions itself (the prototype reducer). */
  readonly social: SocialApi | null;
}

// ---- fixtures -----------------------------------------------------------------------------

const ms = (iso: string) => new Date(iso).getTime();

/** The design fixtures behind the same interface. Pages by moment like the live source. */
export const fixturesSource: DataSource = {
  kind: 'fixtures',
  linesAreSample: true,
  async listBets(q: BetsQuery = {}) {
    const limit = Math.min(Math.max(1, Math.floor(q.limit ?? DEFAULT_LIMIT)), MAX_LIMIT);
    const wanted = q.handicapperIds ? new Set(q.handicapperIds) : null;
    const after = q.cursor ? Number(q.cursor) : 0;
    const all = fx.moments
      .filter((m) => (!wanted || wanted.has(m.handicapperId)) && (!q.since || ms(m.postedAt) >= ms(q.since)))
      .sort((a, b) => ms(b.postedAt) - ms(a.postedAt));
    const moments = all.slice(after, after + limit);
    const ideaIds = new Set(moments.flatMap((m) => m.ideaIds));
    const order = new Map(moments.flatMap((m) => m.ideaIds).map((id, i) => [id, i]));
    const ideas = fx.ideas.filter((i) => ideaIds.has(i.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const episodes = moments.some((m) => m.source.kind === 'youtube' && m.source.episodeId === fx.episode.id) ? [fx.episode] : [];
    return { episodes, moments, ideas, nextCursor: after + limit < all.length ? String(after + limit) : null };
  },
  async getIdea(id: string) {
    const idea = [...fx.ideas, ...fx.gradedSamples].find((i) => i.id === id);
    const moment = idea && fx.moments.find((m) => m.id === idea.momentId);
    if (!idea || !moment) return null;
    const episode = moment.source.kind === 'youtube' && moment.source.episodeId === fx.episode.id ? fx.episode : null;
    return { idea, moment, episode, siblings: fx.ideas.filter((i) => i.momentId === moment.id) };
  },
  videoAt: (episode, t) => (episode.id === fx.episode.id ? fx.videoAt(t) : liveVideoAt(episode, t)),
  social: null,
};

// ---- live ---------------------------------------------------------------------------------

/**
 * Supabase behind the same interface. Pass the app's shared client (live/supabase.ts,
 * which already carries the Clerk token) and the signed-in Clerk user id (for
 * `myVote` and the social writes). Signed out, every read rejects with
 * LiveDataError kind 'signed-out' — RLS gives anon no bet data.
 */
export function liveSource(sb: SupabaseClient, viewerId: string | null = null): DataSource {
  const needViewer = (): never => {
    throw new Error('Sign in to do that.');
  };
  const api: SocialApi = {
    vote: (ideaId, vote) => (viewerId ? social.castVote(sb, viewerId, ideaId, vote) : needViewer()),
    postTake: (ideaId, text) => (viewerId ? social.postTake(sb, viewerId, ideaId, text) : needViewer()),
    deleteTake: (takeId) => social.deleteTake(sb, takeId),
    reply: (parent, text) => social.postReply(sb, parent, text),
    deleteReply: (replyId) => social.deleteReply(sb, replyId),
    react: (target, emoji, on) => (viewerId ? social.setReaction(sb, viewerId, target, emoji, on) : needViewer()),
    ideaThread: (ideaId) => social.loadIdeaThread(sb, ideaId),
    take: (takeId) => social.loadTake(sb, takeId),
    momentThread: (momentId) => social.loadMomentThread(sb, momentId),
    subscribeIdea: (ideaId, handlers) => social.subscribeIdea(sb, ideaId, handlers),
    ideaCounts: (ideaId) => social.readCounts(sb, ideaId),
    momentReplyCounts: (ids) => social.loadMomentReplyCounts(sb, ids),
  };
  return {
    kind: 'live',
    linesAreSample: false,
    listBets: (q = {}) => loadLiveBets(sb, { ...q, viewerId: q.viewerId ?? viewerId }),
    getIdea: (id) => loadLiveIdea(sb, id, viewerId),
    videoAt: liveVideoAt,
    social: api,
  };
}
