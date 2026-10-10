/**
 * EXPLORATION ONLY (Explorations/Parlay card): pieces the three parlay directions share,
 * and the two places they're shown in — a Feed post and the Bet idea page. These copy
 * the live MomentPost / BetIdeaScreen layouts so the cards can be judged in place; the
 * live screens are untouched.
 */
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes } from '@mui/material/styles';
import YouTube from '@mui/icons-material/YouTube';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import RemoveCircleRounded from '@mui/icons-material/RemoveCircleRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import HelpRounded from '@mui/icons-material/HelpRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import type { BookId, Episode, Handicapper, Moment } from '../../domain/types';
import { BOOKS, fmtLine, fmtPrice, shortName } from '../../domain/format';
import { ideaTitle } from '../../domain/derive';
import { ProfileTopBar } from '../chrome';
import { LiveDot } from '../feedItems';
import { DiscordPostedIn, TimestampLink, XPostLink } from '../bet';
import { HeartButton } from '../save';
import { Byline, EngagementBar, PersonAvatar, TailFadeVote, Thread } from '../social';
import { MONO } from '../../theme/theme';
import { isSameGame, legMarket, lineKind, sameLine, legGame, legShort, legState, multiply, pickedSide, tally, toDecimal, type LegState, type ParlayIdea, type ParlayLeg } from './model';
import { STATE_COLOR, legPrice, legWhen, placeable } from './labels';

export interface CardProps {
  idea: ParlayIdea;
  now: number;
  /** feed: inside a post (collapses long parlays); page: the Bet idea screen (everything open). */
  variant: 'feed' | 'page';
  /** Who made it, for "Cody's price". */
  capper: string;
  onOpen?: () => void;
  onCta?: () => void;
}




/** The rail node for a leg: hollow when it's to come, a pulsing ring when live, a check or cross once graded. */
export function LegDot({ state }: { state: LegState }) {
  if (state === 'won') return <CheckCircleRounded sx={{ fontSize: 20, color: 'tail.main', display: 'block' }} />;
  if (state === 'lost') return <CancelRounded sx={{ fontSize: 20, color: 'fade.main', display: 'block' }} />;
  if (state === 'push') return <RemoveCircleRounded sx={{ fontSize: 20, color: 'text.secondary', display: 'block' }} />;
  const live = state === 'live';
  return (
    <Box sx={{ width: 20, height: 20, display: 'grid', placeItems: 'center' }}>
      <Box sx={{ width: 15, height: 15, borderRadius: 8, border: 2, borderColor: live ? 'fade.main' : state === 'ruling' ? 'pending.main' : 'text.disabled', bgcolor: 'background.default', display: 'grid', placeItems: 'center' }}>
        {live && <Box sx={{ transform: 'scale(0.6)', display: 'flex' }}><LiveDot /></Box>}
      </Box>
    </Box>
  );
}

/** A small status icon at the end of a row. */
export function StatusIcon({ state }: { state: LegState }) {
  const label = { won: 'Won', lost: 'Lost', push: 'Push', live: 'Live', upcoming: 'Not started', ruling: 'Awaiting a ruling' }[state];
  const sx = { fontSize: 18, color: STATE_COLOR[state], display: 'block' };
  return (
    <Box component="span" role="img" aria-label={label} sx={{ flexShrink: 0, display: 'grid', placeItems: 'center', width: 20, height: 20 }}>
      {state === 'won' ? <CheckCircleRounded sx={sx} /> : state === 'lost' ? <CancelRounded sx={sx} /> : state === 'push' ? <RemoveCircleRounded sx={sx} /> : state === 'live' ? <LiveDot /> : state === 'ruling' ? <HelpRounded sx={sx} /> : <ScheduleRounded sx={sx} />}
    </Box>
  );
}

