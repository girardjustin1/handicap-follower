import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes } from '@mui/material/styles';
import YouTube from '@mui/icons-material/YouTube';
import PushPinRounded from '@mui/icons-material/PushPinRounded';
import type { BetIdea, Episode, Handicapper, Moment, Person } from '../domain/types';
import { fmtCount, shortName } from '../domain/format';
import { BetIdeaCard, DiscordPostedIn, TimestampLink, XPostLink } from './bet';
import { Byline, EngagementBar, PersonAvatar, Thread } from './social';
import { CapperLink } from './capperLink';
import { HeartButton } from './save';
import { postShareTarget } from '../share/link';
import { ideaTitle, votingClosed } from '../domain/derive';

const pulse = keyframes`0%{box-shadow:0 0 0 0 rgba(224,54,79,.5)}70%{box-shadow:0 0 0 8px rgba(224,54,79,0)}100%{box-shadow:0 0 0 0 rgba(224,54,79,0)}`;

export function LiveDot() {
  return <Box component="span" sx={{ width: 8, height: 8, borderRadius: 4, bgcolor: 'fade.main', display: 'inline-block', animation: `${pulse} 1.6s infinite` }} />;
}

/** A transcript moment (or X post) with the bet ideas the engine attached to it. */
export function MomentPost({ moment, author, ideas, episode, videoAt, now, pinned, replies, followed, onOpenIdea, onOpenAuthor, onOpenComments }: {
  moment: Moment;
  author: Handicapper;
  ideas: BetIdea[];
  episode?: Episode;
  videoAt?: (t: number) => string;
  now: number;
  pinned?: boolean;
  /** Comments in this moment's own thread. */
  replies?: number;
  /** You follow the author: the avatar's badge shows ✓ instead of +. */
  followed?: boolean;
  onOpenIdea?: (i: BetIdea) => void;
  onOpenAuthor?: () => void;
  onOpenComments?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = moment.text.length > 180;
  const lead = ideas.find((i) => i.attribution !== 'lean') ?? ideas[0];
  const totals = ideas.reduce((a, i) => ({ comments: a.comments + i.comments, tails: a.tails + i.tails, fades: a.fades + i.fades }), { comments: 0, tails: 0, fades: 0 });

  return (
    <Box data-moment={moment.id} sx={{ pt: 2, borderBottom: 1, borderColor: 'divider' }}>
      {pinned && (
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary', pl: 9, mb: 0.5 }}>
          <PushPinRounded sx={{ fontSize: 13 }} />
          <Typography variant="caption">Latest from the show</Typography>
        </Stack>
      )}
      <Thread avatar={<ButtonBase onClick={onOpenAuthor} sx={{ borderRadius: 99 }}><PersonAvatar person={author} followable followed={followed} /></ButtonBase>}>
        <Byline person={author} postedAt={moment.postedAt} now={now} onOpen={onOpenAuthor} />
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25, mb: 0.75 }}>
          {moment.source.kind === 'youtube' ? (
            <>
              <YouTube sx={{ fontSize: 16, color: '#FF0033' }} />
              <Typography variant="caption" color="text.secondary" noWrap>{episode?.title}</Typography>
              {videoAt && <TimestampLink t={moment.source.t} href={videoAt(moment.source.t)} />}
            </>
          ) : moment.source.kind === 'x' ? (
            <XPostLink url={moment.source.url} />
          ) : (
            <DiscordPostedIn channel={moment.source.channel} />
          )}
        </Stack>
        <Typography variant="body1" sx={!expanded && long ? { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}>
          {moment.text}
        </Typography>
        {long && !expanded && (
          <ButtonBase onClick={() => setExpanded(true)} sx={{ color: 'primary.main', fontWeight: 700, fontSize: 14, mt: 0.25 }}>read more</ButtonBase>
        )}
        {moment.ideaIds.length === 0 && (
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
            Betting context · no bet named
          </Typography>
        )}
        {ideas.map((i) => <BetIdeaCard key={i.id} idea={i} saveable={false} now={now} capper={shortName(author.name)} moment={moment} onOpen={() => onOpenIdea?.(i)} />)}
        <EngagementBar
          idea={{ ...totals, comments: replies ?? totals.comments }}
          // Tail / fade counts show once you've voted on a bet here, or its voting has closed.
          revealed={!ideas.length || ideas.some((i) => !!i.myVote || votingClosed(i, now))}
          onComments={onOpenComments ?? (lead ? () => onOpenIdea?.(lead) : undefined)}
          // One bet: its link. Several: the first confirmed one.
          share={postShareTarget(ideas, author)}
          // One ♡ per post: a post with one bet saves that bet (Saved › Bets); otherwise the post.
          save={
            ideas.length === 1
              ? <HeartButton kind="idea" id={ideas[0].id} label={ideaTitle(ideas[0])} sx={{ my: -0.75 }} />
              : <HeartButton kind="moment" id={moment.id} label={`${author.name.split(' ')[0]}’s moment`} sx={{ my: -0.75 }} />
          }
        />
      </Thread>
    </Box>
  );
}

