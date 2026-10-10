import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import AlternateEmailOutlined from '@mui/icons-material/AlternateEmailOutlined';
import InstallMobileOutlined from '@mui/icons-material/InstallMobileOutlined';
import NotificationsActiveOutlined from '@mui/icons-material/NotificationsActiveOutlined';
import NotificationsOffOutlined from '@mui/icons-material/NotificationsOffOutlined';
import RecordVoiceOverOutlined from '@mui/icons-material/RecordVoiceOverOutlined';
import ShowChartOutlined from '@mui/icons-material/ShowChartOutlined';
import SportsScoreOutlined from '@mui/icons-material/SportsScoreOutlined';
import TodayOutlined from '@mui/icons-material/TodayOutlined';
import { BackButton, PageState, Pill, SectionDivider, SectionHeader, SettingsPage, StatusLine, ToggleRow } from '../components/settings';
import type { Result } from '../account/types';
import { PUSH_MESSAGES, type PushPrefs, type PushState } from '../live/push';

const KINDS: { key: keyof PushPrefs; label: string; sub: string; icon: ReactNode }[] = [
  { key: 'newCall', label: 'New calls', sub: 'A handicapper you follow makes a call.', icon: <RecordVoiceOverOutlined /> },
  { key: 'results', label: 'Results', sub: 'Final whistle on the calls you tailed.', icon: <SportsScoreOutlined /> },
  { key: 'lineMoves', label: 'Line moves', sub: 'The line moves on a call you tailed.', icon: <ShowChartOutlined /> },
  { key: 'mentions', label: 'Mentions', sub: 'Someone @mentions you in a take or a reply.', icon: <AlternateEmailOutlined /> },
  { key: 'daily', label: 'The Daily ROAR', sub: 'Yesterday’s calls and results, once a day.', icon: <TodayOutlined /> },
];

/** A grey card with a title, a line, and an optional button (install first / not supported). */
function Notice({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <Box sx={{ bgcolor: 'action.hover', borderRadius: 4, p: 2.5, mt: 1 }}>
      <Box sx={{ color: 'text.primary', mb: 1, '& svg': { fontSize: 28 } }} aria-hidden>{icon}</Box>
      <Typography component="h2" sx={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</Typography>
      <Typography sx={{ color: 'text.secondary', mt: 0.75 }}>{body}</Typography>
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Box>
  );
}

/**
 * Notifications: alerts on this device's lock screen. One master switch (asks the
 * browser for permission only when tapped), which alerts to get, and a test. Alerts
 * always land in the Inbox too; this is only what reaches the lock screen.
 */
export function NotificationsScreen({ state, initialError = null, initialNotice = null, onBack, onTurnOn, onTurnOff, onSetPref, onSendTest, onInstall }: {
  state: PushState;
  initialError?: string | null;
  initialNotice?: string | null;
  onBack?: () => void;
  onTurnOn?: () => Promise<Result>;
  onTurnOff?: () => Promise<Result>;
  onSetPref?: (patch: Partial<PushPrefs>) => Promise<Result>;
  onSendTest?: () => Promise<Result>;
  /** Opens the Add to Home Screen steps (iPhone in Safari). */
  onInstall?: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const header = { left: <BackButton onClick={onBack} />, title: 'Notifications' };
  if (state.status !== 'ready') {
    return (
      <SettingsPage {...header}>
        <PageState status={state.status} error={state.error} />
      </SettingsPage>
    );
  }

  const run = async (key: string, f: (() => Promise<Result>) | undefined, ok?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    const r = (await f?.()) ?? { ok: true };
    setBusy(null);
    if (r.ok) setNotice(ok ?? null);
    else setError(r.error);
  };

  const intro = <SectionHeader title="On your lock screen" sub="Every alert lands in your Inbox. Turn these on to get them on this device too." />;

  if (state.support === 'ios-install') {
    return (
      <SettingsPage {...header}>
        {intro}
        <Notice
          icon={<InstallMobileOutlined />}
          title="Add ROAR to your Home Screen first"
          body="iPhone only sends notifications to apps on your Home Screen. Add ROAR, open it from there, and come back here to turn them on."
          action={<Pill size="small" onClick={onInstall}>Show me how</Pill>}
        />
      </SettingsPage>
    );
  }
  if (state.support === 'unsupported' || state.support === 'unavailable') {
    return (
      <SettingsPage {...header}>
        {intro}
        <Notice
          icon={<NotificationsOffOutlined />}
          title={state.support === 'unavailable' ? 'Not in this version of ROAR' : 'Not on this browser'}
          body={
            state.support === 'unavailable'
              ? 'Notifications work in the ROAR app at roarbet.app. Your alerts are still in the Inbox here.'
              : `${PUSH_MESSAGES.unsupported} On iPhone, use iOS 16.4 or later and add ROAR to your Home Screen. On a computer, use Chrome, Edge, Firefox or Safari. Your alerts are still in the Inbox.`
          }
        />
      </SettingsPage>
    );
  }

  const denied = state.permission === 'denied';
  const on = state.on && !denied;
  return (
    <SettingsPage {...header}>
      {intro}
      <ToggleRow
        icon={<NotificationsActiveOutlined />}
        label="Turn on notifications"
        sub={denied ? 'Blocked in this device’s settings.' : on ? 'On for this device.' : 'Your phone or browser will ask to allow them.'}
        checked={on}
        busy={busy === 'master'}
        disabled={denied}
        onChange={(v) => void (v ? run('master', onTurnOn, 'Notifications are on for this device.') : run('master', onTurnOff, 'Notifications are off for this device.'))}
      />
      {denied && <StatusLine tone="error">{PUSH_MESSAGES.denied}</StatusLine>}
      <StatusLine tone="ok">{notice}</StatusLine>
      <StatusLine tone="error">{!denied || error !== PUSH_MESSAGES.denied ? error : null}</StatusLine>

      <SectionDivider />
      <SectionHeader title="What to send" sub={on ? 'Saved to your account, for every device you turn on.' : 'Choose once notifications are on.'} />
      {KINDS.map((k) => (
        <ToggleRow
          key={k.key}
          icon={k.icon}
          label={k.label}
          sub={k.sub}
          checked={state.prefs[k.key]}
          disabled={!on}
          busy={busy === k.key}
          onChange={(v) => void run(k.key, () => onSetPref?.({ [k.key]: v }) ?? Promise.resolve({ ok: true } as Result))}
        />
      ))}

      {on && (
        <Pill tone="secondary" fullWidth busy={busy === 'test'} busyLabel="Sending" sx={{ mt: 3 }} onClick={() => void run('test', onSendTest, 'Sent. Check your notifications.')}>
          Send me a test
        </Pill>
      )}
      <StatusLine tone="info" sx={{ mt: 3 }}>Turn notifications on for each phone or computer you use.</StatusLine>
    </SettingsPage>
  );
}
