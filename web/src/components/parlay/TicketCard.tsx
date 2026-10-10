/**
 * EXPLORATION A · "Ticket" — closest to a sportsbook SGP card. A header with the leg
 * count and the price, a perforation, then a vertical rail: one node per leg on a
 * connecting line, a bold short line, the market in small caps, the game. A big CTA.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { fmtKickoff } from '../../domain/format';
import { SportTag, ResultBadge } from '../bet';
import { firstKickoff, gameCount, isSameGame, legGame, legMarket, legShort, legState, tally, tallyText } from './model';
import { LegDot, LiveHint, MoreRow, LegPriceTag, ParlayCta, Price, type CardProps, CardHeart } from './shared';
import { COLLAPSE_OVER, FEED_LEGS, cardSx, headline, legWhen, priceNote } from './labels';

function Perforation() {
  return (
    <Box
      aria-hidden
      sx={(t) => {
        const notch = { content: '""', position: 'absolute', top: -7, width: 13, height: 13, borderRadius: 7, bgcolor: 'background.default', border: 1, borderColor: alpha(t.palette.primary.main, 0.25) };
        return { position: 'relative', mx: 1.5, my: 1.25, borderTop: '1.5px dashed', borderColor: 'divider', '&::before': { ...notch, left: -20 }, '&::after': { ...notch, right: -20 } };
      }}
    />
  );
}

export function TicketCard({ idea, now, variant, capper, onOpen, onCta }: CardProps) {
  const [open, setOpen] = useState(false);
  const collapse = variant === 'feed' && !open && idea.legs.length > COLLAPSE_OVER;
  const legs = collapse ? idea.legs.slice(0, FEED_LEGS) : idea.legs;
  const hidden = idea.legs.length - legs.length;
  const head = headline(idea, capper);
  const t = tally(idea, now);
  const next = firstKickoff(idea.legs, now);
  const sgp = isSameGame(idea.legs);
  const status = t.overall !== 'pending' || t.won || t.live ? tallyText(idea, now) : `${sgp ? '1 game' : `${gameCount(idea.legs)} games`}${next ? ` · ${fmtKickoff(next)}` : ''}`;

  return (
    <Box data-idea={idea.id} sx={cardSx}>
      <ButtonBase onClick={onOpen} disabled={!onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, pt: 1.5 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', pr: variant === 'feed' ? 3.5 : 0 }}>
          <SportTag sport={idea.legs[0].game.sport} label={sgp ? 'Same-game parlay' : 'Parlay'} />
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.main' }}>BET IDEA</Typography>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-end', justifyContent: 'space-between', mt: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 800, fontSize: 13, letterSpacing: '0.08em' }}>{idea.legs.length} SELECTIONS</Typography>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
              {t.overall !== 'pending' && <ResultBadge result={t.overall} size="sm" />}
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>{status}</Typography>
            </Stack>
          </Box>
          {head && (
            <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
              <Price value={head.price} size={24} />
              <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 600 }}>{head.label}</Typography>
            </Box>
          )}
        </Stack>
      </ButtonBase>

      <Perforation />

      <Box sx={{ px: 1.5 }}>
        {legs.map((l, k) => {
          const s = legState(l, now);
          const last = k === legs.length - 1 && !hidden;
          return (
            <Stack key={k} direction="row" spacing={1.25} sx={{ alignItems: 'stretch' }}>
              <Box sx={{ width: 20, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <LegDot state={s} />
                {!last && <Box sx={(th) => ({ width: 2, flex: 1, my: '3px', borderRadius: 1, bgcolor: s === 'won' ? alpha(th.palette.tail.main, 0.45) : th.palette.divider })} />}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0, pb: last ? 0.5 : 1.5 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.3, color: s === 'lost' ? 'text.secondary' : 'text.primary' }}>{legShort(l)}</Typography>
                    <Typography noWrap sx={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'text.secondary', mt: 0.25 }}>{legMarket(l)}</Typography>
                    <Typography variant="caption" component="div" sx={{ color: s === 'won' ? 'tail.main' : s === 'lost' ? 'fade.main' : 'text.secondary', fontWeight: s === 'won' || s === 'lost' ? 700 : 400 }}>
                      {legGame(l)} · {legWhen(l, now)}
                    </Typography>
                  </Box>
                  <LegPriceTag idea={idea} k={k} />
                </Stack>
                {l.live && s === 'live' && <LiveHint live={l.live} />}
              </Box>
            </Stack>
          );
        })}
        {hidden > 0 && (
          <MoreRow hidden={hidden} idea={idea} now={now} onClick={() => setOpen(true)}>
            <Box sx={{ width: 20, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <Box sx={{ width: 15, height: 15, borderRadius: 8, border: '2px dashed', borderColor: 'text.disabled' }} />
            </Box>
          </MoreRow>
        )}
      </Box>

      <Perforation />

      <Box sx={{ px: 1.5, pb: 1.5 }}>
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mb: 1 }}>{priceNote(idea)}</Typography>
        <ParlayCta idea={idea} capper={capper} now={now} onClick={onCta} size={variant === 'feed' ? 'medium' : 'large'} />
      </Box>
      {variant === 'feed' && <CardHeart idea={idea} />}
    </Box>
  );
}
