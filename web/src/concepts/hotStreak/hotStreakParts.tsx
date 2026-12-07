/**
 * CONCEPT (Storybook only): the hot-streak pieces as of Oct 20 (components/streak.tsx at commit
 * 216152c): A the flame badge, B the last-10 form strip, C the "Hot right now" row and a profile
 * streak card, D the 🔥 on the avatar's corner and the streak stream. D shipped in 0.27.0 on the
 * Cappers list; today's components/streak.tsx holds what it became (it has since gained 🧊).
 * A private copy: the app does not import it.
 */
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LocalFireDepartmentRounded from '@mui/icons-material/LocalFireDepartmentRounded';
import type { Handicapper, PickLike } from '../../domain/types';
import { LAST_N, runLabel, streakOf, type Outcome, type Streak } from '../../domain/streak';
import { PersonAvatar } from '../../components/social';
import { srOnly } from '../../components/a11y';

const FLAME = '#F26B1D';

/** The concept's second way to be hot: this many wins in the last 10, with or without a current run. */
export const HOT_LAST_N = 7;
/**
 * A streak under the rule these designs were drawn with (domain/streak.ts as of 216152c): hot is
 * 3+ straight wins OR 7+ of the last 10. The rule that shipped in 0.27.0 kept only the run, so
 * today's streakOf() is widened here and the app's own rule is left alone.
 */
export const conceptStreakOf = (ideas: PickLike[], handicapperId: string): Streak => {
  const s = streakOf(ideas, handicapperId);
  return { ...s, hot: s.hot || s.lastN.won >= HOT_LAST_N };
};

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

/** D: 🔥 in the avatar's top-right corner while the capper is hot. */
export function FlameAvatar({ person, size, hot }: { person: Handicapper; size: number; hot: boolean }) {
  const badge = Math.round(size * 0.42);
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <PersonAvatar person={person} size={size} />
      {hot && (
        <Box aria-hidden sx={{
          position: 'absolute', top: -Math.round(size * 0.06), right: -Math.round(size * 0.06), width: badge, height: badge,
          borderRadius: 99, bgcolor: 'background.default', boxShadow: '0 1px 4px rgba(15,20,40,0.25)',
          display: 'grid', placeItems: 'center', fontSize: Math.round(badge * 0.62), lineHeight: 1,
        }}>🔥</Box>
      )}
    </Box>
  );
}

/** Hit rate over the last 10 (pushes left out): green past break-even (52.4% at -110), red under 50%. */
const hitRate = (s: Streak) => (s.lastN.won + s.lastN.lost ? s.lastN.won / (s.lastN.won + s.lastN.lost) : null);
const rateColor = (r: number | null) => (r === null ? 'text.secondary' : r >= 0.524 ? 'tail.main' : r < 0.5 ? 'fade.main' : 'text.secondary');

/**
 * D: the streak stream: the last-10 hit rate, then one dash per result (oldest → newest, newest on
 * the right), and a line saying what the run is.
 */
export function StreakStream({ s, size = 'sm' }: { s: Streak; size?: 'sm' | 'lg' }) {
  if (!s.last.length) return null;
  const r = hitRate(s);
  const cells = [...s.last].reverse();
  const empty = Math.max(0, LAST_N - cells.length);
  const lg = size === 'lg';
  const line = s.run?.kind === 'won' && s.run.length >= 3 ? `🔥 ${s.run.length} straight wins`
    : s.run?.kind === 'lost' && s.run.length >= 3 ? `${s.run.length} straight losses`
      : s.hot ? `🔥 ${s.lastN.won} of the last ${s.last.length}` : `Last ${s.last.length}`;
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
          <Typography variant="caption" sx={{ fontWeight: 700, color: s.hot ? '#F26B1D' : 'text.secondary' }}>{line}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{lastNText(s)} last {s.last.length}</Typography>
        </Box>
      </Box>
    </Box>
  );
}
