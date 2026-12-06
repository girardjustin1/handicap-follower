/**
 * CONCEPT (Storybook only): how a hot streak shows on the Cappers list. This is the Cappers screen
 * as it stood on Oct 20 (commit 216152c), when it carried a `streakStyle` exploration prop.
 * D ('stream') shipped in 0.27.0 (commit 6e44a89) and A to C were removed. A private copy so
 * the four can still be seen; the app does not import it.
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
import { srOnly } from '../../components/a11y';
import { FlameAvatar, FormStrip, HotBadge, HotRightNow, StreakStream, conceptStreakOf as streakOf, lastNText, streakSpoken } from './hotStreakParts';

export type StreakStyle = 'badge' | 'strip' | 'hot' | 'stream';

interface Props {
  handicappers: Handicapper[];
  ideas: PickLike[];
  following: string[];
  onToggleFollow?: (h: Handicapper) => void;
  onOpen?: (h: Handicapper) => void;
  onNavigate?: (k: NavKey) => void;
  /** How a hot streak shows: A 'badge', B 'strip', C 'hot' (the Hot right now row), D 'stream'. */
  streakStyle?: StreakStyle;
}

type Rec = { won: number; lost: number; push: number };
/** Won-lost-push, the same record as the capper's profile (own picks; leans and guest picks left out). */
const recordText = (r: Rec) => `${r.won}-${r.lost}${r.push ? `-${r.push}` : ''}`;
/** Win rate leaves pushes out, as on the profile; null with nothing won or lost. */
const winPct = (r: Rec) => (r.won + r.lost ? Math.round((r.won / (r.won + r.lost)) * 100) : null);
const spoken = (r: Rec) => `Record ${r.won} won, ${r.lost} lost${r.push ? `, ${r.push} push` : ''}${winPct(r) === null ? '' : `, ${winPct(r)}% won`}`;

export function HotStreakConcept({ handicappers, ideas, following, onToggleFollow, onOpen, onNavigate, streakStyle }: Props) {
  return (
    <Screen top={<FeedTopBar title="Cappers" />} nav={<BottomNav value="cappers" onChange={onNavigate} />}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, pb: 1 }}>
        Follow a handicapper and every bet they name — on air or on X — lands in your feed with the lines attached.
      </Typography>
      {streakStyle === 'hot' && (
        <HotRightNow
          cappers={handicappers.map((h) => ({ h, s: streakOf(ideas, h.id) })).filter((x) => x.s.hot)
            .sort((a, b) => b.s.lastN.won - a.s.lastN.won || (b.s.run?.length ?? 0) - (a.s.run?.length ?? 0))}
          onOpen={onOpen}
        />
      )}
      {handicappers.map((h) => {
        const s = insights(ideas, h.id);
        const st = streakOf(ideas, h.id);
        const graded = s.won + s.lost + s.push;
        const pct = winPct(s);
        const on = following.includes(h.id);
        return (
          <Box key={h.id} sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ borderRadius: 99, overflow: 'visible' }}>{streakStyle === 'stream' ? <FlameAvatar person={h} size={52} hot={st.hot} /> : <PersonAvatar person={h} size={52} />}</ButtonBase>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left' }}>
                <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                  <Typography variant="subtitle1" noWrap>{h.name}</Typography>
                  {streakStyle && streakStyle !== 'stream' && <HotBadge s={st} />}
                </Stack>
                {streakStyle && st.hot && <Box sx={srOnly}>{streakSpoken(st)}</Box>}
                <Typography variant="caption" color="text.secondary" noWrap component="div">@{h.handle} · {fmtCount(h.followers)} followers</Typography>
              </ButtonBase>
              <Button size="small" variant={on ? 'outlined' : 'contained'} onClick={() => onToggleFollow?.(h)} sx={{ minWidth: 92 }}>
                {on ? 'Following' : 'Follow'}
              </Button>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1.25, pl: 8.5, color: 'text.secondary' }}>
              {h.sources.map((src) => (src.kind === 'youtube' ? <YouTube key={src.label} sx={{ fontSize: 16, color: '#FF0033' }} /> : <XIcon key={src.label} sx={{ fontSize: 13 }} />))}
              <Typography variant="caption">
                {/* The record leads the line once anything is graded: "18-25-1 (42%) · 44 bets · mostly NFL". */}
                {graded > 0 && (
                  <>
                    <Box component="span" sx={srOnly}>{spoken(s)}. </Box>
                    <Box component="span" aria-hidden sx={(t) => ({ ...t.typography.mono, fontWeight: 800, color: 'text.primary' })}>{recordText(s)}</Box>
                    <span aria-hidden>{pct !== null && ` (${pct}%)`}</span>{' · '}
                  </>
                )}
                {s.total} {s.total === 1 ? 'bet' : 'bets'}{graded > 0 ? '' : ' named'}
                {streakStyle === 'badge' && st.last.length > 0 && ` · L${st.last.length} ${lastNText(st)}`}
                {s.sports.length > 0 && streakStyle !== 'badge' && ` · mostly ${s.sports[0].key}`}
                {s.betTypes.length > 0 && !graded && ` · ${s.betTypes.length} ${s.betTypes.length === 1 ? 'bet type' : 'bet types'}`}
              </Typography>
            </Stack>
            {streakStyle === 'stream' && <StreakStream s={st} />}
            {streakStyle === 'strip' && st.last.length > 0 && (
              <Stack direction="row" spacing={1} aria-hidden sx={{ alignItems: 'center', mt: 1, pl: 8.5 }}>
                <FormStrip s={st} />
                <Typography variant="caption" color="text.secondary">Last {st.last.length}{st.run ? ` · ${st.run.kind === 'won' ? 'W' : 'L'}${st.run.length}` : ''}</Typography>
              </Stack>
            )}
          </Box>
        );
      })}
    </Screen>
  );
}
