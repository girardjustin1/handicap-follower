/**
 * A parlay, leg by leg ("Summary + expand", the direction the owner picked): one line says
 * what it is ("3-leg parlay · +19600 Cody's price"), the legs are chips that wrap, and
 * "Show legs" opens the full list — each leg's market, game, status and price. The Feed
 * shows it closed; the Bet idea page opens it. Single bets and teasers don't use it.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes } from '@mui/material/styles';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';
import type { BetIdea, BookId, Game, Moment } from '../domain/types';
import { BOOKS, fmtKickoff, fmtLine, fmtPrice } from '../domain/format';
import { ideaTitle } from '../domain/derive';
import {
  capperLink, combinedPrice, firstKickoff, gameCount, isSameGame, legChip, legGame, legMarket, legPrice, legState, legWhen, lineKind,
  perBook, placeable, pricedLegs, sameLine, tally, tallyText, toDecimal, type LegState, type ScoreOf,
} from '../domain/parlay';
import { MONO } from '../theme/theme';
import { SportTag } from './bet';
import { LiveDot } from './feedItems';
import { useScoreOf } from './legScore';
import { HeartButton } from './save';

const STATE_COLOR: Record<LegState, string> = {
  won: 'tail.main', lost: 'fade.main', push: 'text.secondary', live: 'fade.main', upcoming: 'text.disabled', ruling: 'pending.main',
};
const railPulse = keyframes`0%{box-shadow:0 0 0 0 rgba(224,54,79,.5)}70%{box-shadow:0 0 0 7px rgba(224,54,79,0)}100%{box-shadow:0 0 0 0 rgba(224,54,79,0)}`;
const STATE_LABEL: Record<LegState, string> = { won: 'Won', lost: 'Lost', push: 'Push', live: 'Live', upcoming: 'Not started', ruling: 'Awaiting a ruling' };

/** Mono, as the app shows prices. */
function Price({ value, size = 15, color = 'text.primary' }: { value: number; size?: number; color?: string }) {
  return <Typography component="span" sx={{ fontFamily: MONO, fontVariantNumeric: 'tabular-nums', fontWeight: 700, fontSize: size, color, lineHeight: 1.1, whiteSpace: 'nowrap' }}>{fmtPrice(value)}</Typography>;
}

/** A rail node: open = to come, pulsing = live, ✓ won, ✗ lost, grey = push; amber ring = game over, awaiting a ruling. */
function RailDot({ state }: { state: LegState }) {
  const box = { width: 20, height: 20, display: 'grid', placeItems: 'center', flexShrink: 0 } as const;
  if (state === 'won') return <Box sx={box} role="img" aria-label="Won"><CheckCircleRounded sx={{ fontSize: 20, color: 'tail.main', display: 'block' }} /></Box>;
  if (state === 'lost') return <Box sx={box} role="img" aria-label="Lost"><CancelRounded sx={{ fontSize: 20, color: 'fade.main', display: 'block' }} /></Box>;
  if (state === 'push') return <Box sx={box} role="img" aria-label="Push"><Box sx={{ width: 14, height: 14, borderRadius: 7, bgcolor: 'text.disabled' }} /></Box>;
  if (state === 'live') return <Box sx={box} role="img" aria-label="Live"><Box sx={{ width: 14, height: 14, borderRadius: 7, bgcolor: 'fade.main', animation: `${railPulse} 1.6s infinite` }} /></Box>;
  return (
    <Box sx={box} role="img" aria-label={STATE_LABEL[state]}>
      <Box sx={{ width: 14, height: 14, borderRadius: 7, border: 2, borderColor: state === 'ruling' ? 'pending.main' : 'text.disabled', bgcolor: 'background.default' }} />
    </Box>
  );
}

/**
 * The open leg list: one dot per leg on one unbroken line, no dividers. The line is grey,
 * green between two won legs, and red into a lost one. On the Bet idea page a leg whose
 * game has a page opens it.
 */
