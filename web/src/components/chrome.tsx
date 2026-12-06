import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import Avatar from '@mui/material/Avatar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Theme } from '@mui/material/styles';
import SearchRounded from '@mui/icons-material/SearchRounded';
import AccountCircleRounded from '@mui/icons-material/AccountCircleRounded';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import { ShareIcon } from './shareIcon';
import ScoreboardRounded from '@mui/icons-material/ScoreboardRounded';
import PeopleAltRounded from '@mui/icons-material/PeopleAltRounded';
import NotificationsRounded from '@mui/icons-material/NotificationsRounded';
import DynamicFeedRounded from '@mui/icons-material/DynamicFeedRounded';
import PauseCircleRounded from '@mui/icons-material/PauseCircleRounded';
import type { Person } from '../domain/types';
import { PersonAvatar } from './social';
import { InPhoneFrame } from './frame';
import { Logo } from './Logo';
import { ScreenMemory, recall, remember } from './screenMemory';
import { paused as pausedStatus, type PausedStatus } from '../app/status';

/** A 390×844 phone viewport for screen stories (pass width/height for other phones, e.g. 375×667). */
export function PhoneFrame({ children, aside, width = 390, height = 844 }: { children: ReactNode; aside?: ReactNode; width?: number; height?: number }) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, bgcolor: '#E9ECF2', py: 4, px: 2 }}>
      <Box
        sx={{
          width,
          height,
          flexShrink: 0,
          borderRadius: height < 700 ? '28px' : '44px',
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
/** Pull this far (after the 50% drag resistance) and let go to refresh. */
const PULL_TRIGGER = 64;
const PULL_MAX = 96;
/** Frames to wait for a list to load back to its old length (about half a second). */
const RESTORE_FRAMES = 30;
/** The spinner stays at least this long, so a fast reload doesn't just flicker. */
const MIN_SPIN_MS = 700;

/**
 * Back returns to where you were: the list's scroll is saved as you scroll and put back when its
 * history entry shows again (components/screenMemory). Content that is still loading is waited
 * for a few frames, so a long list can reach its old position.
 */
function useScrollMemory(ref: RefObject<HTMLDivElement | null>, name: string) {
  const entry = useContext(ScreenMemory);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !entry) return;
    const y = recall<number>(entry, name);
    let frame = 0;
    let tries = 0;
    if (y) {
      const put = () => {
        el.scrollTop = y;
        if (el.scrollTop < y - 1 && tries++ < RESTORE_FRAMES) frame = requestAnimationFrame(put);
      };
      put();
    }
    const on = () => remember(entry, name, el.scrollTop);
    el.addEventListener('scroll', on, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', on);
    };
  }, [ref, entry, name]);
}

/**
 * Scrolling body + pinned bottom nav. With `onRefresh`, pulling down from the top of the list
 * refreshes it (touch screens). `refreshing` keeps the spinner up while the data reloads.
 */
export function Screen({ top, children, nav, onRefresh, refreshing = false, memory = '' }: {
  top?: ReactNode;
  children: ReactNode;
  nav?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Which list is showing (a tab), so each one keeps its own scroll for Back. */
  memory?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useScrollMemory(scroller, `scroll:${memory}`);
  const [pull, setPull] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const busy = spinning || refreshing;
  // The listeners are attached once; a re-render mid-pull (clocks tick) must not reset the gesture.
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const enabled = !!onRefresh;

  useEffect(() => {
    const el = scroller.current;
    if (!el || !enabled) return;
    let startY: number | null = null;
    let current = 0;
    const down = (e: TouchEvent) => {
      startY = el.scrollTop <= 0 ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 0 || el.scrollTop > 0) {
        current = 0;
        setPull(0);
        return;
      }
      e.preventDefault(); // our pull, not the page bounce
      current = Math.min(dy * 0.5, PULL_MAX);
      setPull(current);
    };
    const up = () => {
      if (startY !== null && current >= PULL_TRIGGER) {
        setSpinning(true);
        refreshRef.current?.();
        window.setTimeout(() => setSpinning(false), MIN_SPIN_MS);
      }
      startY = null;
      current = 0;
      setPull(0);
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
    };
  }, [enabled]);

  const offset = busy ? 52 : pull;
  const ready = pull >= PULL_TRIGGER;
  return (
    <>
      {top && <Box sx={{ flexShrink: 0 }}>{top}</Box>}
      <Box
        ref={scroller}
        // overflowX hidden: with only overflowY set, the browser makes the other axis scroll too, so
        // one row a few pixels too wide (long pick names on a phone's fonts) let the whole page slide
        // sideways. Chip rows keep their own sideways scroll.
        sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', position: 'relative', '&::-webkit-scrollbar': { display: 'none' } }}
      >
        {onRefresh && (
          <Box
            role="status"
            aria-live="polite"
            sx={{ height: offset, overflow: 'hidden', display: 'grid', placeItems: 'center', transition: pull ? 'none' : 'height 200ms ease', color: 'text.secondary' }}
          >
            {(busy || pull > 8) && (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <CircularProgress
                  size={20}
                  thickness={5}
                  variant={busy ? 'indeterminate' : 'determinate'}
                  value={busy ? undefined : Math.min(100, (pull / PULL_TRIGGER) * 100)}
                />
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  {busy ? 'Refreshing…' : ready ? 'Release to refresh' : 'Pull to refresh'}
                </Typography>
              </Stack>
            )}
          </Box>
        )}
        {children}
      </Box>
      {nav}
    </>
  );
}