/** Two mini team marks; the side the leg is on is solid, the other faded. Totals and props: both plain. */
export function TeamPair({ leg }: { leg: ParlayLeg }) {
  const side = pickedSide(leg);
  const mark = (abbr: string, on: boolean) => (
    <Box
      sx={(t) => ({
        width: 24, height: 24, borderRadius: '7px', display: 'grid', placeItems: 'center', fontSize: 9, fontWeight: 800, letterSpacing: '-0.02em',
        bgcolor: on ? t.palette.text.primary : 'background.subtle', color: on ? t.palette.background.default : 'text.secondary',
      })}
    >
      {abbr}
    </Box>
  );
  return (
    <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0 }} aria-label={legGame(leg)}>
      {mark(leg.game.awayAbbr, side === 'away')}
      {mark(leg.game.homeAbbr, side === 'home')}
    </Stack>
  );
}

/** SAMPLE live progress under a leg: where it stands, and a thin bar toward the line. */
export function LiveHint({ live }: { live: NonNullable<ParlayLeg['live']> }) {
  return (
    <Box sx={{ mt: 0.5 }}>
      <Typography variant="caption" component="div" sx={{ color: 'fade.main', fontWeight: 700, lineHeight: 1.3 }}>{live.label}</Typography>
      {live.progress !== undefined && (
        <Box sx={{ mt: 0.5, height: 4, borderRadius: 2, bgcolor: 'background.subtle', overflow: 'hidden', maxWidth: 180 }} aria-hidden>
          <Box sx={{ height: '100%', width: `${Math.round(live.progress * 100)}%`, bgcolor: 'fade.main', borderRadius: 2 }} />
        </Box>
      )}
    </Box>
  );
}


/** One segment per leg, coloured by where it stands. */
export function LegProgress({ idea, now, height = 4 }: { idea: ParlayIdea; now: number; height?: number }) {
  return (
    <Stack direction="row" spacing={0.375} sx={{ flex: 1, minWidth: 0 }} aria-hidden>
      {idea.legs.map((l, k) => {
        const s = legState(l, now);
        return <Box key={k} sx={{ flex: 1, height, borderRadius: height, bgcolor: s === 'upcoming' ? 'divider' : STATE_COLOR[s], opacity: s === 'live' ? 0.6 : 1 }} />;
      })}
    </Stack>
  );
}




/** The big CTA: the capper's own bet link if he posted one, else the page with each leg's price. */
export function ParlayCta({ idea, capper, now, onClick, size = 'large' }: { idea: ParlayIdea; capper: string; now: number; onClick?: () => void; size?: 'large' | 'medium' }) {
  if (idea.result !== 'pending' || tally(idea, now).dead) return null;
  if (!placeable(idea, now)) {
    return <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>Under way · it can’t be placed as one bet any more</Typography>;
  }
  const link = idea.capperLink;
  const b = link ? BOOKS[link.book] : null;
  return (
    <Box>
      <Button
        fullWidth
        size={size}
        variant="contained"
        onClick={onClick}
        endIcon={b ? <OpenInNewRounded sx={{ fontSize: '16px !important' }} /> : undefined}
        sx={b ? { bgcolor: b.color, color: '#fff', '&:hover': { bgcolor: b.color, filter: 'brightness(0.94)' } } : undefined}
      >
        {b ? `Tail on ${b.name}` : `Build it · ${idea.legs.length} legs`}
      </Button>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary', textAlign: 'center', mt: 0.5 }}>
        {b ? `${capper}’s own bet link · loads the whole parlay` : 'Opens each game in your book · add the legs to one slip'}
      </Typography>
    </Box>
  );
}

/** Mono price, as the app shows numbers. */
export function Price({ value, size = 15, color = 'text.primary' }: { value: number; size?: number; color?: string }) {
  return <Typography component="span" sx={{ fontFamily: MONO, fontVariantNumeric: 'tabular-nums', fontWeight: 700, fontSize: size, color, lineHeight: 1.1, whiteSpace: 'nowrap' }}>{fmtPrice(value)}</Typography>;
}

export const CardHeart = ({ idea }: { idea: ParlayIdea }) => <HeartButton kind="idea" id={idea.id} label={ideaTitle(idea)} sx={{ position: 'absolute', top: 4, right: 4 }} />;

// ---- where the card lives -------------------------------------------------------------