function LegRail({ idea, now, scoreOf, onOpenGame, hasGame }: { idea: BetIdea; now: number; scoreOf: ScoreOf; onOpenGame?: (g: Game) => void; hasGame: (g: Game) => boolean }) {
  const states = idea.legs.map((l) => legState(l, now, scoreOf(l.game)));
  return (
    <Box>
      {idea.legs.map((l, k) => {
        const s = states[k];
        const next = states[k + 1];
        const last = k === idea.legs.length - 1;
        const canOpen = !!onOpenGame && hasGame(l.game);
        const body = (
          <Stack direction="row" spacing={1} sx={{ flex: 1, minWidth: 0, pb: last ? 0.5 : 1.5, alignItems: 'flex-start', textAlign: 'left' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere', color: s === 'lost' ? 'fade.main' : 'text.primary' }}>{l.selection}</Typography>
              <Typography variant="caption" component="div" sx={{ color: s === 'won' ? 'tail.main' : s === 'lost' || s === 'live' ? 'fade.main' : 'text.secondary', fontWeight: s === 'upcoming' ? 400 : 600 }}>
                {legMarket(l.selection)} · {legGame(l)} · {legWhen(l, now, scoreOf(l.game))}
              </Typography>
            </Box>
            <LegPriceTag idea={idea} k={k} />
            {canOpen && <ChevronRightRounded sx={{ fontSize: 18, color: 'text.secondary', alignSelf: 'center', ml: -0.5 }} />}
          </Stack>
        );
        return (
          <Stack key={k} direction="row" spacing={1.25} sx={{ alignItems: 'stretch' }}>
            <Box sx={{ width: 20, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Box sx={{ pt: '1px' }}><RailDot state={s} /></Box>
              {!last && (
                <Box sx={(th) => ({
                  width: 2, flex: 1, minHeight: 10, my: '2px', borderRadius: 1,
                  bgcolor: next === 'lost' ? alpha(th.palette.fade.main, 0.45) : s === 'won' && next === 'won' ? alpha(th.palette.tail.main, 0.45) : th.palette.divider,
                })} />
              )}
            </Box>
            {canOpen
              ? <ButtonBase onClick={() => onOpenGame!(l.game)} aria-label={`${l.selection} · open the game`} sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'stretch', borderRadius: 1 }}>{body}</ButtonBase>
              : body}
          </Stack>
        );
      })}
    </Box>
  );
}

function LegChip({ text, state }: { text: string; state: LegState }) {
  return (
    <Box
      component="span"
      sx={(t) => ({
        display: 'inline-flex', alignItems: 'center', gap: 0.5, maxWidth: '100%', minWidth: 0, px: 1, py: 0.375, borderRadius: 99, fontSize: 12.5, fontWeight: 700, border: 1,
        borderColor: state === 'won' ? alpha(t.palette.tail.main, 0.35) : state === 'lost' ? alpha(t.palette.fade.main, 0.35) : state === 'live' ? alpha(t.palette.fade.main, 0.5) : t.palette.divider,
        bgcolor: state === 'won' ? alpha(t.palette.tail.main, 0.1) : state === 'lost' ? alpha(t.palette.fade.main, 0.08) : t.palette.background.default,
        color: state === 'won' ? 'tail.main' : state === 'lost' ? 'fade.main' : 'text.primary',
      })}
    >
      {state === 'won' && <CheckCircleRounded sx={{ fontSize: 14 }} />}
      {state === 'lost' && <CancelRounded sx={{ fontSize: 14 }} />}
      {state === 'live' && <Box component="span" sx={{ display: 'flex', transform: 'scale(0.75)' }}><LiveDot /></Box>}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: state === 'lost' ? 'line-through' : 'none' }}>{text}</Box>
    </Box>
  );
}