/**
 * What the global chrome needs from App: the top bar's 🔔 Inbox (with the unread
 * dot) and 🔍 Search, and who's signed in for the Account tab's avatar. Props on
 * FeedTopBar / BottomNav win over it (stories pass `fn()`s).
 */
export interface ChromeActions {
  onInbox?: () => void;
  onSearch?: () => void;
  /** Unread alerts in the Inbox (red dot on the bell). */
  unread?: number;
  /** The signed-in person, for the Account tab. null/omitted: a generic person icon. */
  me?: Me | null;
}
export interface Me {
  photoUrl: string | null;
  /** "JT"; '' when there's no name yet. */
  initials: string;
}
export const ChromeContext = createContext<ChromeActions>({});

const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/**
 * Whether the paused notice shows under the top bar. The app uses the default, app/status.ts.
 * The design library sets it to null (.storybook/preview.tsx) so screens are drawn as designed;
 * the notice has its own story under Components › App chrome.
 */
export const PausedContext = createContext<PausedStatus | null>(pausedStatus);

/** While ROAR is paused (app/status.ts): no new picks, lines or results. Sits under the tab bar. */
export function PausedNotice({ status = pausedStatus }: { status?: PausedStatus | null }) {
  if (!status) return null;
  return (
    <Stack role="status" direction="row" spacing={1.25} sx={{ alignItems: 'flex-start', mx: 2, mb: 1, px: 1.5, py: 1.25, borderRadius: 3, bgcolor: 'background.subtle' }}>
      <PauseCircleRounded fontSize="small" color="primary" sx={{ mt: '1px' }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle2">ROAR is taking a break</Typography>
        <Typography variant="body2" color="text.secondary">New picks, lines and results are paused since {status.since}. Every call and record up to then is still here.</Typography>
      </Box>
    </Stack>
  );
}

/** The bar on every tab: logo · Title · 🔔 Inbox · 🔍 Search, with the paused notice under it while ROAR is paused. */
export function FeedTopBar({ title = 'Feed', onInbox, onSearch, unread: unreadProp, paused: pausedProp }: { title?: string; paused?: PausedStatus | null } & Omit<ChromeActions, 'me'>) {
  const a = { ...useContext(ChromeContext), ...defined({ onInbox, onSearch, unread: unreadProp }) };
  const fromContext = useContext(PausedContext);
  const paused = pausedProp === undefined ? fromContext : pausedProp;
  const unread = a.unread ?? 0;
  return (
    <>
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, py: 1, minHeight: 56 }}>
      <Logo />
      <Typography variant="h6" sx={{ flex: 1, ml: 0.75, minWidth: 0 }} noWrap>{title}</Typography>
      <IconButton aria-label={unread > 0 ? `Inbox, ${unread} unread` : 'Inbox'} size="medium" onClick={a.onInbox} sx={{ position: 'relative' }}>
        <NotificationsRounded />
        {unread > 0 && (
          <Box aria-hidden sx={{ position: 'absolute', top: 7, right: 8, width: 10, height: 10, borderRadius: 5, bgcolor: 'fade.main', border: 2, borderColor: 'background.subtle' }} />
        )}
      </IconButton>
      <IconButton aria-label="Search" size="medium" onClick={a.onSearch}><SearchRounded /></IconButton>
    </Stack>
    <PausedNotice status={paused} />
    </>
  );
}

/** Pushed screens: Back · person or title · `actions` (a ♥, say) · Share for a person (with `onShare`). */
export function ProfileTopBar({ person, onBack, subtitle, actions, onShare }: { person?: Person; onBack?: () => void; subtitle?: string; actions?: ReactNode; onShare?: () => void }) {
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
        <Typography variant="subtitle1" sx={{ flex: 1, textAlign: 'center', mr: actions ? 0 : 5 }}>{subtitle}</Typography>
      )}
      {actions}
      {person && onShare && (
        <IconButton aria-label={`Share ${person.name}'s profile`} size="medium" onClick={onShare}><ShareIcon fontSize="small" /></IconButton>
      )}
    </Stack>
  );
}

