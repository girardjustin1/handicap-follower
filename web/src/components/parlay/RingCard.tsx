/**
 * EXPLORATION C3 · "Progress ring" — C's idea, led by a ring: one arc per leg, coloured by
 * how it went (green won, red lost, pulsing red live, grey to come), with the count inside.
 * The summary and price sit beside it; the chips sit under; tap to expand.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes, useTheme } from '@mui/material/styles';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import { fmtKickoff } from '../../domain/format';
import { ResultBadge, SportTag } from '../bet';
import { firstKickoff, gameCount, isSameGame, legChip, legState, tally, tallyText, type LegState, type ParlayIdea } from './model';
import { CardHeart, ParlayCta, Price, type CardProps, LegRail } from './shared';
import { cardSx, headline, priceNote } from './labels';

const breathe = keyframes`0%,100%{opacity:1}50%{opacity:.35}`;

/** One arc per leg, 6° apart, starting at 12 o'clock. The middle: legs hit of the total once any is graded, else the count. */
function Ring({ idea, now, size = 64 }: { idea: ParlayIdea; now: number; size?: number }) {
  const th = useTheme();
  const n = idea.legs.length;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = size / 2;
  const gap = n > 1 ? 7 : 0;
  const color = (s: LegState) => ({ won: th.palette.tail.main, lost: th.palette.fade.main, push: th.palette.text.secondary, live: th.palette.fade.main, ruling: th.palette.pending.main, upcoming: th.palette.divider })[s];
  const arc = (k: number) => {
    const a0 = (k * 360) / n + gap / 2 - 90;
    const a1 = ((k + 1) * 360) / n - gap / 2 - 90;
    const p = (a: number) => [c + r * Math.cos((a * Math.PI) / 180), c + r * Math.sin((a * Math.PI) / 180)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const t = tally(idea, now);
  const graded = t.won + t.lost + t.push > 0;
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }} role="img" aria-label={`${n} legs · ${tallyText(idea, now) || 'none started'}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        {idea.legs.map((l, k) => {
          const s = legState(l, now);
          return (
            <Box key={k} component="path" d={arc(k)} fill="none" stroke={color(s)} strokeWidth={stroke} strokeLinecap="round"
              sx={s === 'live' ? { animation: `${breathe} 1.6s ease-in-out infinite` } : undefined} />
          );
        })}
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: graded ? 15 : 19, lineHeight: 1, letterSpacing: '-0.02em', color: t.overall === 'lost' ? 'fade.main' : t.overall === 'won' ? 'tail.main' : 'text.primary' }}>
            {graded ? `${t.won}/${n}` : n}
          </Typography>
          <Typography sx={{ fontSize: 8.5, fontWeight: 800, letterSpacing: '0.08em', color: 'text.secondary', mt: 0.25 }}>{graded ? 'HIT' : 'LEGS'}</Typography>
        </Box>
      </Box>
    </Box>
  );
}

function Chip({ text, state }: { text: string; state: LegState }) {
  const dot = { won: 'tail.main', lost: 'fade.main', push: 'text.secondary', live: 'fade.main', ruling: 'pending.main', upcoming: 'text.disabled' }[state];
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.625, maxWidth: '100%', minWidth: 0, px: 1, py: 0.375, borderRadius: 1.5, fontSize: 12.5, fontWeight: 600, bgcolor: 'background.default', border: 1, borderColor: 'divider' }}>
      <Box component="span" sx={{ width: 7, height: 7, borderRadius: 4, bgcolor: dot, flexShrink: 0, ...(state === 'live' ? { animation: `${breathe} 1.6s ease-in-out infinite` } : {}) }} />
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: state === 'lost' ? 'fade.main' : 'text.primary', textDecoration: state === 'lost' ? 'line-through' : 'none' }}>{text}</Box>
    </Box>
  );
}

export function RingCard({ idea, now, variant, capper, onOpen, onCta }: CardProps) {
  const [open, setOpen] = useState(variant === 'page');
  const head = headline(idea, capper);
  const t = tally(idea, now);
  const sgp = isSameGame(idea.legs);
  const next = firstKickoff(idea.legs, now);
  const status = t.overall !== 'pending' || t.won || t.live ? tallyText(idea, now) : `${sgp ? 'One game' : `${gameCount(idea.legs)} games`}${next ? ` · ${fmtKickoff(next)}` : ''}`;

  return (
    <Box data-idea={idea.id} sx={cardSx}>
      <ButtonBase onClick={onOpen} disabled={!onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, pt: 1.5 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', pr: variant === 'feed' ? 3 : 0 }}>
          <Ring idea={idea} now={now} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <SportTag sport={idea.legs[0].game.sport} label={sgp ? 'Same-game parlay' : 'Parlay'} />
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'baseline', flexWrap: 'wrap', mt: 0.25 }}>
              {head ? <Price value={head.price} size={20} color="primary.main" /> : <Typography variant="subtitle1">No price</Typography>}
              {head && <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{head.label}</Typography>}
            </Stack>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              {t.overall !== 'pending' && <ResultBadge result={t.overall} size="sm" />}
              <Typography variant="caption" sx={{ color: t.overall === 'lost' ? 'fade.main' : t.overall === 'won' ? 'tail.main' : 'text.secondary', fontWeight: t.overall === 'pending' ? 400 : 700 }}>{status}</Typography>
            </Stack>
          </Box>
        </Stack>
        {!open && (
          <Box sx={(th) => ({ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.25, p: 1, borderRadius: 2, bgcolor: alpha(th.palette.primary.main, 0.04) })}>
            {idea.legs.map((l, k) => <Chip key={k} text={legChip(l)} state={legState(l, now)} />)}
          </Box>
        )}
      </ButtonBase>

      <Collapse in={open} unmountOnExit>
        <Box sx={{ mx: 1.5, mt: 1.5 }}><LegRail idea={idea} now={now} /></Box>
      </Collapse>

      <Box sx={{ px: 1.5, pt: 1, pb: 1.5 }}>
        {open && <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mb: 0.75 }}>{priceNote(idea)}</Typography>}
        <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ width: '100%', justifyContent: 'center', gap: 0.25, py: 0.5, color: 'primary.main', fontWeight: 700, fontSize: 13, borderRadius: 99, border: 1, borderColor: 'divider' }}>
          {open ? 'Hide legs' : `Show all ${idea.legs.length} legs`}
          <KeyboardArrowDownRounded sx={{ fontSize: 18, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
        </ButtonBase>
        {open && <Box sx={{ mt: 1.25 }}><ParlayCta idea={idea} capper={capper} now={now} onClick={onCta} size={variant === 'feed' ? 'medium' : 'large'} /></Box>}
      </Box>
      {variant === 'feed' && <CardHeart idea={idea} />}
    </Box>
  );
}
