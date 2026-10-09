import { createContext, useContext, type ReactNode } from 'react';
import Avatar from '@mui/material/Avatar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import MenuRounded from '@mui/icons-material/MenuRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import FavoriteRounded from '@mui/icons-material/FavoriteRounded';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import IosShareRounded from '@mui/icons-material/IosShareRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import ReceiptLongRounded from '@mui/icons-material/ReceiptLongRounded';
import ScoreboardRounded from '@mui/icons-material/ScoreboardRounded';
import PeopleAltRounded from '@mui/icons-material/PeopleAltRounded';
import NotificationsRounded from '@mui/icons-material/NotificationsRounded';
import DynamicFeedRounded from '@mui/icons-material/DynamicFeedRounded';
import type { Person } from '../domain/types';
import { PersonAvatar } from './social';
import { InPhoneFrame } from './frame';

/** A 390×844 phone viewport for screen stories. */
export function PhoneFrame({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, bgcolor: '#E9ECF2', py: 4, px: 2 }}>
      <Box
        sx={{
          width: 390,
          height: 844,
          borderRadius: '44px',
          overflow: 'hidden',
          bgcolor: 'background.default',
          boxShadow: '0 0 0 10px #0E1220, 0 30px 60px rgba(14,18,32,0.25)',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
        }}
      >
        <Stack direction="row" sx={{ justifyContent: 'space-between', px: 4, pt: 1.75, pb: 0.5, flexShrink: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>9:41</Typography>
          <Typography variant="body2" sx={{ fontWeight: 700, letterSpacing: 2 }}>▪▪▪ ◒ ▭</Typography>
        </Stack>
        <InPhoneFrame.Provider value>{children}</InPhoneFrame.Provider>
      </Box>
      {aside}
    </Box>
  );
}

/** Scrolling body + pinned bottom nav. */
export function Screen({ top, children, nav }: { top?: ReactNode; children: ReactNode; nav?: ReactNode }) {
  return (
    <>
      {top && <Box sx={{ flexShrink: 0 }}>{top}</Box>}
      <Box sx={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', '&::-webkit-scrollbar': { display: 'none' } }}>
        {children}
      </Box>
      {nav}
    </>
  );
}

/** What the ☰ button on every FeedTopBar does (App opens Account & settings). */
export const MenuContext = createContext<(() => void) | undefined>(undefined);

export function FeedTopBar({ title = 'Feed', onEngine, onSearch, onMenu }: { title?: string; onEngine?: () => void; onSearch?: () => void; onMenu?: () => void }) {
  const menu = useContext(MenuContext);
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, py: 1 }}>
      <IconButton aria-label="Account and settings" size="medium" onClick={onMenu ?? menu}><MenuRounded /></IconButton>
      <Typography variant="h6" sx={{ flex: 1, ml: 0.5 }}>{title}</Typography>
      <IconButton aria-label="Saved" size="medium"><FavoriteRounded /></IconButton>
      <IconButton
        aria-label="Ask the engine"
        onClick={onEngine}
        sx={{ bgcolor: 'engine.main !important', color: 'engine.contrastText', width: 40, height: 40 }}
      >
        <AutoAwesomeRounded fontSize="small" />
      </IconButton>
      <IconButton aria-label="Search" size="medium" onClick={onSearch}><SearchRounded /></IconButton>
    </Stack>
  );
}

export function ProfileTopBar({ person, onBack, subtitle }: { person?: Person; onBack?: () => void; subtitle?: string }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', px: 2, py: 1 }}>
      <IconButton aria-label="Back" size="medium" onClick={onBack}><ChevronLeftRounded /></IconButton>
      {person ? (
        <>
          <PersonAvatar person={person} size={36} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" noWrap>{person.name}</Typography>
            <Typography variant="caption" color="text.secondary" noWrap component="div">
              @{person.handle}{subtitle && ` · ${subtitle}`}
            </Typography>
          </Box>
        </>
      ) : (
        <Typography variant="subtitle1" sx={{ flex: 1, textAlign: 'center', mr: 5 }}>{subtitle}</Typography>
      )}
      {person && (
        <>
          <IconButton aria-label="Share" size="medium"><IosShareRounded fontSize="small" /></IconButton>
          <IconButton aria-label="More" size="medium"><MoreHorizRounded /></IconButton>
        </>
      )}
    </Stack>
  );
}

export function PillTabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string; badge?: number }[]; value: T; onChange?: (v: T) => void }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ px: 2, pb: 1.25, overflowX: 'auto', '&::-webkit-scrollbar': { display: 'none' } }}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <ButtonBase
            key={t.key}
            onClick={() => onChange?.(t.key)}
            sx={{
              px: 1.5,
              py: 0.75,
              borderRadius: 2,
              flexShrink: 0,
              fontSize: 13,
              fontWeight: 600,
              bgcolor: on ? 'background.subtle' : 'transparent',
              border: 1,
              borderColor: on ? 'transparent' : 'divider',
              color: on ? 'text.primary' : 'text.secondary',
              gap: 0.75,
            }}
          >
            {t.label}
            {!!t.badge && (
              <Box component="span" sx={{ bgcolor: 'fade.main', color: '#fff', borderRadius: 99, px: 0.75, fontSize: 11, lineHeight: '18px' }}>
                {t.badge}
              </Box>
            )}
          </ButtonBase>
        );
      })}
    </Stack>
  );
}

/** Big-word tabs, like "Portfolio  Posts" on the profile. */
export function HeadlineTabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string }[]; value: T; onChange?: (v: T) => void }) {
  return (
    <Stack direction="row" spacing={2.5} sx={{ px: 2.5, py: 1.5 }}>
      {tabs.map((t) => (
        <ButtonBase key={t.key} onClick={() => onChange?.(t.key)} sx={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em', color: t.key === value ? 'text.primary' : 'text.disabled' }}>
          {t.label}
        </ButtonBase>
      ))}
    </Stack>
  );
}

export type NavKey = 'bets' | 'board' | 'cappers' | 'inbox' | 'feed';

export function BottomNav({ value, onChange, inbox = 0 }: { value: NavKey; onChange?: (k: NavKey) => void; inbox?: number }) {
  return (
    <BottomNavigation
      showLabels
      value={value}
      onChange={(_, v) => onChange?.(v)}
      sx={{ flexShrink: 0, height: 78, pb: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}
    >
      <BottomNavigationAction value="bets" label="My Bets" icon={<ReceiptLongRounded />} />
      <BottomNavigationAction value="board" label="Board" icon={<ScoreboardRounded />} />
      <BottomNavigationAction value="cappers" label="Cappers" icon={<PeopleAltRounded />} />
      <BottomNavigationAction
        value="inbox"
        label="Inbox"
        icon={
          <Box sx={{ position: 'relative' }}>
            <NotificationsRounded />
            {inbox > 0 && <Box sx={{ position: 'absolute', top: -2, right: -2, width: 9, height: 9, borderRadius: 9, bgcolor: 'fade.main' }} />}
          </Box>
        }
      />
      <BottomNavigationAction value="feed" label="Feed" icon={<DynamicFeedRounded />} />
    </BottomNavigation>
  );
}

export function MeAvatar() {
  return <Avatar sx={{ width: 28, height: 28, fontSize: 12, bgcolor: '#0E1220' }}>Y</Avatar>;
}
