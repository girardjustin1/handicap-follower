import { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import IosShareRounded from '@mui/icons-material/IosShareRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import LogoutRounded from '@mui/icons-material/LogoutRounded';
import PrivacyTipOutlined from '@mui/icons-material/PrivacyTipOutlined';
import RateReviewOutlined from '@mui/icons-material/RateReviewOutlined';
import ShieldOutlined from '@mui/icons-material/ShieldOutlined';
import StarOutlineRounded from '@mui/icons-material/StarOutlineRounded';
import {
  BigAvatar,
  CloseButton,
  PageState,
  Pill,
  RoundButton,
  SectionDivider,
  SettingsPage,
  SettingsRow,
  StatusLine,
} from '../components/settings';
import { fullName, initials, type AccountSnapshot, type Result } from '../account/types';

/**
 * Account (opened from the ☰ menu): who you are, Invite friends, and the
 * Account & settings list. Everything here is real in the hosted app (Clerk +
 * Supabase); Storybook and the demo use fixtures.
 */
export function AccountScreen({ account, initialNotice = null, onClose, onShare, onPhoto, onEditHandle, onEditProfile, onOpenPersonal, onOpenSecurity, onOpenPrivacy, onOpenFavorites, onFeedback, onSignOut }: {
  account: AccountSnapshot;
  initialNotice?: string | null;
  onClose?: () => void;
  /** Share the invite link (share sheet, or copy on a laptop). Resolves with what happened. */
  onShare?: () => Promise<string | null>;
  onPhoto?: (file: File) => Promise<Result>;
  onEditHandle?: () => void;
  onEditProfile?: () => void;
  onOpenPersonal?: () => void;
  onOpenSecurity?: () => void;
  onOpenPrivacy?: () => void;
  onOpenFavorites?: () => void;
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

  const header = {
    left: <CloseButton onClick={onClose} />,
    right: (
      <RoundButton label="Share invite link" onClick={() => void share()}>
        <IosShareRounded sx={{ fontSize: 20 }} />
      </RoundButton>
    ),
  };
  if (account.status !== 'ready') {
    return (
      <SettingsPage {...header}>
        <PageState status={account.status} error={account.error} />
      </SettingsPage>
    );
  }

  const name = fullName(account) || 'Your name';
  return (
    <SettingsPage {...header}>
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
          <Box sx={{ width: 40, height: 40, borderRadius: 20, bgcolor: 'tail.main', color: '#fff', display: 'grid', placeItems: 'center' }}>
            <AddRounded sx={{ fontSize: '24px !important' }} />
          </Box>
        }
        label="Invite friends"
        sub="Bring friends into the beta"
        chevron
        onClick={() => void share()}
      />

      <SectionDivider />

      <Typography component="h2" sx={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', mb: 0.5 }}>Account &amp; settings</Typography>
      <SettingsRow icon={<BadgeOutlined />} label="Personal information" chevron onClick={onOpenPersonal} />
      <SettingsRow icon={<ShieldOutlined />} label="Security" chevron onClick={onOpenSecurity} />
      <SettingsRow icon={<PrivacyTipOutlined />} label="Privacy" chevron onClick={onOpenPrivacy} />
      <SettingsRow icon={<StarOutlineRounded />} label="Favorites" value={account.favorites.length || undefined} chevron onClick={onOpenFavorites} />
      <SettingsRow icon={<RateReviewOutlined />} label="Feedback" sub="Tell us what’s confusing, missing or great" chevron onClick={onFeedback} />
      <SettingsRow icon={<LogoutRounded />} label="Sign out" tone="danger" onClick={onSignOut} sx={{ mt: 1 }} />
    </SettingsPage>
  );
}
