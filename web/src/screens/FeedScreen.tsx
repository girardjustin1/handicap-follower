import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import type { BetIdea, Episode, FeedItem, Handicapper, Moment, Person, Take, ThreadRef } from '../domain/types';
import { shortName } from '../domain/format';
import { BottomNav, FeedTopBar, PillTabs, Screen, type NavKey } from '../components/chrome';
import { EngineNote, LiveBanner, LoadMore, MomentPost, PersonalizeCard } from '../components/feedItems';
import { Byline, PersonAvatar, TakeCard, Thread } from '../components/social';
import { BetIdeaCard } from '../components/bet';
import { LiveBets } from '../components/liveBets';
import type { LiveBet } from '../domain/liveBets';

/** Live = shows streaming now and bets being played now. Following / Bet ideas / Trending = open calls only (see below). */
export type FeedTab = 'live' | 'following' | 'ideas' | 'trending';

export interface FeedData {
  items: FeedItem[];
  moments: Moment[];
  ideas: BetIdea[];
  handicappers: Handicapper[];
  people: Person[];
  /** Every episode the moments come from (a moment names its own). */
  episodes: Episode[];
  /** A timestamped link into an episode's video. */
  videoAt: (episode: Episode, t: number) => string;
  takes: Take[];
  /** Comments in a post's thread. */
  replyCount: (ref: ThreadRef) => number;
}

interface Props extends FeedData {
  now: number;
  /** Pull down to refresh (touch). `refreshing` keeps the spinner up while it reloads. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Live data: still loading, or it failed (shown instead of the list). */
  status?: ReactNode;
  /** More, older moments can be loaded. */
  onLoadMore?: () => void;
  loadingMore?: boolean;
  initialTab?: FeedTab;
  following?: string[];
  onOpenIdea?: (i: BetIdea) => void;
  onOpenHandicapper?: (h: Handicapper) => void;
  onOpenThread?: (ref: ThreadRef) => void;
  onSearch?: () => void;
  onNavigate?: (k: NavKey) => void;
  /** Bets whose games are being played right now (domain/liveBets.ts), for the Live tab. */
  liveBets?: LiveBet[];
  /** Storybook: open a bet's preview sheet on the Live tab. */
  initialLiveSheet?: string | null;
}

const SectionLabel = ({ children }: { children: ReactNode }) => (
  <Typography variant="overline" component="h2" sx={{ display: 'block', px: 2, pt: 2, pb: 0.25, color: 'text.secondary', lineHeight: 1.6 }}>{children}</Typography>
);

