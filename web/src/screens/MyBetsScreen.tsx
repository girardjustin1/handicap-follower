import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import NotificationsActiveRounded from '@mui/icons-material/NotificationsActiveRounded';
import type { BetIdea, Handicapper } from '../domain/types';
import { BottomNav, FeedTopBar, PillTabs, Screen, type NavKey } from '../components/chrome';
import { BetRow } from '../components/bet';
import { PersonAvatar } from '../components/social';
import { useState } from 'react';

interface Props {
  /** Bets the viewer tailed. */
  tailed: BetIdea[];
  following: Handicapper[];
  onOpenIdea?: (i: BetIdea) => void;
  onOpenHandicapper?: (h: Handicapper) => void;
  onNavigate?: (k: NavKey) => void;
  onSignOut?: () => void;
}

type Tab = 'open' | 'settled';

export function MyBetsScreen({ tailed, following, onOpenIdea, onOpenHandicapper, onNavigate, onSignOut }: Props) {
  const [tab, setTab] = useState<Tab>('open');
  const open = tailed.filter((i) => i.result === 'pending');
  const settled = tailed.filter((i) => i.result !== 'pending');
  const won = settled.filter((i) => i.result === 'won').length;
  const lost = settled.filter((i) => i.result === 'lost').length;

  return (
    <Screen top={<FeedTopBar title="" />} nav={<BottomNav value="bets" onChange={onNavigate} inbox={1} />}>
      <Box sx={{ px: 2.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Tailing record</Typography>
        <Typography variant="mono" component="div" sx={{ fontSize: 40, lineHeight: 1.1 }}>
          {won}-{lost}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {open.length} open · {settled.length} settled
        </Typography>
      </Box>

      <Typography variant="subtitle2" sx={{ px: 2.5, pt: 3, pb: 1 }}>Following</Typography>
      <Stack direction="row" spacing={2} sx={{ px: 2.5, pb: 1, overflowX: 'auto' }}>
        {following.map((h) => (
          <ButtonBase key={h.id} onClick={() => onOpenHandicapper?.(h)} sx={{ flexDirection: 'column', gap: 0.75, borderRadius: 2 }}>
            <PersonAvatar person={h} size={56} />
            <Typography variant="caption" sx={{ fontWeight: 600 }}>{h.name.split(' ')[0]}</Typography>
          </ButtonBase>
        ))}
      </Stack>

      <Box sx={{ mx: 2.5, my: 2, p: 2, borderRadius: 3, bgcolor: 'background.subtle', display: 'flex', gap: 1.5, alignItems: 'center' }}>
        <NotificationsActiveRounded color="primary" />
        <Box sx={{ flex: 1 }}>
          <Typography variant="subtitle2">Get alerted when a bet drops</Typography>
          <Typography variant="body2" color="text.secondary">We'll ping you the moment Nick names a bet on air, with the best line attached.</Typography>
        </Box>
      </Box>

      <PillTabs<Tab> value={tab} onChange={setTab} tabs={[{ key: 'open', label: `Open · ${open.length}` }, { key: 'settled', label: `Settled · ${settled.length}` }]} />
      {(tab === 'open' ? open : settled).map((i) => <BetRow key={i.id} idea={i} onOpen={() => onOpenIdea?.(i)} />)}
      {(tab === 'open' ? open : settled).length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 3 }}>
          {tab === 'open' ? 'Tail a bet idea from the feed and it shows up here.' : 'Nothing settled yet.'}
        </Typography>
      )}
      {onSignOut && (
        <ButtonBase onClick={onSignOut} sx={{ mx: 2.5, my: 3, color: 'text.secondary', fontWeight: 600, fontSize: 14 }}>Sign out</ButtonBase>
      )}
    </Screen>
  );
}