/** One segment per leg, coloured by where it stands. */
function LegProgress({ idea, now, scoreOf }: { idea: BetIdea; now: number; scoreOf: ScoreOf }) {
  return (
    <Stack direction="row" spacing={0.375} sx={{ flex: 1, minWidth: 0 }} aria-hidden>
      {idea.legs.map((l, k) => {
        const s = legState(l, now, scoreOf(l.game));
        return <Box key={k} sx={{ flex: 1, height: 5, borderRadius: 5, bgcolor: s === 'upcoming' ? 'divider' : STATE_COLOR[s], opacity: s === 'live' ? 0.6 : 1 }} />;
      })}
    </Stack>
  );
}

/** A leg's price at the book the card prices with; that book's line under it when it moved from the call. */
function LegPriceTag({ idea, k }: { idea: BetIdea; k: number }) {
  const p = legPrice(idea, k);
  if (!p) return null;
  return (
    <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
      <Price value={p.price} size={12.5} color="text.secondary" />
      <Typography component="div" sx={{ fontSize: 10.5, fontWeight: 700, color: p.moved ? 'pending.main' : 'text.disabled', whiteSpace: 'nowrap' }}>
        {BOOKS[p.book].short}{p.moved && p.line !== null ? ` · now ${fmtLine(p.line, lineKind(idea.legs[k]))}` : ''}
      </Typography>
    </Box>
  );
}

/** The big number and its label: the price the capper stated, else the legs multiplied. */
function headline(idea: BetIdea, capper?: string): { price: number; label: string } | null {
  if (idea.statedPrice !== null) return { price: idea.statedPrice, label: capper ? `${capper}’s price` : 'stated price' };
  const c = combinedPrice(idea);
  return c ? { price: c.price, label: `legs × at ${BOOKS[c.book].short}` } : null;
}

/** The second price line, always labelled: the legs multiplied at one book (and the same-game caveat), or why not. */
function priceNote(idea: BetIdea): string {
  const c = combinedPrice(idea);
  const n = pricedLegs(idea);
  const yet = idea.result === 'pending' ? ' yet' : '';
  if (!c) return n ? `${n} of ${idea.legs.length} legs priced · no combined price${yet}` : `No book prices for these legs${yet}`;
  const lead = idea.statedPrice === null ? `Each leg’s ${BOOKS[c.book].name} price multiplied, not a book’s parlay price` : `${fmtPrice(c.price)} at ${BOOKS[c.book].short} with the legs multiplied`;
  return `${lead}${c.linesDiffer ? ' (today’s lines)' : ''}${isSameGame(idea.legs) ? ' · same game: the book’s SGP price will differ' : ''}`;
}

/** The capper's own bet link ("Tail on FanDuel"), before kickoff. We don't promise what it loads. */
function CapperLinkButton({ idea, moment, capper, now, scoreOf }: { idea: BetIdea; moment?: Moment; capper?: string; now: number; scoreOf: ScoreOf }) {
  const link = capperLink(moment);
  if (!link || !placeable(idea, now, scoreOf)) return null;
  const b = link.book ? BOOKS[link.book] : null;
  return (
    <Box sx={{ mt: 1.25 }}>
      <Button
        fullWidth
        variant={b ? 'contained' : 'outlined'}
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        endIcon={<OpenInNewRounded sx={{ fontSize: '16px !important' }} />}
        sx={b ? { bgcolor: b.color, color: '#fff', '&:hover': { bgcolor: b.color, filter: 'brightness(0.94)' } } : undefined}
      >
        {b ? `Tail on ${b.name}` : `Open ${capper ? `${capper}’s` : 'the'} bet link`}
      </Button>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary', textAlign: 'center', mt: 0.5 }}>
        The link {capper ?? 'the capper'} posted with this bet
      </Typography>
    </Box>
  );
}

