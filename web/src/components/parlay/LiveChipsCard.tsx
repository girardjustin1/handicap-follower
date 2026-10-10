/**
 * EXPLORATION C2 · "Live chips" — C's idea (one summary line, leg chips, tap to expand), but
 * the chips do the work: each carries its team mark, and while a game is on the chip turns
 * into that leg's live state ("NO 17–14 · Q3", "Gibbs 12/30 rush · 2H"), green when it's on
 * course and amber when it isn't. The summary line counts it: "2 of 6 hit · 4 live".
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, type Theme } from '@mui/material/styles';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import { fmtKickoff } from '../../domain/format';
import { LiveDot } from '../feedItems';
import { ResultBadge, SportTag } from '../bet';
import { firstKickoff, isSameGame, legChip, legMarket, legState, pickedSide, tally, tallyText, type LegState, type ParlayLeg } from './model';
import { CardHeart, ParlayCta, Price, type CardProps, LegRail } from './shared';
import { cardSx, headline, legWhen, priceNote } from './labels';

/** The leg's team (solid), or the matchup in small type for totals and props. */
function Mark({ leg, state }: { leg: ParlayLeg; state: LegState }) {
  const side = pickedSide(leg);
  const text = side ? (side === 'away' ? leg.game.awayAbbr : leg.game.homeAbbr) : `${leg.game.awayAbbr}·${leg.game.homeAbbr}`;
  return (
    <Box
      component="span"
      sx={(t) => ({
        flexShrink: 0, height: 18, minWidth: 18, px: side ? 0.5 : 0.4, borderRadius: '5px', display: 'inline-grid', placeItems: 'center',
        fontSize: side ? 9 : 8, fontWeight: 800, letterSpacing: '-0.02em',
        bgcolor: state === 'won' ? t.palette.tail.main : state === 'lost' ? t.palette.fade.main : side ? t.palette.text.primary : t.palette.background.subtle,
        color: state === 'won' || state === 'lost' || side ? t.palette.background.default : t.palette.text.secondary,
      })}
    >
      {text}
    </Box>
  );
}

const trendColor = (t: Theme, leg: ParlayLeg) => (leg.liveTrend === 'ahead' ? t.palette.tail.main : leg.liveTrend === 'behind' ? t.palette.pending.main : t.palette.fade.main);

function Chip({ leg, state }: { leg: ParlayLeg; state: LegState }) {
  const live = state === 'live';
  return (
    <Box
      component="span"
      sx={(t) => {
        const c = live ? trendColor(t, leg) : state === 'won' ? t.palette.tail.main : state === 'lost' ? t.palette.fade.main : null;
        return {
          display: 'inline-flex', alignItems: 'center', gap: 0.625, maxWidth: '100%', minWidth: 0, pl: 0.375, pr: 1, py: 0.375, borderRadius: 99,
          fontSize: 12.5, fontWeight: 700, border: 1,
          borderColor: c ? alpha(c, live ? 0.6 : 0.35) : t.palette.divider,
          bgcolor: c ? alpha(c, live ? 0.12 : 0.1) : t.palette.background.default,
          color: live ? 'text.primary' : state === 'won' ? 'tail.main' : state === 'lost' ? 'fade.main' : 'text.primary',
        };
      }}
    >
      <Mark leg={leg} state={state} />
      {live && <Box component="span" sx={{ display: 'flex', transform: 'scale(0.7)', mx: -0.25 }}><LiveDot /></Box>}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: state === 'lost' ? 'line-through' : 'none' }}>
        {live && leg.liveChip ? leg.liveChip : legChip(leg)}
      </Box>
      {state === 'won' && <CheckCircleRounded sx={{ fontSize: 14, ml: -0.25 }} />}
      {state === 'lost' && <CancelRounded sx={{ fontSize: 14, ml: -0.25 }} />}
    </Box>
  );
}

/** "2 of 6 hit · 4 live", with the counts in their colours; "Starts Sun 1:00 PM" before any leg is on. */
function Count({ won, lost, live, total, next }: { won: number; lost: number; live: number; total: number; next: string | null }) {
  if (!won && !lost && !live) return <Typography variant="caption" sx={{ color: 'text.secondary' }}>{next ? `Starts ${fmtKickoff(next)}` : `${total} legs`}</Typography>;
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      <Box component="b" sx={{ color: 'tail.main' }}>{won} of {total} hit</Box>
      {live > 0 && <> · <Box component="b" sx={{ color: 'fade.main' }}>{live} live</Box></>}
      {lost > 0 && <> · <Box component="b" sx={{ color: 'fade.main' }}>{lost} lost</Box></>}
    </Typography>
  );
}

export function LiveChipsCard({ idea, now, variant, capper, onOpen, onCta }: CardProps) {
  const [open, setOpen] = useState(variant === 'page');
  const head = headline(idea, capper);
  const t = tally(idea, now);
  const sgp = isSameGame(idea.legs);

  return (
    <Box data-idea={idea.id} sx={cardSx}>
      <ButtonBase onClick={onOpen} disabled={!onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, pt: 1.5 }}>
        <Box sx={{ pr: variant === 'feed' ? 3.5 : 0 }}>
          <SportTag sport={idea.legs[0].game.sport} label={sgp ? 'Same-game parlay' : 'Parlay'} />
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ lineHeight: 1.25 }}>{idea.legs.length}-leg {sgp ? 'SGP' : 'parlay'}</Typography>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              {t.overall !== 'pending' && <ResultBadge result={t.overall} size="sm" />}
              {t.overall !== 'pending' ? <Typography variant="caption" sx={{ fontWeight: 700, color: t.overall === 'lost' ? 'fade.main' : t.overall === 'won' ? 'tail.main' : 'text.secondary' }}>{tallyText(idea, now)}</Typography> : <Count won={t.won} lost={t.lost} live={t.live} total={idea.legs.length} next={firstKickoff(idea.legs, now)} />}
            </Stack>
          </Box>
          {head && (
            <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
              <Price value={head.price} size={18} color="primary.main" />
              <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 600, lineHeight: 1.2 }}>{head.label}</Typography>
            </Box>
          )}
        </Stack>
        {!open && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.25 }}>
            {idea.legs.map((l, k) => <Chip key={k} leg={l} state={legState(l, now)} />)}
          </Box>
        )}
      </ButtonBase>

      <Collapse in={open} unmountOnExit>
        <Box sx={{ mx: 1.5, mt: 1.5 }}>
          <LegRail idea={idea} now={now} lead={(l, s) => <Mark leg={l} state={s} />} sub={(l, s) => (s === 'live' && l.liveChip ? `${legMarket(l)} · ${l.liveChip}` : `${legMarket(l)} · ${legWhen(l, now)}`)} />
        </Box>
      </Collapse>

      <Box sx={{ px: 1.5, pt: 1, pb: 1.5 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', minWidth: 0 }}>{open ? priceNote(idea) : ''}</Typography>
          <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ flexShrink: 0, gap: 0.25, color: 'primary.main', fontWeight: 700, fontSize: 13, borderRadius: 1 }}>
            {open ? 'Hide legs' : 'Show legs'}
            <KeyboardArrowDownRounded sx={{ fontSize: 18, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
          </ButtonBase>
        </Stack>
        {open && <Box sx={{ mt: 1.25 }}><ParlayCta idea={idea} capper={capper} now={now} onClick={onCta} size={variant === 'feed' ? 'medium' : 'large'} /></Box>}
      </Box>
      {variant === 'feed' && <CardHeart idea={idea} />}
    </Box>
  );
}
