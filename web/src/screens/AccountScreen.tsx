import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import FavoriteRounded from '@mui/icons-material/FavoriteRounded';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import FactCheckOutlined from '@mui/icons-material/FactCheckOutlined';
import ForumOutlined from '@mui/icons-material/ForumOutlined';
import InstallMobileOutlined from '@mui/icons-material/InstallMobileOutlined';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import NotificationsOutlined from '@mui/icons-material/NotificationsOutlined';
import PrivacyTipOutlined from '@mui/icons-material/PrivacyTipOutlined';
import RateReviewOutlined from '@mui/icons-material/RateReviewOutlined';
import ShieldOutlined from '@mui/icons-material/ShieldOutlined';
import StarOutlineRounded from '@mui/icons-material/StarOutlineRounded';
import {
  BigAvatar,
  PageState,
  Pill,
  SectionDivider,
  SettingsPage,
  SettingsRow,
  StatusLine,
} from '../components/settings';
import { fullName, initials, type AccountSnapshot, type Result } from '../account/types';
import { BottomNav, FeedTopBar, type NavKey } from '../components/chrome';

/**
 * The Account tab: who you are, Saved, Invite friends, and the Account &
 * settings list (each pushed from here). Everything here is real in the hosted
 * app (Clerk + Supabase); Storybook and the demo use fixtures.
 */
export function AccountScreen({ account, initialNotice = null, savedCount, onNavigate, onOpenSaved, onShare, onPhoto, onEditHandle, onEditProfile, onOpenPersonal, onOpenSecurity, onOpenNotifications, onOpenPrivacy, onOpenFavorites, onOpenReview, reviewCount, onOpenFeedbackList, onInstall, onFeedback, onSignOut }: {
  account: AccountSnapshot;
  initialNotice?: string | null;
  /** How many things are saved (bets, moments, games, handicappers). */
  savedCount?: number;
  onNavigate?: (k: NavKey) => void;
  onOpenSaved?: () => void;
  /** Share the invite link (share sheet, or copy on a laptop). Resolves with what happened. */
  onShare?: () => Promise<string | null>;
  onPhoto?: (file: File) => Promise<Result>;
  onEditHandle?: () => void;
  onEditProfile?: () => void;
  onOpenPersonal?: () => void;
  onOpenSecurity?: () => void;
  /** Lock-screen alerts (Web Push) on this device. */
  onOpenNotifications?: () => void;
  onOpenPrivacy?: () => void;
  onOpenFavorites?: () => void;
  /** Admins only: opens the review queue. The row is hidden without it. */
  onOpenReview?: () => void;
  /** Bet ideas waiting for review (null while counting). */
  reviewCount?: number | null;
  /** Admins only: opens the feedback notes friends sent. The row is hidden without it. */
  onOpenFeedbackList?: () => void;
  /** Not opened from the Home Screen yet: how to add ROAR there. The row is hidden without it. */
  onInstall?: () => void;
  onFeedback?: () => void;
  onSignOut?: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(initialNotice ? { tone: 'ok', text: initialNotice } : null);
  const share = async () => {
    const r = await onShare?.();
    if (r) setNotice({ tone: 'ok', text: r });
  };
  const photo = async (file: File) => {
    if (!onPhoto) return;
    setUploading(true);
    setNotice(null);
    const r = await onPhoto(file);
    setUploading(false);
    setNotice(r.ok ? { tone: 'ok', text: 'Photo updated.' } : { tone: 'error', text: r.error });
  };

  // A tab: the shared top bar and bottom nav around the page.
  const tab = (body: ReactNode) => (
    <>
      <FeedTopBar title="Account" />
      <SettingsPage>{body}</SettingsPage>
      <BottomNav value="account" onChange={onNavigate} />
    </>
  );
  if (account.status !== 'ready') return tab(<PageState status={account.status} error={account.error} />);

  const name = fullName(account) || 'Your name';
  return tab(
    <>
      <Box sx={{ textAlign: 'center', pt: 1 }}>
        <BigAvatar photoUrl={account.photoUrl} initials={initials(account)} busy={uploading} onPick={onPhoto ? (f) => void photo(f) : undefined} />
        <Typography component="h1" sx={{ mt: 2, fontSize: 34, fontWeight: 800, letterSpacing: '-0.035em', lineHeight: 1.08, overflowWrap: 'anywhere' }}>
          {name}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'center', mt: 1.75, flexWrap: 'wrap', rowGap: 1 }}>
          <Pill tone="secondary" size="small" onClick={onEditHandle} endIcon={<KeyboardArrowDownRounded />} aria-label={account.handle ? `@${account.handle}, change handle` : 'Pick a handle'} sx={{ maxWidth: 220 }}>
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{account.handle ? `@${account.handle}` : 'Pick a handle'}</Box>
          </Pill>
          <Pill tone="secondary" size="small" onClick={onEditProfile}>Edit profile</Pill>
        </Stack>
        <StatusLine tone={notice?.tone ?? 'ok'} sx={{ justifyContent: 'center' }}>{notice?.text}</StatusLine>
      </Box>

      <SettingsRow
        sx={{ mt: 3 }}
        icon={
          <Box sx={{ width: 40, height: 40, borderRadius: 20, bgcolor: 'fade.main', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <FavoriteRounded sx={{ fontSize: '22px !important' }} />
          </Box>
        }
        label="Saved"
        sub="Bets, moments, games and handicappers you ♥"
        value={savedCount || undefined}
        chevron
        onClick={onOpenSaved}
      />
      <SettingsRow
        icon={
          <Box sx={{ width: 40, height: 40, borderRadius: 20, bgcolor: 'tail.main', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <AddRounded sx={{ fontSize: '24px !important' }} />
          </Box>
        }
        label="Invite friends"
        sub="Bring friends into the ROAR beta"
        chevron
        onClick={() => void share()}
      />

      <SectionDivider />

      <Typography component="h2" sx={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', mb: 0.5 }}>Account &amp; settings</Typography>
      <SettingsRow icon={<BadgeOutlined />} label="Personal information" chevron onClick={onOpenPersonal} />
      <SettingsRow icon={<ShieldOutlined />} label="Security" chevron onClick={onOpenSecurity} />
      <SettingsRow icon={<NotificationsOutlined />} label="Notifications" chevron onClick={onOpenNotifications} />
      <SettingsRow icon={<PrivacyTipOutlined />} label="Privacy" chevron onClick={onOpenPrivacy} />
      <SettingsRow icon={<StarOutlineRounded />} label="Favorites" value={account.favorites.length || undefined} chevron onClick={onOpenFavorites} />
      {onOpenReview && (
        <SettingsRow icon={<FactCheckOutlined />} label="Review queue" sub="Bet ideas the engine wasn’t sure about" value={reviewCount ?? undefined} chevron onClick={onOpenReview} />
      )}
      {onOpenFeedbackList && (
        <SettingsRow icon={<ForumOutlined />} label="Feedback from friends" sub="Every note sent from the Feedback button" chevron onClick={onOpenFeedbackList} />
      )}
      {onInstall && <SettingsRow icon={<InstallMobileOutlined />} label="Add ROAR to your Home Screen" sub="Opens full screen, like an app" chevron onClick={onInstall} />}
      <SettingsRow icon={<RateReviewOutlined />} label="Feedback" sub="Tell us what’s confusing, missing or great" chevron onClick={onFeedback} />
      <SettingsRow icon={<LogoutRounded />} label="Sign out" tone="danger" onClick={onSignOut} sx={{ mt: 1 }} />
    </>,
  );
}