/** `dense`: tighter pills, so five fit across a phone (Saved). */
export function PillTabs<T extends string>({ tabs, value, onChange, dense = false }: { tabs: { key: T; label: string; badge?: number }[]; value: T; onChange?: (v: T) => void; dense?: boolean }) {
  return (
    <Stack direction="row" spacing={dense ? 0.5 : 0.75} sx={{ px: 2, pb: 1.25, overflowX: 'auto', '&::-webkit-scrollbar': { display: 'none' } }}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <ButtonBase
            key={t.key}
            onClick={() => onChange?.(t.key)}
            sx={{
              px: dense ? 1.1 : 1.5,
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
    // Four tabs (a profile's "On the show") are set a little smaller, and scroll sideways if they still don't fit.
    <Stack direction="row" spacing={tabs.length > 3 ? 2 : 2.5} sx={{ px: 2.5, py: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      {tabs.map((t) => (
        <ButtonBase key={t.key} onClick={() => onChange?.(t.key)} sx={{ fontSize: tabs.length > 3 ? 22 : 28, fontWeight: 800, letterSpacing: '-0.02em', whiteSpace: 'nowrap', flexShrink: 0, color: t.key === value ? 'text.primary' : 'text.disabled' }}>
          {t.label}
        </ButtonBase>
      ))}
    </Stack>
  );
}

export type NavKey = 'board' | 'cappers' | 'feed' | 'account';

/** The Account tab's icon: your photo, else your initials, else a person. Ringed when selected. */
function AccountIcon({ me, selected }: { me?: Me | null; selected: boolean }) {
  const ring = { boxShadow: (t: Theme) => (selected ? `0 0 0 2px ${t.palette.background.default}, 0 0 0 4px ${t.palette.primary.main}` : 'none') };
  if (me?.photoUrl) return <Avatar src={me.photoUrl} alt="" sx={{ width: 26, height: 26, ...ring }} />;
  if (me?.initials) return <Avatar aria-hidden sx={{ width: 26, height: 26, fontSize: 11, fontWeight: 800, bgcolor: selected ? 'primary.main' : 'text.secondary', color: 'background.default', ...ring }}>{me.initials}</Avatar>;
  return <AccountCircleRounded />;
}

/** Four tabs: Board · Cappers · Feed · Account. (My bets is a view on Board; Inbox is the 🔔.) */
export function BottomNav({ value, onChange, me: meProp }: { value: NavKey; onChange?: (k: NavKey) => void; me?: Me | null }) {
  const ctx = useContext(ChromeContext);
  const me = meProp !== undefined ? meProp : ctx.me;
  return (
    <BottomNavigation
      showLabels
      value={value}
      onChange={(_, v) => onChange?.(v)}
      sx={{ flexShrink: 0, height: 78, pb: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}
    >
      <BottomNavigationAction value="board" label="Board" icon={<ScoreboardRounded />} />
      <BottomNavigationAction value="cappers" label="Cappers" icon={<PeopleAltRounded />} />
      <BottomNavigationAction value="feed" label="Feed" icon={<DynamicFeedRounded />} />
      <BottomNavigationAction value="account" label="Account" icon={<AccountIcon me={me} selected={value === 'account'} />} />
    </BottomNavigation>
  );
}

/** Two equal halves, like "All games | My bets" at the top of Board. */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { key: T; label: string }[]; value: T; onChange?: (v: T) => void; label: string }) {
  return (
    <Box role="tablist" aria-label={label} sx={{ display: 'flex', mx: 2, mb: 1.25, p: 0.5, borderRadius: 99, bgcolor: 'background.subtle' }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <ButtonBase
            key={o.key}
            role="tab"
            aria-selected={on}
            onClick={() => onChange?.(o.key)}
            sx={{
              flex: 1,
              py: 0.9,
              borderRadius: 99,
              fontSize: 14,
              fontWeight: 700,
              color: on ? 'text.primary' : 'text.secondary',
              bgcolor: on ? 'background.default' : 'transparent',
              boxShadow: on ? '0 1px 3px rgba(14,18,32,0.12)' : 'none',
            }}
          >
            {o.label}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

export function MeAvatar() {
  return <Avatar sx={{ width: 28, height: 28, fontSize: 12, bgcolor: '#0E1220' }}>Y</Avatar>;
}

/**
 * A pushed screen for something that's still loading, isn't there, or isn't visible to
 * you — what a shared link (#/idea/…, #/thread/take/…) shows instead of crashing.
 * `loading`: a spinner under the top bar (or `status` when given).
 */
export function MissingScreen({ title, headline = `${title} not found`, body, loading = false, status, onBack }: {
  /** Top bar subtitle: "Comments", "Bet idea". */
  title: string;
  headline?: string;
  body?: string;
  loading?: boolean;
  /** Shown instead of the spinner while loading (the feed's load / error state). */
  status?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <Screen top={<ProfileTopBar subtitle={title} onBack={onBack} />}>
      {loading ? (
        status ?? (
          <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
            <CircularProgress aria-label="Loading" />
          </Box>
        )
      ) : (
        <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
          <Typography variant="subtitle1">{headline}</Typography>
          {body && <Typography variant="body2" color="text.secondary">{body}</Typography>}
        </Box>
      )}
    </Screen>
  );
}
