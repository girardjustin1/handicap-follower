import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import type { BetIdea, Handicapper } from '../domain/types';
import { fmtCount } from '../domain/format';
import { insights } from '../domain/derive';
import { BottomNav, FeedTopBar, Screen, type NavKey } from '../components/chrome';
import { PersonAvatar } from '../components/social';

interface Props {
  handicappers: Handicapper[];
  ideas: BetIdea[];
  following: string[];
  onToggleFollow?: (h: Handicapper) => void;
  onOpen?: (h: Handicapper) => void;
  onNavigate?: (k: NavKey) => void;
}

export function CappersScreen({ handicappers, ideas, following, onToggleFollow, onOpen, onNavigate }: Props) {
  return (
    <Screen top={<FeedTopBar title="Cappers" />} nav={<BottomNav value="cappers" onChange={onNavigate} />}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, pb: 1 }}>
        Follow a handicapper and every bet they name — on air or on X — lands in your feed with the lines attached.
      </Typography>
      {handicappers.map((h) => {
        const s = insights(ideas, h.id);
        const on = following.includes(h.id);
        return (
          <Box key={h.id} sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ borderRadius: 99 }}><PersonAvatar person={h} size={52} /></ButtonBase>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left' }}>
                <Typography variant="subtitle1" noWrap>{h.name}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap component="div">@{h.handle} · {fmtCount(h.followers)} followers</Typography>
              </ButtonBase>
              <Button size="small" variant={on ? 'outlined' : 'contained'} onClick={() => onToggleFollow?.(h)} sx={{ minWidth: 92 }}>
                {on ? 'Following' : 'Follow'}
              </Button>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1.25, pl: 8.5, color: 'text.secondary' }}>
              {h.sources.map((src) => (src.kind === 'youtube' ? <YouTube key={src.label} sx={{ fontSize: 16, color: '#FF0033' }} /> : <XIcon key={src.label} sx={{ fontSize: 13 }} />))}
              <Typography variant="caption">
                {s.total} bets named
                {s.sports.length > 0 && ` · mostly ${s.sports[0].key}`}
                {s.betTypes.length > 0 && ` · ${s.betTypes.length} bet types`}
              </Typography>
            </Stack>
          </Box>
        );
      })}
    </Screen>
  );
}
