import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import AlternateEmailRounded from '@mui/icons-material/AlternateEmailRounded';
import BoltRounded from '@mui/icons-material/BoltRounded';
import NewspaperRounded from '@mui/icons-material/NewspaperRounded';
import ShowChartRounded from '@mui/icons-material/ShowChartRounded';
import SportsScoreRounded from '@mui/icons-material/SportsScoreRounded';
import type { Notice, NoticeKind } from '../domain/types';
import { fmtAgo } from '../domain/format';
import { noticesByDay } from '../domain/derive';
import { Screen } from '../components/chrome';
import { BackButton, BigTitle } from '../components/settings';

const ICON: Record<NoticeKind, { icon: ReactNode; color: 'primary' | 'pending' | 'tail' | 'secondary'; label: string }> = {
  new_call: { icon: <BoltRounded />, color: 'primary', label: 'New call' },
  line_moved: { icon: <ShowChartRounded />, color: 'pending', label: 'Line moved' },
  result: { icon: <SportsScoreRounded />, color: 'tail', label: 'Final whistle' },
  daily: { icon: <NewspaperRounded sx={{ fontSize: 20 }} />, color: 'secondary', label: 'The Daily ROAR' },
  mention: { icon: <AlternateEmailRounded />, color: 'primary', label: 'Mention' },
};

interface Props {
  notices: Notice[];
  /** Under the empty state: why it's empty (e.g. a real account that follows nobody yet). */
  emptyNote?: string;
  now: number;
  onOpen?: (n: Notice) => void;
  onMarkAllRead?: () => void;
  onBack?: () => void;
}

/**
 * New calls from the handicappers you follow, line moves and final whistles on the
 * bets you tailed, @mentions in takes and replies, and The Daily ROAR — newest first, by day. Opened from the 🔔 in
 * the top bar (its red dot means unread): a pushed screen with Back.
 */
export function InboxScreen({ notices, emptyNote, now, onOpen, onMarkAllRead, onBack }: Props) {
  const unread = notices.filter((n) => !n.read).length;
  const days = noticesByDay(notices, now);
  return (
    <Screen
      top={
        <>
          <Box sx={{ px: 1.5, pt: 1, pb: 0.5 }}>
            <BackButton onClick={onBack} />
          </Box>
          <Box sx={{ px: 2.5, pt: 0.5, pb: 1.5, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 1 }}>
            <Box>
              <BigTitle>Inbox</BigTitle>
              {notices.length > 0 && (
                <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                  {unread ? `${unread} new` : 'All caught up'}
                </Typography>
              )}
            </Box>
            {unread > 0 && onMarkAllRead && (
              <Button size="small" onClick={onMarkAllRead} sx={{ fontWeight: 700, flexShrink: 0, mb: 0.25 }}>
                Mark all read
              </Button>
            )}
          </Box>
        </>
      }
    >
      {notices.length === 0 && (
        <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
          <Typography variant="subtitle1">You’re all caught up</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            New calls from the handicappers you follow, line moves, final whistles and @mentions land here.
          </Typography>
          {emptyNote && (
            <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 1.5 }}>
              {emptyNote}
            </Typography>
          )}
        </Box>
      )}
      {days.map((d) => (
        <Box key={d.day} component="section" aria-label={d.label}>
          <Typography
            component="h2"
            variant="caption"
            sx={{ display: 'block', px: 2, pt: 2, pb: 0.75, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.secondary' }}
          >
            {d.label}
          </Typography>
          {d.notices.map((n) => {
            const ic = ICON[n.kind];
            return (
              <ButtonBase
                key={n.id}
                onClick={() => onOpen?.(n)}
                aria-label={`${n.read ? '' : 'Unread. '}${ic.label}: ${n.title} ${n.body}`}
                sx={(t) => ({
                  width: '100%', textAlign: 'left', alignItems: 'flex-start', gap: 1.5, px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider',
                  bgcolor: n.read ? 'transparent' : alpha(t.palette.primary.main, 0.05),
                })}
              >
                <Box sx={(t) => ({ width: 40, height: 40, borderRadius: 20, flexShrink: 0, display: 'grid', placeItems: 'center', color: t.palette[ic.color].main, bgcolor: alpha(t.palette[ic.color].main, 0.12) })}>
                  {ic.icon}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: n.read ? 600 : 800 }}>{n.title}</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>{n.body}</Typography>
                </Box>
                <Box sx={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.75, pt: 0.25 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>{fmtAgo(n.postedAt, now)}</Typography>
                  {!n.read && <Box data-testid="unread-dot" sx={{ width: 8, height: 8, borderRadius: 4, bgcolor: 'primary.main' }} />}
                </Box>
              </ButtonBase>
            );
          })}
        </Box>
      ))}
    </Screen>
  );
}