/** A Feed post (copy of MomentPost's layout) with a parlay card in it. */
export function ParlayPost({ moment, author, episode, now, idea, children }: { moment: Moment; author: Handicapper; episode?: Episode; now: number; idea: ParlayIdea; children: ReactNode }) {
  return (
    <Box sx={{ pt: 2, borderBottom: 1, borderColor: 'divider' }}>
      <Thread avatar={<PersonAvatar person={author} followable />}>
        <Byline person={author} postedAt={moment.postedAt} now={now} />
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25, mb: 0.75, minWidth: 0 }}>
          {moment.source.kind === 'youtube' ? (
            <>
              <YouTube sx={{ fontSize: 16, color: '#FF0033' }} />
              <Typography variant="caption" noWrap sx={{ color: 'text.secondary', minWidth: 0 }}>{episode?.title}</Typography>
              {episode && <TimestampLink t={moment.source.t} href={`${episode.videoUrl}&t=${moment.source.t}s`} />}
            </>
          ) : moment.source.kind === 'x' ? <XPostLink url={moment.source.url} /> : <DiscordPostedIn channel={moment.source.channel} />}
        </Stack>
        <Typography variant="body1" sx={{ whiteSpace: 'pre-line', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>
          {moment.text}
        </Typography>
        {children}
        <EngagementBar idea={idea} save={<HeartButton kind="moment" id={moment.id} label={`${shortName(author.name)}’s post`} sx={{ my: -0.75 }} />} />
      </Thread>
    </Box>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <Typography variant="overline" component="div" sx={{ color: 'text.secondary', px: 2, pt: 2.5, pb: 0.5 }}>{children}</Typography>;
}

/** Each leg's price at each book, and the legs multiplied per book. */
export function PriceTable({ idea }: { idea: ParlayIdea }) {
  const books: BookId[] = ['draftkings', 'fanduel', 'betmgm', 'caesars'];
  const cell = { width: 48, flexShrink: 0, textAlign: 'right' as const };
  const perBook = books.map((b) => {
    const ps = idea.legs.map((_, k) => idea.legLines?.[k]?.find((l) => l.book === b)?.price);
    return ps.every((p) => p !== undefined) ? multiply(ps as number[]) : null;
  });
  const best = perBook.reduce<number | null>((m, p) => (p !== null && (m === null || toDecimal(p) > toDecimal(m)) ? p : m), null);
  return (
    <Box sx={{ mx: 2, borderRadius: 3, border: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Stack direction="row" sx={{ px: 1.5, py: 1, bgcolor: 'background.subtle', alignItems: 'center' }}>
        <Typography variant="caption" sx={{ flex: 1, minWidth: 0, fontWeight: 700, color: 'text.secondary' }}>Leg</Typography>
        {books.map((b) => <Typography key={b} variant="caption" sx={{ ...cell, fontWeight: 800, color: 'text.secondary' }}>{BOOKS[b].short}</Typography>)}
      </Stack>
      {idea.legs.map((l, k) => (
        <Stack key={k} direction="row" sx={{ px: 1.5, py: 0.9, borderTop: 1, borderColor: 'divider', alignItems: 'center' }}>
          <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{legShort(l)}</Typography>
          {books.map((b) => {
            const line = idea.legLines?.[k]?.find((x) => x.book === b);
            const moved = line && !sameLine(l, line.line);
            return (
              <Box key={b} sx={cell}>
                {line ? <Price value={line.price} size={12} color="text.secondary" /> : <Typography variant="caption" sx={{ color: 'text.disabled' }}>—</Typography>}
                {moved && <Typography component="div" sx={{ fontSize: 10, fontWeight: 700, color: 'pending.main' }}>{fmtLine(line.line, lineKind(l))}</Typography>}
              </Box>
            );
          })}
        </Stack>
      ))}
      <Stack direction="row" sx={{ px: 1.5, py: 1, borderTop: 1, borderColor: 'divider', alignItems: 'center', bgcolor: 'background.subtle' }}>
        <Typography variant="caption" sx={{ flex: 1, minWidth: 0, fontWeight: 800 }}>Multiplied</Typography>
        {perBook.map((p, i) => (
          <Box key={books[i]} sx={cell}>{p !== null ? <Price value={p} size={12} color={p === best ? 'tail.main' : 'text.primary'} /> : <Typography variant="caption" sx={{ color: 'text.disabled' }}>—</Typography>}</Box>
        ))}
      </Stack>
    </Box>
  );
}

/** The Bet idea screen (copy of BetIdeaScreen's top half) with a parlay card in place of the title. */
export function ParlayIdeaPage({ idea, moment, author, episode, now, closed, children }: { idea: ParlayIdea; moment: Moment; author: Handicapper; episode?: Episode; now: number; closed?: boolean; children: ReactNode }) {
  const isClosed = closed ?? (idea.result !== 'pending' || idea.legs.some((l) => Date.parse(l.game.startsAt) <= now));
  return (
    <Box sx={{ bgcolor: 'background.default', pb: 3 }}>
      <ProfileTopBar subtitle="Bet idea" actions={<HeartButton kind="idea" id={idea.id} label={ideaTitle(idea)} variant="round" />} />
      <Box sx={{ px: 2, pt: 1 }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
          <PersonAvatar person={author} />
          <Box sx={{ minWidth: 0 }}>
            <Byline person={author} now={now} />
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{author.tagline}</Typography>
          </Box>
        </Stack>
        {children}
        <TailFadeVote idea={idea} closed={isClosed} closesLabel={idea.result !== 'pending' ? 'graded' : 'closes at kickoff'} />
        <EngagementBar idea={idea} />
      </Box>
      <SectionLabel>The call</SectionLabel>
      <Box sx={{ mx: 2, p: 1.75, borderRadius: 3, bgcolor: 'background.subtle' }}>
        <Typography variant="body2" sx={{ fontStyle: 'italic', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>“{moment.text}”</Typography>
        <Box sx={{ mt: 1 }}>
          {moment.source.kind === 'youtube' && episode ? <TimestampLink t={moment.source.t} href={`${episode.videoUrl}&t=${moment.source.t}s`} /> : moment.source.kind === 'x' ? <XPostLink url={moment.source.url} /> : null}
        </Box>
      </Box>
      <SectionLabel>The price</SectionLabel>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary', px: 2, pb: 1 }}>
        Each leg at each book (TheRundown); amber is the book’s line where it moved from the call. Multiplying assumes the legs are independent{isSameGame(idea.legs) ? '; same-game legs aren’t, so the book’s SGP price will be lower' : ''}.
      </Typography>
      <PriceTable idea={idea} />
    </Box>
  );
}

/** A plain "show N more" row. */
export function MoreRow({ hidden, idea, now, onClick, children }: { hidden: number; idea: ParlayIdea; now: number; onClick: () => void; children?: ReactNode }) {
  const rest = idea.legs.slice(idea.legs.length - hidden);
  const won = rest.filter((l) => legState(l, now) === 'won').length;
  const lost = rest.filter((l) => legState(l, now) === 'lost').length;
  return (
    <ButtonBase onClick={onClick} sx={{ width: '100%', justifyContent: 'flex-start', gap: 1.25, py: 0.5, borderRadius: 1, color: 'primary.main', fontWeight: 700, fontSize: 13.5, textAlign: 'left' }}>
      {children}
      <span>
        {hidden} more leg{hidden === 1 ? '' : 's'}
        {(won || lost) ? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 600 }}> · {[won && `${won} won`, lost && `${lost} lost`].filter(Boolean).join(', ')}</Box> : null}
      </span>
    </ButtonBase>
  );
}

/** A leg's price at the book the card prices with; the book's line under it when it moved from the stated one. */
export function LegPriceTag({ idea, k, size = 12.5 }: { idea: ParlayIdea; k: number; size?: number }) {
  const p = legPrice(idea, k);
  if (!p) return null;
  return (
    <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
      <Price value={p.price} size={size} color="text.secondary" />
      {p.moved && p.line !== null && (
        <Typography component="div" sx={{ fontSize: 10.5, fontWeight: 700, color: 'pending.main', whiteSpace: 'nowrap' }}>
          now {fmtLine(p.line, lineKind(idea.legs[k]))}
        </Typography>
      )}
    </Box>
  );
}

/**
 * The expanded leg list for the C family: one dot per leg on one unbroken line, no dividers.
 * Dot: open = to come, pulsing = live, ✓ won, ✗ lost, grey = push. The line is tinted green
 * between won legs and red into a lost one; grey otherwise.
 */
export function LegRail({ idea, now, lead, sub }: {
  idea: ParlayIdea;
  now: number;
  /** Drawn before the leg's text (C2's team mark). */
  lead?: (leg: ParlayLeg, state: LegState) => ReactNode;
  /** The caption under the leg. Default: market · game · when. */
  sub?: (leg: ParlayLeg, state: LegState) => ReactNode;
}) {
  const states = idea.legs.map((l) => legState(l, now));
  return (
    <Box sx={{ pt: 0.25 }}>
      {idea.legs.map((l, k) => {
        const s = states[k];
        const last = k === idea.legs.length - 1;
        const nextS = states[k + 1];
        return (
          <Stack key={k} direction="row" spacing={1.25} sx={{ alignItems: 'stretch' }}>
            <Box sx={{ width: 20, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Box sx={{ pt: '1px' }}><RailDot state={s} /></Box>
              {!last && (
                <Box
                  sx={(th) => ({
                    width: 2, flex: 1, minHeight: 10, borderRadius: 1, my: '2px',
                    bgcolor: nextS === 'lost' ? alpha(th.palette.fade.main, 0.45) : s === 'won' && nextS === 'won' ? alpha(th.palette.tail.main, 0.45) : th.palette.divider,
                  })}
                />
              )}
            </Box>
            <Stack direction="row" spacing={1} sx={{ flex: 1, minWidth: 0, pb: last ? 0.5 : 1.5, alignItems: 'flex-start' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'flex-start' }}>
                  {lead && <Box sx={{ pt: '1px' }}>{lead(l, s)}</Box>}
                  <Typography variant="body2" sx={{ flex: 1, minWidth: 0, fontWeight: 700, lineHeight: 1.3, color: s === 'lost' ? 'fade.main' : 'text.primary' }}>{legShort(l)}</Typography>
                </Stack>
                <Typography variant="caption" component="div" sx={{ color: s === 'won' ? 'tail.main' : s === 'lost' ? 'fade.main' : 'text.secondary', fontWeight: s === 'won' || s === 'lost' ? 600 : 400 }}>
                  {sub ? sub(l, s) : `${legMarket(l)} · ${legGame(l)} · ${legWhen(l, now)}`}
                </Typography>
                {l.live && s === 'live' && <LiveHint live={l.live} />}
              </Box>
              <LegPriceTag idea={idea} k={k} />
            </Stack>
          </Stack>
        );
      })}
    </Box>
  );
}

/** A rail node: the leg's state at a glance. */
export function RailDot({ state }: { state: LegState }) {
  const box = { width: 20, height: 20, display: 'grid', placeItems: 'center' } as const;
  if (state === 'won') return <Box sx={box} role="img" aria-label="Won"><CheckCircleRounded sx={{ fontSize: 20, color: 'tail.main', display: 'block' }} /></Box>;
  if (state === 'lost') return <Box sx={box} role="img" aria-label="Lost"><CancelRounded sx={{ fontSize: 20, color: 'fade.main', display: 'block' }} /></Box>;
  if (state === 'push') return <Box sx={box} role="img" aria-label="Push"><Box sx={{ width: 14, height: 14, borderRadius: 7, bgcolor: 'text.disabled' }} /></Box>;
  if (state === 'live') {
    return (
      <Box sx={box} role="img" aria-label="Live">
        <Box sx={{ width: 14, height: 14, borderRadius: 7, bgcolor: 'fade.main', animation: `${railPulse} 1.6s infinite` }} />
      </Box>
    );
  }
  return (
    <Box sx={box} role="img" aria-label={state === 'ruling' ? 'Awaiting a ruling' : 'Not started'}>
      <Box sx={{ width: 14, height: 14, borderRadius: 7, border: 2, borderColor: state === 'ruling' ? 'pending.main' : 'text.disabled', bgcolor: 'background.default' }} />
    </Box>
  );
}

const railPulse = keyframes`0%{box-shadow:0 0 0 0 rgba(224,54,79,.5)}70%{box-shadow:0 0 0 7px rgba(224,54,79,0)}100%{box-shadow:0 0 0 0 rgba(224,54,79,0)}`;
