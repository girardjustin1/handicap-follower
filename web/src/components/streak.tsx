/**
 * Streaks on the Cappers page: 🔥 on a hot capper's avatar, and the streak stream (the last 10:
 * hit rate, one dash per result, and the run). Numbers come from domain/streak.ts.
 */
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Handicapper } from '../domain/types';
import { LAST_N, type Streak } from '../domain/streak';
import { PersonAvatar } from './social';
import { srOnly } from './a11y';

const FLAME = '#F26B1D';
/** The losing-streak colour (🧊): cool, so a cold run reads apart from a single red loss. */
const ICE = '#0284C7';
export const lastNText = (s: Streak) => `${s.lastN.won}-${s.lastN.lost}${s.lastN.push ? `-${s.lastN.push}` : ''}`;
export const streakSpoken = (s: Streak) =>
  `${s.hot ? 'On a hot streak. ' : ''}${s.run ? `${s.run.length} straight ${s.run.kind === 'won' ? 'wins' : 'losses'}. ` : ''}Last ${s.last.length}: ${s.lastN.won} won, ${s.lastN.lost} lost${s.lastN.push ? `, ${s.lastN.push} push` : ''}.`;

/** 🔥 in the avatar's top-right corner while the capper is hot. */
export function FlameAvatar({ person, size, hot, cold = false }: { person: Handicapper; size: number; hot: boolean; cold?: boolean }) {
  const badge = Math.round(size * 0.42);
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <PersonAvatar person={person} size={size} />
      {(hot || cold) && (
        <Box aria-hidden sx={{
          position: 'absolute', top: -Math.round(size * 0.06), right: -Math.round(size * 0.06), width: badge, height: badge,
          borderRadius: 99, bgcolor: 'background.default', boxShadow: '0 1px 4px rgba(15,20,40,0.25)',
          display: 'grid', placeItems: 'center', fontSize: Math.round(badge * 0.62), lineHeight: 1,
        }}>{hot ? '🔥' : '🧊'}</Box>
      )}
    </Box>
  );
}

/** Hit rate over the last 10 (pushes left out): green past break-even (52.4% at -110), red under 50%. */
const hitRate = (s: Streak) => (s.lastN.won + s.lastN.lost ? s.lastN.won / (s.lastN.won + s.lastN.lost) : null);
const rateColor = (r: number | null) => (r === null ? 'text.secondary' : r >= 0.524 ? 'tail.main' : r < 0.5 ? 'fade.main' : 'text.secondary');

/**
 * The streak stream: the last-10 hit rate, then one dash per result (oldest → newest, newest on
 * the right), and a line saying what the run is.
 */
export function StreakStream({ s, size = 'sm' }: { s: Streak; size?: 'sm' | 'lg' }) {
  if (!s.last.length) return null;
  const r = hitRate(s);
  const cells = [...s.last].reverse();
  const empty = Math.max(0, LAST_N - cells.length);
  const lg = size === 'lg';
  const line = s.run?.kind === 'won' && s.run.length >= 3 ? `🔥 ${s.run.length} straight wins`
    : s.run?.kind === 'lost' && s.run.length >= 3 ? `🧊 ${s.run.length} straight losses`
      : `Last ${s.last.length}`;
  return (
    <Box sx={{ mt: lg ? 0 : 1.25, borderRadius: 3, bgcolor: 'background.subtle', px: lg ? 2 : 1.5, pt: lg ? 1.5 : 1.1, pb: lg ? 1.25 : 0.9 }}>
      <Box sx={srOnly}>{streakSpoken(s)}{r === null ? '' : ` ${Math.round(r * 100)}% hit rate.`}</Box>
      <Box aria-hidden>
        <Stack direction="row" spacing={lg ? 2 : 1.5} sx={{ alignItems: 'center' }}>
          <Typography sx={{ fontWeight: 800, fontSize: lg ? 24 : 18, color: rateColor(r), minWidth: lg ? 64 : 48, fontVariantNumeric: 'tabular-nums' }}>
            {r === null ? '—' : `${Math.round(r * 100)}%`}
          </Typography>
          <Stack direction="row" spacing={lg ? '6px' : '4px'} sx={{ flex: 1 }}>
            {Array.from({ length: empty }, (_, k) => <Box key={`e${k}`} sx={{ flex: 1, height: lg ? 8 : 6, borderRadius: 99, bgcolor: 'divider' }} />)}
            {cells.map((x, k) => <Box key={k} sx={{ flex: 1, height: lg ? 8 : 6, borderRadius: 99, bgcolor: x === 'won' ? 'tail.main' : x === 'lost' ? 'fade.main' : 'text.disabled' }} />)}
          </Stack>
        </Stack>
        <Box sx={{ borderTop: 1, borderColor: 'divider', mt: lg ? 1.25 : 0.9, pt: lg ? 1 : 0.75, display: 'flex', justifyContent: 'space-between' }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: s.hot ? FLAME : s.cold ? ICE : 'text.secondary' }}>{line}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{lastNText(s)} last {s.last.length}</Typography>
        </Box>
      </Box>
    </Box>
  );
}
