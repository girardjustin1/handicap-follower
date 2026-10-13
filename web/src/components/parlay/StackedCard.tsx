/**
 * EXPLORATION B · "Stacked legs" — compact. The legs are rows stacked in one joined
 * block (one bet, not six), each with mini team marks and a status icon at the end.
 * The total sits in a pill; a segmented bar under the stack shows how the ticket stands.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import { fmtKickoff } from '../../domain/format';
import { ResultBadge, SportTag } from '../bet';
import { firstKickoff, isSameGame, legMarket, legShort, legState, tally, tallyText } from './model';
import { LegProgress, LiveHint, MoreRow, LegPriceTag, ParlayCta, Price, StatusIcon, TeamPair, type CardProps, CardHeart } from './shared';
import { COLLAPSE_OVER, FEED_LEGS, cardSx, headline, legWhen, priceNote } from './labels';

export function StackedCard({ idea, now, variant, capper, onOpen, onCta }: CardProps) {
  const [open, setOpen] = useState(false);
  const collapse = variant === 'feed' && !open && idea.legs.length > COLLAPSE_OVER;
  const legs = collapse ? idea.legs.slice(0, FEED_LEGS) : idea.legs;
  const hidden = idea.legs.length - legs.length;
  const head = headline(idea, capper);
  const t = tally(idea, now);
  const next = firstKickoff(idea.legs, now);
  const sgp = isSameGame(idea.legs);

  return (
    <Box data-idea={idea.id} sx={cardSx}>
      <ButtonBase onClick={onOpen} disabled={!onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.5, pt: 1.5, pb: 1 }}>
        <Stack direction="row" sx={{ alignItems: 'center', pr: variant === 'feed' ? 3.5 : 0 }}>
          <SportTag sport={idea.legs[0].game.sport} label={sgp ? 'SGP' : 'Parlay'} />
        </Stack>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
          <Typography variant="h6" sx={{ fontSize: 18, lineHeight: 1.2 }}>{idea.legs.length}-leg {sgp ? 'SGP' : 'parlay'}</Typography>
          {head && (
            <Stack direction="row" spacing={0.75} sx={(th) => ({ alignItems: 'center', flexShrink: 0, pl: 1, pr: 1.25, py: 0.5, borderRadius: 99, bgcolor: alpha(th.palette.primary.main, 0.1) })}>
              <Typography sx={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '0.08em', color: 'primary.main', textTransform: 'uppercase' }}>{idea.statedPrice !== null ? 'Stated' : 'Est.'}</Typography>
              <Price value={head.price} size={16} color="primary.main" />
            </Stack>
          )}
        </Stack>
      </ButtonBase>

      <Box sx={{ mx: 1.5, borderRadius: 2.5, border: 1, borderColor: 'divider', bgcolor: 'background.default', overflow: 'hidden' }}>
        {legs.map((l, k) => {
          const s = legState(l, now);
          return (
            <Stack key={k} direction="row" spacing={1.25} sx={(th) => ({ alignItems: 'flex-start', px: 1.25, py: 1, borderTop: k ? 1 : 0, borderColor: 'divider', bgcolor: s === 'won' ? alpha(th.palette.tail.main, 0.05) : s === 'lost' ? alpha(th.palette.fade.main, 0.05) : 'transparent' })}>
              <Box sx={{ pt: '1px' }}><TeamPair leg={l} /></Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{legShort(l)}</Typography>
                <Typography variant="caption" component="div" sx={{ color: 'text.secondary', lineHeight: 1.35 }}>
                  {legMarket(l)} · {legWhen(l, now)}
                </Typography>
                {l.live && s === 'live' && <LiveHint live={l.live} />}
              </Box>
              <Stack sx={{ alignItems: 'flex-end', flexShrink: 0, gap: 0.25 }}>
                <StatusIcon state={s} />
                <LegPriceTag idea={idea} k={k} size={11.5} />
              </Stack>
            </Stack>
          );
        })}
        {hidden > 0 && (
          <Box sx={{ borderTop: 1, borderColor: 'divider', px: 1.25, py: 0.5 }}>
            <MoreRow hidden={hidden} idea={idea} now={now} onClick={() => setOpen(true)}>
              <KeyboardArrowDownRounded sx={{ fontSize: 20 }} />
            </MoreRow>
          </Box>
        )}
      </Box>

      <Box sx={{ px: 1.5, pt: 1.25, pb: 1.5 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <LegProgress idea={idea} now={now} />
          {t.overall !== 'pending' && <ResultBadge result={t.overall} size="sm" />}
        </Stack>
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mt: 0.5 }}>
          {t.overall !== 'pending' || t.won || t.live ? tallyText(idea, now) : next ? `Starts ${fmtKickoff(next)}` : ''}
        </Typography>
        <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>{priceNote(idea)}</Typography>
        {variant === 'page' && <Box sx={{ mt: 1.25 }}><ParlayCta idea={idea} capper={capper} now={now} onClick={onCta} /></Box>}
      </Box>
      {variant === 'feed' && <CardHeart idea={idea} />}
    </Box>
  );
}
