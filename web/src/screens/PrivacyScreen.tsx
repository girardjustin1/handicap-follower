import { useState } from 'react';
import PersonSearchOutlined from '@mui/icons-material/PersonSearchOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { BackButton, PageState, SectionHeader, SettingsPage, StatusLine, ToggleRow } from '../components/settings';
import type { AccountSnapshot, PrivacySettings, Result } from '../account/types';

/**
 * Privacy: only switches we actually store (profile_settings). Each tap saves
 * straight away. Private by default: your votes start hidden.
 */
export function PrivacyScreen({ account, initialError = null, onBack, onChange }: {
  account: AccountSnapshot;
  initialError?: string | null;
  onBack?: () => void;
  onChange?: (patch: Partial<PrivacySettings>) => Promise<Result>;
}) {
  const [busy, setBusy] = useState<keyof PrivacySettings | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const header = { left: <BackButton onClick={onBack} />, title: 'Privacy' };
  if (account.status !== 'ready') {
    return (
      <SettingsPage {...header}>
        <PageState status={account.status} error={account.error} />
      </SettingsPage>
    );
  }
  const set = async (key: keyof PrivacySettings, value: boolean) => {
    setBusy(key);
    setError(null);
    const r = (await onChange?.({ [key]: value })) ?? { ok: true };
    setBusy(null);
    if (!r.ok) setError(r.error);
  };
  const p = account.privacy;
  return (
    <SettingsPage {...header}>
      <SectionHeader title="Your activity" sub="Choose what other people can see about you." />
      <ToggleRow
        icon={<VisibilityOutlined />}
        label="Show my tails and fades on my profile"
        sub="When off, only you see which bets you tailed or faded. Notes you post publicly are always visible."
        checked={p.showVotes}
        busy={busy === 'showVotes'}
        onChange={(v) => void set('showVotes', v)}
      />
      <ToggleRow
        icon={<PersonSearchOutlined />}
        label="Let people find me by @handle"
        sub={account.handle ? `When off, you won’t show up when someone searches for @${account.handle}.` : 'When off, you won’t show up when someone searches for your @handle.'}
        checked={p.findableByHandle}
        busy={busy === 'findableByHandle'}
        onChange={(v) => void set('findableByHandle', v)}
      />
      <StatusLine tone="error">{error}</StatusLine>
      <StatusLine tone="info" sx={{ mt: 3 }}>
        Saved to your account as soon as you tap. People search and public profiles for fans aren’t live yet; these apply when they are.
      </StatusLine>
    </SettingsPage>
  );
}