export function FeedScreen({ items, moments, ideas, handicappers, people, episodes, videoAt, takes, replyCount, now, status, onLoadMore, loadingMore, initialTab, following = ['kostos', 'abebefe'], onOpenIdea, onOpenHandicapper, onOpenThread, onSearch, onNavigate, onRefresh, refreshing, liveBets = [], initialLiveSheet = null }: Props) {
  // Until you pick one: Live while a show is on or a bet is being played, else Following.
  const [picked, setTab] = useState<FeedTab | null>(initialTab ?? null);
  const moment = (id: string) => moments.find((m) => m.id === id)!;
  const idea = (id: string) => ideas.find((i) => i.id === id)!;
  const person = (id: string) => people.find((p) => p.id === id)!;
  const capper = (id: string) => handicappers.find((h) => h.id === id)!;
  const isLive = items.some((i) => i.kind === 'live');
  const tab: FeedTab = picked ?? (isLive || liveBets.length ? 'live' : 'following');
  const episodeOf = (m: Moment) => (m.source.kind === 'youtube' ? episodes.find((e) => e.id === (m.source as { episodeId: string }).episodeId) : undefined);

  const renderItem = (it: FeedItem) => {
    switch (it.kind) {
      case 'live': {
        const latest = items.find((x) => x.kind === 'moment');
        const episode = episodes.find((e) => e.id === it.episodeId);
        if (!episode) return null;
        return (
          <LiveBanner
            key={it.id}
            author={capper(episode.handicapperId)}
            episode={episode}
            listeners={it.listeners}
            latest={latest?.kind === 'moment' ? moment(latest.momentId).text : undefined}
          />
        );
      }
      case 'moment': {
        const m = moment(it.momentId);
        const ep = episodeOf(m);
        return (
          <MomentPost
            key={it.id}
            moment={m}
            author={capper(m.handicapperId)}
            ideas={m.ideaIds.map(idea).filter((x) => x && (tab !== 'following' || isOpen(x)))}
            episode={ep}
            videoAt={ep ? (t) => videoAt(ep, t) : undefined}
            now={now}
            pinned={it.pinned}
            replies={replyCount({ kind: 'moment', id: m.id })}
            followed={following.includes(m.handicapperId)}
            onOpenComments={() => onOpenThread?.({ kind: 'moment', id: m.id })}
            onOpenIdea={onOpenIdea}
            onOpenAuthor={() => onOpenHandicapper?.(capper(m.handicapperId))}
          />
        );
      }
      case 'engine':
        return <EngineNote key={it.id} engine={person('engine')} text={it.text} postedAt={it.postedAt} now={now} onOpen={it.ideaId ? () => onOpenIdea?.(idea(it.ideaId!)) : undefined} />;
      case 'take': {
        const tk = takes.find((x) => x.id === it.takeId);
        if (!tk) return null;
        const i = idea(tk.ideaId);
        if (!i) return null;
        return (
          <Box key={it.id} sx={{ pt: 2, borderBottom: 1, borderColor: 'divider' }}>
            <TakeCard
              take={tk}
              author={person(tk.authorId)}
              idea={i}
              replies={replyCount({ kind: 'take', id: tk.id })}
              now={now}
              onOpenThread={() => onOpenThread?.({ kind: 'take', id: tk.id })}
              onOpenIdea={() => onOpenIdea?.(i)}
            />
          </Box>
        );
      }
    }
  };

  /** Bet ideas tab: just the bets, newest first, with who said them. */
  const ideaList = (list: BetIdea[]) =>
    list.map((i) => {
      const m = moment(i.momentId);
      const h = capper(i.handicapperId);
      return (
        <Box key={i.id} sx={{ pt: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Thread avatar={<ButtonBase onClick={() => onOpenHandicapper?.(h)} aria-label={`${h.name}'s profile`} sx={{ borderRadius: 99 }}><PersonAvatar person={h} size={36} /></ButtonBase>}>
            <Byline person={h} postedAt={m.postedAt} now={now} onOpen={onOpenHandicapper ? () => onOpenHandicapper(h) : undefined} />
            <BetIdeaCard idea={i} now={now} capper={shortName(h.name)} moment={m} onOpen={() => onOpenIdea?.(i)} />
          </Thread>
        </Box>
      );
    });

  // Following, Bet ideas and Trending show calls with no outcome yet — upcoming, in play, or
  // waiting on a ruling. Graded calls live on profiles and in My bets.
  const isOpen = (i: BetIdea) => i.result === 'pending';
  const openIdeas = ideas.filter(isOpen);
  const openIds = new Set(openIdeas.map((i) => i.id));
  const followedItems = items.filter((it) => {
    if (it.kind !== 'moment') return true;
    const m = moment(it.momentId);
    return following.includes(m.handicapperId) && m.ideaIds.some((id) => openIds.has(id));
  });
  const newest = (a: BetIdea, b: BetIdea) => moment(b.momentId).postedAt.localeCompare(moment(a.momentId).postedAt);
  const ideasNewest = openIdeas.filter((i) => following.includes(i.handicapperId)).sort(newest);
  // Trending: most engagement — tails, fades, comments and likes (reactions on the takes).
  const likes = (i: BetIdea) => takes.filter((t) => t.ideaId === i.id).reduce((n, t) => n + Object.values(t.reactions).reduce((a, b) => a + b, 0), 0);
  const engagement = (i: BetIdea) => i.tails + i.fades + i.comments + likes(i);
  const trending = [...openIdeas].sort((a, b) => engagement(b) - engagement(a) || newest(a, b));
  const noOpen = (what: string) => (
    <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
      <Typography variant="subtitle1">No open calls right now</Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>{what}</Typography>
    </Box>
  );

  return (
    <Screen
      onRefresh={onRefresh}
      refreshing={refreshing}
      top={
        <>
          <FeedTopBar onSearch={onSearch} />
          <PillTabs<FeedTab>
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'live', label: 'Live', badge: (isLive ? 1 : 0) + liveBets.length || undefined },
              { key: 'following', label: 'Following' },
              { key: 'ideas', label: 'Bet ideas' },
              { key: 'trending', label: 'Trending' },
            ]}
          />
        </>
      }
      nav={<BottomNav value="feed" onChange={onNavigate} />}
    >
      {status}
      {!status && tab === 'live' && (
        <>
          {/* A show on air first (its banner), then the bets in play, then what's been said on the show. */}
          {isLive && items.filter((it) => it.kind === 'live').map(renderItem)}
          {liveBets.length > 0 && isLive && <SectionLabel>Bets in play · {liveBets.length}</SectionLabel>}
          {liveBets.length > 0 && <LiveBets bets={liveBets} onOpen={(b) => onOpenIdea?.(b.idea)} initialSheet={initialLiveSheet} />}
          {isLive && liveBets.length > 0 && <SectionLabel>On the show</SectionLabel>}
          {isLive && items.filter((it) => it.kind !== 'live').map(renderItem)}
          {!isLive && !liveBets.length && (
            <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
              <Typography variant="subtitle1">Nothing live right now</Typography>
              <Typography variant="body2" color="text.secondary">
                Bets show up here while their games are on, with how close each one is. You Better You Bet airs weekday mornings — we'll ping you when it starts.
              </Typography>
            </Box>
          )}
        </>
      )}
      {!status && tab === 'following' && (!following.length ? <PersonalizeCard /> : followedItems.length ? followedItems.map(renderItem) : noOpen('Calls from people you follow land here the moment they’re found, until they have a result.'))}
      {!status && tab === 'ideas' && (ideasNewest.length ? ideaList(ideasNewest) : noOpen('Every open bet from people you follow, newest first.'))}
      {!status && tab === 'trending' && (trending.length ? ideaList(trending) : noOpen('The open calls with the most tails, fades, comments and likes.'))}
      {!status && tab !== 'live' && onLoadMore && <LoadMore onClick={onLoadMore} busy={loadingMore} />}
    </Screen>
  );
}