export function ParlayCard({ idea, now, variant, saveable = true, capper, moment, onOpen, onOpenGame, hasGame = () => false }: {
  idea: BetIdea;
  /** Its own ♡ in the feed. Inside a post the post's footer heart saves it instead. */
  saveable?: boolean;
  now: number;
  /** feed: inside a post, closed; page: the Bet idea screen, open. */
  variant: 'feed' | 'page';
  /** Who made it, for "Cody's price". */
  capper?: string;
  /** The post it came from, for the capper's own bet link. */
  moment?: Moment;
  onOpen?: () => void;
  onOpenGame?: (g: Game) => void;
  hasGame?: (g: Game) => boolean;
}) {
  const scoreOf = useScoreOf();
  const [open, setOpen] = useState(variant === 'page');
  const head = headline(idea, capper);
  const t = tally(idea, now, scoreOf);
  const next = firstKickoff(idea.legs, now);
  const sgp = isSameGame(idea.legs);
  const isLean = idea.attribution === 'lean';
  const chips = variant === 'feed' && idea.legs.length > 6 ? idea.legs.slice(0, 5) : idea.legs;
  const status = t.overall !== 'pending' || t.won || t.live || t.lost ? tallyText(idea, now, scoreOf) : `${sgp ? 'One game' : `${gameCount(idea.legs)} games`}${next ? ` · ${fmtKickoff(next)}` : ''}`;

  return (
    <Box
      data-idea={idea.id}
      sx={(th) => ({
        mt: variant === 'feed' ? 1.25 : 1.5, borderRadius: 3, border: 1, overflow: 'hidden', position: 'relative',
        borderColor: isLean ? 'divider' : alpha(th.palette.primary.main, 0.25),
        bgcolor: isLean ? 'transparent' : alpha(th.palette.primary.main, 0.035),
        borderStyle: isLean ? 'dashed' : 'solid',
      })}
    >
      <ButtonBase onClick={onOpen} disabled={!onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, pt: 1.5 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, pr: variant === 'feed' && saveable ? 3.5 : 0 }}>
          <SportTag sport={idea.legs[0].game.sport} label={sgp ? 'Same-game parlay' : 'Parlay'} />
          {variant === 'feed' && (
            <Typography variant="caption" noWrap sx={{ fontWeight: 700, color: isLean ? 'text.secondary' : idea.attribution === 'guest' ? 'secondary.main' : 'primary.main' }}>
              {isLean ? 'LEAN' : idea.attribution === 'guest' ? `GUEST · ${idea.guestName?.toUpperCase()}` : 'BET IDEA'}
            </Typography>
          )}
        </Stack>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', mt: 0.5, flexWrap: 'wrap' }}>
          <Typography variant={variant === 'page' ? 'h6' : 'subtitle1'} component="h3" sx={{ lineHeight: 1.25 }}>{idea.legs.length}-leg {sgp ? 'SGP' : 'parlay'}</Typography>
          {head && (
            <>
              <Typography variant="subtitle1" component="span" sx={{ color: 'text.disabled' }}>·</Typography>
              <Price value={head.price} size={variant === 'page' ? 19 : 17} color="primary.main" />
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{head.label}</Typography>
            </>
          )}
        </Stack>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
          <Typography variant="caption" sx={{ color: t.overall === 'lost' ? 'fade.main' : t.overall === 'won' ? 'tail.main' : 'text.secondary', fontWeight: t.overall === 'pending' ? 400 : 700 }}>{status}</Typography>
        </Stack>
        {!open && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.25 }}>
            {chips.map((l, k) => <LegChip key={k} text={legChip(l.selection)} state={legState(l, now, scoreOf(l.game))} />)}
            {chips.length < idea.legs.length && (
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', px: 1, py: 0.375, borderRadius: 99, fontSize: 12.5, fontWeight: 700, color: 'text.secondary', bgcolor: 'background.subtle' }}>
                +{idea.legs.length - chips.length}
              </Box>
            )}
          </Box>
        )}
      </ButtonBase>

      <Collapse in={open} unmountOnExit>
        <Box sx={{ mx: 1.5, mt: 1.5 }}>
          <LegRail idea={idea} now={now} scoreOf={scoreOf} onOpenGame={variant === 'page' ? onOpenGame : undefined} hasGame={hasGame} />
        </Box>
      </Collapse>

      <Box sx={{ px: 1.5, pt: 1.25, pb: 1.5 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <LegProgress idea={idea} now={now} scoreOf={scoreOf} />
          <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ flexShrink: 0, gap: 0.25, color: 'primary.main', fontWeight: 700, fontSize: 13, borderRadius: 1, pl: 0.5 }}>
            {open ? 'Hide legs' : 'Show legs'}
            <KeyboardArrowDownRounded sx={{ fontSize: 18, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
          </ButtonBase>
        </Stack>
        {open && <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.75 }}>{priceNote(idea)}</Typography>}
        <CapperLinkButton idea={idea} moment={moment} capper={capper} now={now} scoreOf={scoreOf} />
      </Box>
      {variant === 'feed' && saveable && <HeartButton kind="idea" id={idea.id} label={ideaTitle(idea)} sx={{ position: 'absolute', top: 4, right: 4 }} />}
    </Box>
  );
}

