/**
 * EXPLORATION C · "Summary + expand" — one line says what it is ("3-leg parlay · +19600"),
 * the legs are chips that wrap, and a tap opens the full list. Smallest in the feed;
 * the Bet idea page opens it.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import { fmtKickoff } from '../../domain/format';
import { LiveDot } from '../feedItems';
import { ResultBadge, SportTag } from '../bet';
import { firstKickoff, gameCount, isSameGame, legChip, legGame, legMarket, legShort, legState, tally, tallyText, type LegState, type ParlayLeg } from './model';
import { LegProgress, LiveHint, LegPriceTag, ParlayCta, Price, StatusIcon, type CardProps, CardHeart } from './shared';
import { cardSx, headline, legWhen, priceNote } from './labels';

/** Chips shown before "+N" in the feed. */
const FEED_CHIPS = 6;

function LegChip({ leg, state }: { leg: ParlayLeg; state: LegState }) {
  const graded = state === 'won' || state === 'lost';
  return (
    <Box
      component="span"
      sx={(t) => ({
        display: 'inline-flex', alignItems: 'center', gap: 0.5, maxWidth: '100%', minWidth: 0, px: 1, py: 0.375, borderRadius: 99,
        fontSize: 12.5, fontWeight: 700, border: 1,
        borderColor: state === 'won' ? alpha(t.palette.tail.main, 0.35) : state === 'lost' ? alpha(t.palette.fade.main, 0.35) : state === 'live' ? alpha(t.palette.fade.main, 0.5) : t.palette.divider,
        bgcolor: state === 'won' ? alpha(t.palette.tail.main, 0.1) : state === 'lost' ? alpha(t.palette.fade.main, 0.08) : t.palette.background.default,
        color: state === 'won' ? 'tail.main' : state === 'lost' ? 'fade.main' : 'text.primary',
      })}
    >
      {state === 'won' && <CheckCircleRounded sx={{ fontSize: 14 }} />}
      {state === 'lost' && <CancelRounded sx={{ fontSize: 14 }} />}
      {state === 'live' && <Box component="span" sx={{ display: 'flex', transform: 'scale(0.75)' }}><LiveDot /></Box>}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: graded && state === 'lost' ? 'line-through' : 'none' }}>{legChip(leg)}</Box>
    </Box>
  );
}

export function SummaryCard({ idea, now, variant, capper, onOpen, onCta }: CardProps) {
  const [open, setOpen] = useState(variant === 'page');
  const head = headline(idea, capper);
  const t = tally(idea, now);
  const next = firstKickoff(idea.legs, now);
  const sgp = isSameGame(idea.legs);
  const chips = variant === 'feed' && idea.legs.length > FEED_CHIPS ? idea.legs.slice(0, FEED_CHIPS - 1) : idea.legs;
  const status = t.overall !== 'pending' || t.won || t.live ? tallyText(idea, now) : `${sgp ? 'One game' : `${gameCount(idea.legs)} games`}${next ? ` · ${fmtKickoff(next)}` : ''}`;

  return (
    <Box data-idea={idea.id} sx={cardSx}>
      <ButtonBase onClick={onOpen} disabled={!onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, pt: 1.5 }}>
        <Box sx={{ pr: variant === 'feed' ? 3.5 : 0 }}>
          <SportTag sport={idea.legs[0].game.sport} label={sgp ? 'Same-game parlay' : 'Parlay'} />
        </Box>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', mt: 0.5, flexWrap: 'wrap' }}>
          <Typography variant="subtitle1" sx={{ lineHeight: 1.25 }}>{idea.legs.length}-leg {sgp ? 'SGP' : 'parlay'}</Typography>
          {head && (
            <>
              <Typography variant="subtitle1" sx={{ color: 'text.disabled' }}>·</Typography>
              <Price value={head.price} size={17} color="primary.main" />
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{head.label}</Typography>
            </>
          )}
        </Stack>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
          {t.overall !== 'pending' && <ResultBadge result={t.overall} size="sm" />}
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>{status}</Typography>
        </Stack>
        {!open && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.25 }}>
            {chips.map((l, k) => <LegChip key={k} leg={l} state={legState(l, now)} />)}
            {chips.length < idea.legs.length && (
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', px: 1, py: 0.375, borderRadius: 99, fontSize: 12.5, fontWeight: 700, color: 'text.secondary', bgcolor: 'background.subtle' }}>
                +{idea.legs.length - chips.length}
              </Box>
            )}
          </Box>
        )}
      </ButtonBase>

      <Collapse in={open} unmountOnExit>
        <Box sx={{ mx: 1.5, mt: 1.25, borderTop: 1, borderColor: 'divider' }}>
          {idea.legs.map((l, k) => {
            const s = legState(l, now);
            return (
              <Stack key={k} direction="row" spacing={1.25} sx={{ alignItems: 'flex-start', py: 1, borderBottom: 1, borderColor: 'divider' }}>
                <Box sx={{ pt: '1px' }}><StatusIcon state={s} /></Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{legShort(l)}</Typography>
                  <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>{legMarket(l)} · {legGame(l)} · {legWhen(l, now)}</Typography>
                  {l.live && s === 'live' && <LiveHint live={l.live} />}
                </Box>
                <LegPriceTag idea={idea} k={k} />
              </Stack>
            );
          })}
        </Box>
      </Collapse>

      <Box sx={{ px: 1.5, pt: 1.25, pb: 1.5 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <LegProgress idea={idea} now={now} height={5} />
          <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ flexShrink: 0, gap: 0.25, color: 'primary.main', fontWeight: 700, fontSize: 13, borderRadius: 1, pl: 0.5 }}>
            {open ? 'Hide legs' : 'Show legs'}
            <KeyboardArrowDownRounded sx={{ fontSize: 18, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
          </ButtonBase>
        </Stack>
        {open && <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.75 }}>{priceNote(idea)}</Typography>}
        {open && <Box sx={{ mt: 1.25 }}><ParlayCta idea={idea} capper={capper} now={now} onClick={onCta} size={variant === 'feed' ? 'medium' : 'large'} /></Box>}
      </Box>
      {variant === 'feed' && <CardHeart idea={idea} />}
    </Box>
  );
}