export function EngineNote({ engine, text, postedAt, now, onOpen }: { engine: Person; text: string; postedAt: string; now: number; onOpen?: () => void }) {
  return (
    <Box sx={{ pt: 2, borderBottom: 1, borderColor: 'divider' }}>
      <Thread avatar={<PersonAvatar person={engine} />}>
        <Byline person={engine} postedAt={postedAt} now={now} />
        <ButtonBase onClick={onOpen} sx={{ display: 'block', textAlign: 'left', mt: 0.25 }}>
          <Typography variant="body1">{text}</Typography>
        </ButtonBase>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>Line watch · from TheRundown prices</Typography>
      </Thread>
    </Box>
  );
}

export function LiveBanner({ author, episode, listeners, latest, onOpen, onOpenAuthor }: { author: Handicapper; episode: Episode; listeners: number; latest?: string; onOpen?: () => void; onOpenAuthor?: () => void }) {
  return (
    <ButtonBase
      component="div"
      onClick={onOpen}
      sx={(t) => ({ display: 'block', textAlign: 'left', mx: 2, mt: 1, mb: 1, p: 2, width: 'calc(100% - 32px)', borderRadius: 3, bgcolor: alpha(t.palette.fade.main, 0.06), border: 1, borderColor: alpha(t.palette.fade.main, 0.2) })}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <CapperLink name={author.name} onOpen={onOpenAuthor}><PersonAvatar person={author} size={40} /></CapperLink>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <LiveDot />
            <Typography variant="caption" sx={{ fontWeight: 800, color: 'fade.main', letterSpacing: '0.06em' }}>LIVE</Typography>
            <Typography variant="caption" color="text.secondary">· {fmtCount(listeners)} following along</Typography>
          </Stack>
          <Typography variant="subtitle2" noWrap>{episode.title}</Typography>
        </Box>
      </Stack>
      {latest && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25, fontStyle: 'italic', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          “{latest}”
        </Typography>
      )}
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
        Transcribing as it airs · bet ideas appear below as he names them
      </Typography>
    </ButtonBase>
  );
}

/** Following nobody: the Feed and the Board's ★ Following show only followed cappers' bets, so point the way there. */
export function PersonalizeCard({ onStart }: { onStart?: () => void }) {
  return (
    <Box sx={{ mx: 2, my: 1, p: 2, borderRadius: 3, bgcolor: 'background.subtle' }}>
      <Typography variant="subtitle1">Follow cappers to see their bets</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Your feed, and ★ Following on the Board, show every bet the handicappers you follow name, with the lines to match.
      </Typography>
      <ButtonBase onClick={onStart} sx={{ mt: 1.5, px: 1.75, py: 0.9, borderRadius: 99, bgcolor: 'background.default', color: 'primary.main', fontWeight: 700, fontSize: 14 }}>
        Find cappers ›
      </ButtonBase>
    </Box>
  );
}

/** "Show older" at the bottom of a list that pages. */
export function LoadMore({ onClick, busy = false }: { onClick?: () => void; busy?: boolean }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 2.5 }}>
      <Button variant="outlined" color="inherit" disabled={busy} onClick={onClick} startIcon={busy ? <CircularProgress size={14} color="inherit" /> : undefined}>
        {busy ? 'Loading…' : 'Show older'}
      </Button>
    </Box>
  );
}

/**
 * Where real bets stand: loading, signed out, or a failed load (with Try again).
 * Shown in place of a list, never alongside sample data.
 */
export function LoadState({ state, message, onRetry, onSignIn }: { state: 'loading' | 'signed-out' | 'error'; message?: string; onRetry?: () => void; onSignIn?: () => void }) {
  if (state === 'loading') {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}>
        <CircularProgress aria-label="Loading bets" />
      </Box>
    );
  }
  const signedOut = state === 'signed-out';
  return (
    <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
      <Typography variant="subtitle1">{signedOut ? 'Log in to see the bets' : 'Couldn’t load the bets'}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {signedOut ? 'Handicappers’ calls are for members. Log in with your phone or email.' : (message ?? 'Check your connection and try again.')}
      </Typography>
      <Button variant="contained" sx={{ mt: 2 }} onClick={signedOut ? onSignIn : onRetry}>
        {signedOut ? 'Log in' : 'Try again'}
      </Button>
    </Box>
  );
}
