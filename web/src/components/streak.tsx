/**
 * Hot-streak pieces (design exploration): the flame badge, the last-10 form strip, the
 * "Hot right now" row and a profile streak card. Numbers come from domain/streak.ts.
 */
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LocalFireDepartmentRounded from '@mui/icons-material/LocalFireDepartmentRounded';
import type { Handicapper } from '../domain/types';
import { LAST_N, runLabel, type Outcome, type Streak } from '../domain/streak';
import { PersonAvatar } from './social';
import { srOnly } from './a11y';

const FLAME = '#F26B1D';
const word: Record<Outcome, string> = { won: 'won', lost: 'lost', push: 'push' };
export const lastNText = (s: Streak) => `${s.lastN.won}-${s.lastN.lost}${s.lastN.push ? `-${s.lastN.push}` : ''}`;
export const streakSpoken = (s: Streak) =>
  `${s.hot ? 'On a hot streak. ' : ''}${s.run ? `${s.run.length} straight ${s.run.kind === 'won' ? 'wins' : 'losses'}. ` : ''}Last ${s.last.length}: ${s.lastN.won} won, ${s.lastN.lost} lost${s.lastN.push ? `, ${s.lastN.push} push` : ''}.`;

/** 🔥 W5: shown only when hot. */
export function HotBadge({ s, size = 'sm' }: { s: Streak; size?: 'sm' | 'md' }) {
  if (!s.hot) return null;
  const label = s.run?.kind === 'won' && s.run.length >= 2 ? runLabel(s) : `${s.lastN.won} of ${s.last.length}`;
  return (
    <Box component="span" aria-hidden sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, px: 0.75, py: 0.125, borderRadius: 99, bgcolor: 'rgba(242,107,29,0.12)', color: FLAME, fontWeight: 800, fontSize: size === 'sm' ? 12 : 14, lineHeight: 1.4, verticalAlign: 'middle', flexShrink: 0 }}>
      <LocalFireDepartmentRounded sx={{ fontSize: size === 'sm' ? 14 : 17 }} />{label}
    </Box>
  );
}

/** The last 10, oldest → newest (newest on the right, as a form guide reads). */
export function FormStrip({ s, cell = 10 }: { s: Streak; cell?: number }) {
  const cells = [...s.last].reverse();
  const empty = Math.max(0, LAST_N - cells.length);
  return (
    <Stack direction="row" spacing="3px" aria-hidden sx={{ alignItems: 'center' }}>
      {Array.from({ length: empty }, (_, k) => <Box key={`e${k}`} sx={{ width: cell, height: cell, borderRadius: '3px', border: 1, borderColor: 'divider' }} />)}
      {cells.map((r, k) => (
        <Box key={k} title={word[r]} sx={{ width: cell, height: cell, borderRadius: '3px', bgcolor: r === 'won' ? 'tail.main' : r === 'lost' ? 'fade.main' : 'text.disabled' }} />
      ))}
    </Stack>
  );
}

/** C: the hot cappers, hottest first, as a row of cards above the list. */
export function HotRightNow({ cappers, onOpen }: { cappers: { h: Handicapper; s: Streak }[]; onOpen?: (h: Handicapper) => void }) {
  if (!cappers.length) return null;
  return (
    <Box component="section" aria-label="Hot right now" sx={{ pb: 1.5 }}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 2.5, mb: 1 }}>
        <LocalFireDepartmentRounded sx={{ fontSize: 18, color: FLAME }} />
        <Typography variant="subtitle2" component="h2">Hot right now</Typography>
      </Stack>
      <Stack direction="row" spacing={1.25} sx={{ px: 2, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
        {cappers.map(({ h, s }) => (
          <ButtonBase key={h.id} onClick={() => onOpen?.(h)} sx={{ flexShrink: 0, width: 168, p: 1.5, borderRadius: 3, display: 'block', textAlign: 'left', bgcolor: 'background.subtle', border: 1, borderColor: 'rgba(242,107,29,0.35)' }}>
            <Box sx={srOnly}>{h.name}. {streakSpoken(s)}</Box>
            <Box aria-hidden>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
                <PersonAvatar person={h} size={36} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>{h.name}</Typography>
                  <HotBadge s={s} />
                </Box>
              </Stack>
              <FormStrip s={s} cell={11} />
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
                {lastNText(s)} last {s.last.length}{s.elite ? ' · rare run' : ''}
              </Typography>
            </Box>
          </ButtonBase>
        ))}
      </Stack>
    </Box>
  );
}

/** C on a profile: a card at the top of Insights. Hot, cold or neutral copy. */
export function StreakCard({ s, name }: { s: Streak; name: string }) {
  if (!s.last.length) return null;
  const hot = s.hot;
  const title = hot
    ? s.run?.kind === 'won' && s.run.length >= 3 ? `On a heater: ${s.run.length} straight wins` : `${s.lastN.won} of the last ${s.last.length}`
    : s.run?.kind === 'lost' && s.run.length >= 3 ? `Cold: ${s.run.length} straight losses` : 'Recent form';
  return (
    <Box sx={{ p: 1.75, mb: 2.5, borderRadius: 3, bgcolor: hot ? 'rgba(242,107,29,0.08)' : 'background.subtle', border: hot ? 1 : 0, borderColor: 'rgba(242,107,29,0.35)' }}>
      <Box sx={srOnly}>{name}: {streakSpoken(s)}</Box>
      <Box aria-hidden>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          {hot && <LocalFireDepartmentRounded sx={{ fontSize: 20, color: FLAME }} />}
          <Typography variant="subtitle2">{title}</Typography>
        </Stack>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mt: 1 }}>
          <FormStrip s={s} cell={14} />
          <Typography variant="mono" sx={{ fontSize: 13, color: 'text.secondary' }}>{lastNText(s)} last {s.last.length}</Typography>
        </Stack>
        {s.elite && (
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>
            A coin flipper gets 8 of 10 about 1 time in 18.
          </Typography>
        )}
      </Box>
    </Box>
  );
}
