import { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { BetIdea, Episode, FeedItem, Handicapper, Moment, Person, Take, ThreadRef } from '../domain/types';
import { BottomNav, FeedTopBar, PillTabs, Screen, type NavKey } from '../components/chrome';
import { EngineNote, LiveBanner, MomentPost, PersonalizeCard } from '../components/feedItems';
import { Byline, PersonAvatar, TakeCard, Thread } from '../components/social';
import { BetIdeaCard } from '../components/bet';

export type FeedTab = 'live' | 'following' | 'ideas' | 'trending' | 'saved';

export interface FeedData {
  items: FeedItem[];
  moments: Moment[];
  ideas: BetIdea[];
  handicappers: Handicapper[];
  people: Person[];
  episode: Episode;
  videoAt: (t: number) => string;
  takes: Take[];
  /** Comments in a post's thread. */
  replyCount: (ref: ThreadRef) => number;
}

interface Props extends FeedData {
  now: number;
  initialTab?: FeedTab;
  following?: string[];
  onOpenIdea?: (i: BetIdea) => void;
  onOpenHandicapper?: (h: Handicapper) => void;
  onOpenThread?: (ref: ThreadRef) => void;
  onSearch?: () => void;
  onNavigate?: (k: NavKey) => void;
}

export function FeedScreen({ items, moments, ideas, handicappers, people, episode, videoAt, takes, replyCount, now, initialTab = 'following', following = ['kostos', 'abebefe'], onOpenIdea, onOpenHandicapper, onOpenThread, onSearch, onNavigate }: Props) {
  const [tab, setTab] = useState<FeedTab>(initialTab);
  const moment = (id: string) => moments.find((m) => m.id === id)!;
  const idea = (id: string) => ideas.find((i) => i.id === id)!;
  const person = (id: string) => people.find((p) => p.id === id)!;
  const capper = (id: string) => handicappers.find((h) => h.id === id)!;
  const isLive = items.some((i) => i.kind === 'live');

  const renderItem = (it: FeedItem) => {
    switch (it.kind) {
      case 'live': {
        const latest = items.find((x) => x.kind === 'moment');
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
        return (
          <MomentPost
            key={it.id}
            moment={m}
            author={capper(m.handicapperId)}
            ideas={m.ideaIds.map(idea)}
            episode={episode}
            videoAt={videoAt}
            now={now}
            pinned={it.pinned}
            replies={replyCount({ kind: 'moment', id: m.id })}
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
          <Thread avatar={<PersonAvatar person={h} size={36} />}>
            <Byline person={h} postedAt={m.postedAt} now={now} />
            <BetIdeaCard idea={i} onOpen={() => onOpenIdea?.(i)} />
          </Thread>
        </Box>
      );
    });

  const followedItems = items.filter((it) => it.kind !== 'moment' || following.includes(moment(it.momentId).handicapperId));
  const ideasNewest = [...ideas].filter((i) => following.includes(i.handicapperId)).sort((a, b) => moment(b.momentId).postedAt.localeCompare(moment(a.momentId).postedAt));
  const trending = [...ideas].sort((a, b) => b.tails + b.fades + b.comments * 3 - (a.tails + a.fades + a.comments * 3));

  return (
    <Screen
      top={
        <>
          <FeedTopBar onSearch={onSearch} />
          <PillTabs<FeedTab>
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'live', label: 'Live', badge: isLive ? 1 : undefined },
              { key: 'following', label: 'Following' },
              { key: 'ideas', label: 'Bet ideas' },
              { key: 'trending', label: 'Trending' },
              { key: 'saved', label: 'Saved' },
            ]}
          />
        </>
      }
      nav={<BottomNav value="feed" onChange={onNavigate} inbox={1} />}
    >
      {tab === 'live' &&
        (isLive ? items.map(renderItem) : (
          <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
            <Typography variant="subtitle1">Nobody's live right now</Typography>
            <Typography variant="body2" color="text.secondary">You Better You Bet airs weekday mornings. We'll ping you when it starts.</Typography>
          </Box>
        ))}
      {tab === 'following' && (following.length ? followedItems.map(renderItem) : <PersonalizeCard />)}
      {tab === 'ideas' && ideaList(ideasNewest)}
      {tab === 'trending' && ideaList(trending)}
      {tab === 'saved' && (
        <Stack sx={{ px: 3, py: 6, textAlign: 'center' }} spacing={0.5}>
          <Typography variant="subtitle1">No saved bets</Typography>
          <Typography variant="body2" color="text.secondary">Tap the heart on any bet idea to keep it here.</Typography>
        </Stack>
      )}
    </Screen>
  );
}
