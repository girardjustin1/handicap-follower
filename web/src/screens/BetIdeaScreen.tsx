import { useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import type { BetIdea, Episode, Game, Handicapper, Moment, Person, Take } from '../domain/types';
import { BET_TYPE_LABEL, fmtKickoff, fmtPrice, shortName } from '../domain/format';
import { isParlay, isSameGame, pricedLegs } from '../domain/parlay';
import { ParlayCard, ParlayPriceTable } from '../components/parlay';
import { ideaTitle, votingClosed } from '../domain/derive';
import { ProfileTopBar, Screen } from '../components/chrome';
import { DiscordPostedIn, LinesList, MatchStatus, ResultBadge, SportTag, TimestampLink, XPostLink } from '../components/bet';
import { SAMPLES } from '../components/autofill';
import { HeartButton } from '../components/save';
import { CapperLink } from '../components/capperLink';
import { Byline, Composer, EngagementBar, PersonAvatar, TailFadeVote, TakeCard } from '../components/social';
import { ideaShareTarget } from '../share/link';
import { BetTracker } from '../components/betTracker';
import { raceOf } from '../domain/race';
import { stateAt, type GameFeed } from '../domain/game';

interface Props {
  idea: BetIdea;
  moment: Moment;
  author: Handicapper;
  episode?: Episode;
  videoAt?: (t: number) => string;
  /** Everyone's takes on this bet ("The conversation"). */
  takes: Take[];
  /** Reply count for a take's thread. */
  replyCount?: (takeId: string) => number;
  people: Person[];
  /** You — left out of the @mention list. */
  viewerId?: string;
  now: number;
  /** Tail / Fade closed (kickoff or graded). Default: worked out from `now`. */
  closed?: boolean;
  onBack?: () => void;
  onVote?: (v: 'tail' | 'fade') => void;
  /** Post your take (with your current vote) from the composer. */
  onPostTake?: (text: string) => void;
  onOpenTake?: (take: Take) => void;
  onOpenAuthor?: () => void;
  /** Open a leg's game page, when it has one. */
  onOpenGame?: (game: Game) => void;
  hasGame?: (game: Game) => boolean;
  /** The leg's game with its plays (live or saved), for the bet tracker. Football single bets only. */
  feed?: GameFeed;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Typography variant="overline" color="text.secondary" component="div" sx={{ px: 2, pt: 2.5, pb: 0.5 }}>{children}</Typography>;
}

export function BetIdeaScreen({ idea, moment, author, episode, videoAt, takes, replyCount = () => 0, people, viewerId, now, closed: closedProp, onBack, onVote, onPostTake, onOpenTake, onOpenAuthor, onOpenGame, hasGame = () => false, feed }: Props) {
  const [sort, setSort] = useState<'trending' | 'newest'>('trending');
  const closed = closedProp ?? votingClosed(idea, now);
  const sayingRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLInputElement>(null);
  // Tapping the comment count jumps to the conversation and opens the composer.
  const jumpToConversation = () => {
    sayingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    composerRef.current?.focus({ preventScroll: true });
  };
  const leg = idea.legs[0];
  const parlay = isParlay(idea);
  // How close the bet is, play by play (domain/race.ts): one leg, football, a line we can read.
  const race = useMemo(
    () => (feed && !parlay && idea.legs.length === 1 ? raceOf(leg, idea.betType, stateAt(feed), idea.lines.map((l) => l.line).filter((n): n is number => n !== null)) : null),
    [feed, parlay, idea, leg],
  );
  const person = (id: string) => people.find((p) => p.id === id)!;
  // A guest pick shares under the guest's own profile when they have one.
  const guest = idea.guestId ? people.find((p) => p.id === idea.guestId) : undefined;
  const t = moment.source.kind === 'youtube' ? moment.source.t : null;
  const heat = (tk: Take) => Object.values(tk.reactions).reduce((a, n) => a + n, 0) + replyCount(tk.id) * 2;
  // @mentions: the handicapper who made the call and everyone who's taken a side here (not you).
  const mentionables = [author, ...takes.map((tk) => people.find((p) => p.id === tk.authorId))].filter((p): p is Person => !!p && p.id !== viewerId);
  const visible = [...takes].sort((a, b) => (sort === 'newest' ? b.postedAt.localeCompare(a.postedAt) : heat(b) - heat(a)));

  return (
    <Screen
      top={<ProfileTopBar subtitle="Bet idea" onBack={onBack} actions={<HeartButton kind="idea" id={idea.id} label={ideaTitle(idea)} variant="round" />} />}
      nav={
        <Box sx={{ flexShrink: 0, bgcolor: 'background.default', borderTop: 1, borderColor: 'divider', pt: 1 }}>
          <Composer
            placeholder={closed ? (idea.myVote ? `How’s your ${idea.myVote} looking?` : 'Voting’s closed. Say how it’s going…') : idea.myVote ? `Why are you ${idea.myVote === 'tail' ? 'tailing' : 'fading'}?` : 'Tail or fade? Make your case.'}
            onSubmit={onPostTake}
            inputRef={composerRef}
            sample={SAMPLES.take}
            mentionables={mentionables}
          />
        </Box>
      }
    >
      <Box sx={{ px: 2, pt: 1 }}>
        {/* Avatar, name and tagline: one tap to their profile. */}
        <CapperLink block name={author.name} onOpen={onOpenAuthor}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <PersonAvatar person={author} />
            <Box>
              <Byline person={author} now={now} />
              <Typography variant="caption" color="text.secondary">{author.tagline}</Typography>
            </Box>
          </Stack>
        </CapperLink>

        {parlay ? (
          <>
            {idea.attribution !== 'own' && (
              <Typography variant="caption" component="div" sx={{ fontWeight: 700, color: 'secondary.main', mt: 2 }}>
                {idea.attribution === 'guest' ? `Guest pick · ${idea.guestName}` : 'Lean, not a bet'}
              </Typography>
            )}
            <ParlayCard idea={idea} now={now} variant="page" capper={shortName(author.name)} moment={moment} onOpenGame={onOpenGame} hasGame={hasGame} />
          </>
        ) : (
          <>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 2 }}>
            <SportTag sport={leg.game.sport} label={BET_TYPE_LABEL[idea.betType]} />
            {idea.attribution !== 'own' && (
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'secondary.main' }}>
                · {idea.attribution === 'guest' ? `Guest pick · ${idea.guestName}` : 'Lean, not a bet'}
              </Typography>
            )}
          </Stack>
          <Typography variant="h5" sx={{ mt: 0.5 }}>{ideaTitle(idea)}</Typography>
          {idea.result !== 'pending' && (
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', my: 0.5 }}>
              <ResultBadge result={idea.result} />
              <Typography variant="caption" color="text.secondary">Graded{idea.legs.length > 1 ? ` · ${idea.legs.filter((l) => l.result === 'won').length} of ${idea.legs.length} legs won` : ''}</Typography>
            </Stack>
          )}
          {idea.legs.map((l) =>
            onOpenGame && hasGame(l.game) ? (
              <ButtonBase key={l.selection} onClick={() => onOpenGame(l.game)} sx={{ display: 'flex', width: '100%', justifyContent: 'space-between', textAlign: 'left', gap: 0.5, fontSize: 14, color: 'primary.main', fontWeight: 700 }}>
                <span>{l.game.away} @ {l.game.home} · {fmtKickoff(l.game.startsAt)}</span>
                <ChevronRightRounded sx={{ fontSize: 18, flexShrink: 0 }} />
              </ButtonBase>
            ) : (
              <Typography key={l.selection} variant="body2" color="text.secondary">
                {l.game.away} @ {l.game.home} · {fmtKickoff(l.game.startsAt)}
              </Typography>
            ),
          )}
          <Typography variant="body2" color="text.secondary">
            {moment.source.kind === 'youtube' ? 'Said on air' : 'Posted'}: <b>{idea.legs.map((l) => l.selection).join(' + ')}</b>
            {idea.statedPrice !== null && ` at ${fmtPrice(idea.statedPrice)}`}
          </Typography>
          </>
        )}
        <Box sx={{ mt: 1 }}><MatchStatus idea={idea} /></Box>
        {race && <BetTracker race={race} />}

        <TailFadeVote idea={idea} onVote={onVote} closed={closed} closesLabel={idea.result !== 'pending' ? 'graded' : 'closes at kickoff'} />
        <EngagementBar idea={idea} onComments={jumpToConversation} share={ideaShareTarget(idea, author, guest)} revealed={!!idea.myVote || closed} />
      </Box>

      <SectionLabel>The call</SectionLabel>
      <Box sx={{ mx: 2, p: 1.75, borderRadius: 3, bgcolor: 'background.subtle' }}>
        <Typography variant="body2" sx={{ fontStyle: 'italic' }}>“{moment.text}”</Typography>
        {t !== null && videoAt && (
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 1 }}>
            <TimestampLink t={t} href={videoAt(t)} />
            <Typography variant="caption" color="text.secondary" noWrap>{episode?.title}</Typography>
          </Stack>
        )}
        {moment.source.kind === 'x' && <Box sx={{ mt: 1 }}><XPostLink url={moment.source.url} /></Box>}
        {moment.source.kind === 'discord' && <Box sx={{ mt: 1 }}><DiscordPostedIn channel={moment.source.channel} /></Box>}
        <Stack spacing={1} sx={{ mt: 1.5 }}>
          {idea.reasons.map((r) => (
            <Stack key={r.text} direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <Box sx={(th) => ({ width: 6, height: 6, borderRadius: 3, mt: '7px', flexShrink: 0, bgcolor: alpha(th.palette.primary.main, 0.6) })} />
              <Typography variant="body2" sx={{ flex: 1 }}>
                {r.text}
                {r.t !== undefined && videoAt && <> <TimestampLink t={r.t} href={videoAt(r.t)} /></>}
              </Typography>
            </Stack>
          ))}
        </Stack>
      </Box>

      {parlay && pricedLegs(idea) > 0 && (
        <>
          <SectionLabel>The price</SectionLabel>
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary', px: 2, pb: 1 }}>
            Each leg at each book (TheRundown); amber is the book’s line where it moved from the call. Multiplied assumes the legs are independent
            {isSameGame(idea.legs) ? '; these are all one game, so the book’s same-game price will differ' : ''}.
          </Typography>
          <ParlayPriceTable idea={idea} />
        </>
      )}

      <SectionLabel>The line</SectionLabel>
      {idea.betType === 'teaser' && idea.lines.length > 0 && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 2, pb: 1 }}>
          Books can't pre-load a teaser. Open the game, add both legs, then switch your slip to Teaser.
        </Typography>
      )}
      <LinesList idea={idea} />
      {idea.linesAreSample && (
        <Typography variant="caption" color="text.disabled" component="div" sx={{ px: 2, pt: 0.75 }}>Sample prices until TheRundown is connected.</Typography>
      )}

      <Stack ref={sayingRef} direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, pt: 3, pb: 1, scrollMarginTop: 8 }}>
        <Typography variant="subtitle1" color="text.secondary">The conversation</Typography>
        <ButtonBase onClick={() => setSort(sort === 'trending' ? 'newest' : 'trending')} sx={{ color: 'primary.main', fontWeight: 700, fontSize: 13, gap: 0.25 }}>
          <KeyboardArrowDownRounded sx={{ fontSize: 18 }} />
          {sort === 'trending' ? 'Trending' : 'Newest'}
        </ButtonBase>
      </Stack>
      {visible.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 3 }}>
          No takes yet. Tail or fade, then make your case — you'll be first.
        </Typography>
      ) : (
        visible.map((tk) => (
          <Box key={tk.id} sx={{ pt: 1.5, borderBottom: 1, borderColor: 'divider' }}>
            <TakeCard take={tk} author={person(tk.authorId)} idea={idea} replies={replyCount(tk.id)} now={now} onOpenThread={() => onOpenTake?.(tk)} />
          </Box>
        ))
      )}
      <Box sx={{ height: 16 }} />
    </Screen>
  );
}