const TABLE_BOOKS: BookId[] = ['draftkings', 'fanduel', 'betmgm', 'caesars'];

/** Each leg's price at each book, and the legs multiplied per book (the best in green). Amber: the book's line moved from the call. */
export function ParlayPriceTable({ idea }: { idea: BetIdea }) {
  const cell = { width: 50, flexShrink: 0, textAlign: 'right' as const };
  const totals = perBook(idea, TABLE_BOOKS);
  const best = totals.reduce<number | null>((m, p) => (p !== null && (m === null || toDecimal(p) > toDecimal(m)) ? p : m), null);
  const dash = <Typography variant="caption" sx={{ color: 'text.disabled' }}>—</Typography>;
  return (
    <Box sx={{ mx: 2, borderRadius: 3, border: 1, borderColor: 'divider', overflow: 'hidden' }}>
      <Stack direction="row" sx={{ px: 1.5, py: 1, bgcolor: 'background.subtle', alignItems: 'center' }}>
        <Typography variant="caption" sx={{ flex: 1, minWidth: 0, fontWeight: 700, color: 'text.secondary' }}>Leg</Typography>
        {TABLE_BOOKS.map((b) => <Typography key={b} variant="caption" sx={{ ...cell, fontWeight: 800, color: 'text.secondary' }}>{BOOKS[b].short}</Typography>)}
      </Stack>
      {idea.legs.map((l, k) => (
        <Stack key={k} direction="row" sx={{ px: 1.5, py: 0.9, borderTop: 1, borderColor: 'divider', alignItems: 'center' }}>
          <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0, fontWeight: 600, pr: 0.5 }}>{legChip(l.selection)}</Typography>
          {TABLE_BOOKS.map((b) => {
            const line = idea.legLines?.[k]?.find((x) => x.book === b);
            const moved = !!line && !sameLine(l, line.line);
            return (
              <Box key={b} sx={cell}>
                {line ? <Price value={line.price} size={12} color="text.secondary" /> : dash}
                {moved && line.line !== null && <Typography component="div" sx={{ fontSize: 10, fontWeight: 700, color: 'pending.main' }}>{fmtLine(line.line, lineKind(l))}</Typography>}
              </Box>
            );
          })}
        </Stack>
      ))}
      <Stack direction="row" sx={{ px: 1.5, py: 1, borderTop: 1, borderColor: 'divider', alignItems: 'center', bgcolor: 'background.subtle' }}>
        <Typography variant="caption" sx={{ flex: 1, minWidth: 0, fontWeight: 800 }}>Multiplied</Typography>
        {totals.map((p, i) => <Box key={TABLE_BOOKS[i]} sx={cell}>{p !== null ? <Price value={p} size={12} color={p === best ? 'tail.main' : 'text.primary'} /> : dash}</Box>)}
      </Stack>
    </Box>
  );
}
