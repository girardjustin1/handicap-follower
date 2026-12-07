/**
 * CONCEPT (Storybook only): where each capper's won-lost-push record sits on a row of the Cappers
 * list. This is the Cappers screen as it stood on Oct 14 (commit a200412), when it carried a
 * `recordStyle` exploration prop: A 'inline', B 'pill', C 'bar'. Option A shipped in 0.25.0
 * (commit 8c22df4) and the prop, with B and C, was removed from the screen. Kept here as a
 * private copy so the three can still be seen; the app does not import it.
 */
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import type { Handicapper, PickLike } from '../../domain/types';
import { fmtCount } from '../../domain/format';
import { insights } from '../../domain/derive';
import { BottomNav, FeedTopBar, Screen, type NavKey } from '../../components/chrome';
import { PersonAvatar } from '../../components/social';

interface Props {
  handicappers: Handicapper[];
  ideas: PickLike[];
  following: string[];
  onToggleFollow?: (h: Handicapper) => void;
  onOpen?: (h: Handicapper) => void;
  onNavigate?: (k: NavKey) => void;
  /** Where the won-lost-push record sits on each row: A inline, B a pill under Follow, C a split bar. */
  recordStyle?: RecordStyle;
}

export type RecordStyle = 'inline' | 'pill' | 'bar';

type Rec = { won: number; lost: number; push: number };
const recordText = (r: Rec) => `${r.won}-${r.lost}${r.push ? `-${r.push}` : ''}`;
const winPct = (r: Rec) => (r.won + r.lost ? Math.round((r.won / (r.won + r.lost)) * 100) : null);
const spoken = (r: Rec) => `Record ${r.won} won, ${r.lost} lost${r.push ? `, ${r.push} push` : ''}`;

/** C: losses grow left in red, wins right in green, from a centre line (as on the profile's Record sheet). */
function SplitBar({ r }: { r: Rec }) {
  const max = Math.max(r.won, r.lost, 1);
  const bar = (n: number, side: 'l' | 'r') => ({
    height: 8, width: `${(n / max) * 100}%`, minWidth: n ? 3 : 0, bgcolor: side === 'l' ? 'fade.main' : 'tail.main',
    borderRadius: side === 'l' ? '4px 0 0 4px' : '0 4px 4px 0',
  });
  return (
    <Stack direction="row" sx={{ alignItems: 'center', width: 112, flexShrink: 0 }} aria-hidden>
      <Box sx={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}><Box sx={bar(r.lost, 'l')} /></Box>
      <Box sx={{ width: 2, height: 14, bgcolor: 'text.secondary', opacity: 0.5, mx: '1px' }} />
      <Box sx={{ flex: 1, display: 'flex' }}><Box sx={bar(r.won, 'r')} /></Box>
    </Stack>
  );
}

export function CappersRecordConcept({ handicappers, ideas, following, onToggleFollow, onOpen, onNavigate, recordStyle }: Props) {
  return (
    <Screen top={<FeedTopBar title="Cappers" />} nav={<BottomNav value="cappers" onChange={onNavigate} />}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, pb: 1 }}>
        Follow a handicapper and every bet they name — on air or on X — lands in your feed with the lines attached.
      </Typography>
      {handicappers.map((h) => {
        const s = insights(ideas, h.id);
        const graded = s.won + s.lost + s.push;
        const pct = winPct(s);
        const on = following.includes(h.id);
        return (
          <Box key={h.id} sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ borderRadius: 99 }}><PersonAvatar person={h} size={52} /></ButtonBase>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left' }}>
                <Typography variant="subtitle1" noWrap>{h.name}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap component="div">@{h.handle} · {fmtCount(h.followers)} followers</Typography>
              </ButtonBase>
              {recordStyle === 'pill' ? (
                <Stack spacing={0.5} sx={{ alignItems: 'flex-end', flexShrink: 0 }}>
                  <Button size="small" variant={on ? 'outlined' : 'contained'} onClick={() => onToggleFollow?.(h)} sx={{ minWidth: 92 }}>
                    {on ? 'Following' : 'Follow'}
                  </Button>
                  <Box sx={{ textAlign: 'right' }} aria-label={graded ? spoken(s) : 'No graded bets yet'}>
                    <Typography variant="mono" component="div" sx={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{graded ? recordText(s) : '—'}</Typography>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.2 }}>{pct === null ? 'no results yet' : `${pct}% won`}</Typography>
                  </Box>
                </Stack>
              ) : (
                <Button size="small" variant={on ? 'outlined' : 'contained'} onClick={() => onToggleFollow?.(h)} sx={{ minWidth: 92 }}>
                  {on ? 'Following' : 'Follow'}
                </Button>
              )}
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1.25, pl: 8.5, color: 'text.secondary' }}>
              {h.sources.map((src) => (src.kind === 'youtube' ? <YouTube key={src.label} sx={{ fontSize: 16, color: '#FF0033' }} /> : <XIcon key={src.label} sx={{ fontSize: 13 }} />))}
              <Typography variant="caption">
                {recordStyle === 'inline' && graded > 0 && (
                  <><Box component="span" aria-label={spoken(s)} sx={(t) => ({ ...t.typography.mono, fontWeight: 800, color: 'text.primary' })}>{recordText(s)}</Box>{pct !== null && ` (${pct}%)`} · </>
                )}
                {s.total} {s.total === 1 ? 'bet' : 'bets'}{recordStyle === 'inline' ? '' : ' named'}
                {s.sports.length > 0 && ` · mostly ${s.sports[0].key}`}
                {s.betTypes.length > 0 && recordStyle !== 'inline' && ` · ${s.betTypes.length} ${s.betTypes.length === 1 ? 'bet type' : 'bet types'}`}
              </Typography>
            </Stack>
            {recordStyle === 'bar' && (
              <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mt: 1, pl: 8.5 }} aria-label={graded ? spoken(s) : 'No graded bets yet'}>
                {graded > 0 ? (
                  <>
                    <SplitBar r={s} />
                    <Typography variant="mono" sx={{ fontSize: 14, fontWeight: 700 }}>{recordText(s)}</Typography>
                    <Typography variant="caption" color="text.secondary">{pct === null ? '' : `${pct}% won`}{s.pending ? ` · ${s.pending} pending` : ''}</Typography>
                  </>
                ) : (
                  <Typography variant="caption" color="text.secondary">No results yet{s.pending ? ` · ${s.pending} pending` : ''}</Typography>
                )}
              </Stack>
            )}
          </Box>
        );
      })}
    </Screen>
  );
}
