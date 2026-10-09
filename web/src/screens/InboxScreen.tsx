import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import BoltRounded from '@mui/icons-material/BoltRounded';
import SensorsRounded from '@mui/icons-material/SensorsRounded';
import ShowChartRounded from '@mui/icons-material/ShowChartRounded';
import ChatBubbleRounded from '@mui/icons-material/ChatBubbleRounded';
import type { Notice } from '../domain/types';
import { fmtAgo } from '../domain/format';
import { Screen } from '../components/chrome';
import { BackButton, BigTitle } from '../components/settings';

const ICON = {
  bet: { icon: <BoltRounded />, color: 'primary' as const },
  live: { icon: <SensorsRounded />, color: 'fade' as const },
  line: { icon: <ShowChartRounded />, color: 'pending' as const },
  reply: { icon: <ChatBubbleRounded sx={{ fontSize: 20 }} />, color: 'secondary' as const },
};

interface Props {
  notices: Notice[];
  /** Under the empty state: why it's empty (real accounts: alerts aren't sent yet). */
  emptyNote?: string;
  now: number;
  onOpen?: (n: Notice) => void;
  onBack?: () => void;
}

/**
 * Bet alerts, line moves and replies. Opened from the 🔔 in the top bar (it was
 * a bottom-nav tab): a pushed screen with Back, so the tabs stay four.
 */
export function InboxScreen({ notices, emptyNote, now, onOpen, onBack }: Props) {
  return (
    <Screen
      top={
        <>
          <Box sx={{ px: 1.5, pt: 1, pb: 0.5 }}>
            <BackButton onClick={onBack} />
          </Box>
          <BigTitle sx={{ px: 2.5, pt: 0.5, pb: 1.5 }}>Inbox</BigTitle>
        </>
      }
    >
      {notices.length === 0 && (
        <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
          <Typography variant="subtitle1">You're all caught up</Typography>
          <Typography variant="body2" color="text.secondary">Bet alerts, line moves and replies show up here.</Typography>
          {emptyNote && <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>{emptyNote}</Typography>}
        </Box>
      )}
      {notices.map((n) => {
        const ic = ICON[n.kind];
        return (
          <ButtonBase
            key={n.id}
            onClick={() => onOpen?.(n)}
            sx={(t) => ({ width: '100%', textAlign: 'left', alignItems: 'flex-start', gap: 1.5, px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider', bgcolor: n.read ? 'transparent' : alpha(t.palette.primary.main, 0.04) })}
          >
            <Box sx={(t) => ({ width: 40, height: 40, borderRadius: 20, flexShrink: 0, display: 'grid', placeItems: 'center', color: t.palette[ic.color].main, bgcolor: alpha(t.palette[ic.color].main, 0.12) })}>
              {ic.icon}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: n.read ? 600 : 800 }}>{n.title}</Typography>
              <Typography variant="body2" color="text.secondary">{n.body}</Typography>
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{fmtAgo(n.postedAt, now)}</Typography>
          </ButtonBase>
        );
      })}
    </Screen>
  );
}
