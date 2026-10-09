import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LaptopMacRounded from '@mui/icons-material/LaptopMacRounded';
import LockOutlined from '@mui/icons-material/LockOutlined';
import PhoneIphoneRounded from '@mui/icons-material/PhoneIphoneRounded';
import PinOutlined from '@mui/icons-material/PinOutlined';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import {
  BackButton,
  BigTitle,
  BottomSheet,
  CloseButton,
  CodeStep,
  ConfirmSheet,
  HelpButton,
  PIN_LENGTH,
  PageState,
  Pill,
  PinPad,
  SectionDivider,
  SectionHeader,
  SettingsPage,
  SettingsRow,
  StatusLine,
} from '../components/settings';
import { MESSAGES, isWeakPin, lastActive, type AccountSnapshot, type DeviceSession, type PinCheck, type Result } from '../account/types';

const onOff = (on: boolean) => (
  <Stack direction="row" sx={{ alignItems: 'center', color: 'text.secondary' }}>
    <Typography sx={{ fontSize: 16, fontWeight: 600, color: 'text.secondary' }}>{on ? 'On' : 'Off'}</Typography>
    <ChevronRightRounded aria-hidden />
  </Stack>
);

const isMobile = (s: DeviceSession) => /phone|mobile|android|ipad|tablet/i.test(s.device);

/**
 * Security: the app lock, the app PIN, and every device signed in to your
 * account (sign any other one out). No passwords: log-in is by code.
 */
export function SecurityScreen({ account, initialView = 'main', initialSessions, initialError = null, initialNotice = null, now, onBack, onChangePin, onSetLock, onCheckPin, onLoadSessions, onRevokeSession }: {
  account: AccountSnapshot;
  /** 'lockOff': entering the PIN to turn the lock off. */
  initialView?: 'main' | 'lockOff';
  /** Sessions to show without loading (stories). */
  initialSessions?: DeviceSession[];
  initialError?: string | null;
  initialNotice?: string | null;
  /** For "Active 3 hr ago" (stories pin it). */
  now?: number;
  onBack?: () => void;
  onChangePin?: () => void;
  onSetLock?: (on: boolean) => Promise<Result>;
  onCheckPin?: (pin: string) => Promise<PinCheck>;
  onLoadSessions?: () => Promise<{ ok: true; sessions: DeviceSession[] } | { ok: false; error: string }>;
  onRevokeSession?: (id: string) => Promise<Result>;
}) {
  const [view, setView] = useState(initialView);
  const [sessions, setSessions] = useState<DeviceSession[] | null>(initialSessions ?? null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [revoking, setRevoking] = useState<DeviceSession | null>(null);

  // Load once on open (the callback's identity changes whenever the account does).
  const load = useRef(onLoadSessions);
  load.current = onLoadSessions;
  const preloaded = useRef(!!initialSessions);
  useEffect(() => {
    if (preloaded.current || !load.current) return;
    let live = true;
    void load.current().then((r) => {
      if (!live) return;
      if (r.ok) setSessions(r.sessions);
      else setSessionsError(r.error);
    });
    return () => {
      live = false;
    };
  }, []);

  const setLock = async (on: boolean) => {
    setBusy('lock');
    setError(null);
    const r = (await onSetLock?.(on)) ?? { ok: true };
    setBusy(null);
    if (r.ok) {
      setView('main');
      setNotice(on ? 'Security lock is on. We’ll ask for your PIN when you open the app.' : 'Security lock is off.');
    } else setError(r.error);
  };

  if (view === 'lockOff') {
    return (
      <PinPrompt
        title="Enter your PIN"
        sub="To turn off Security lock, confirm your PIN."
        busy={busy === 'lock' || busy === 'pin'}
        initialError={error}
        onClose={() => { setError(null); setView('main'); }}
        onNext={async (pin) => {
          setBusy('pin');
          const r = (await onCheckPin?.(pin)) ?? { ok: true };
          setBusy(null);
          if (!r.ok) return r.attemptsLeft != null && !r.locked ? `${r.error} ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'try' : 'tries'} left.` : r.error;
          await setLock(false);
          return null;
        }}
      />
    );
  }

  const header = { left: <BackButton onClick={onBack} />, title: 'Security' };
  if (account.status !== 'ready') {
    return (
      <SettingsPage {...header}>
        <PageState status={account.status} error={account.error} />
      </SettingsPage>
    );
  }

  const pin = account.pin;
  const pinSub =
    pin === 'locked' ? MESSAGES.pinLocked
    : pin === 'unavailable' ? 'PIN isn’t set up yet. Try again later.'
    : pin === 'none' ? 'Create a PIN to unlock the app on this device.'
    : 'Your PIN unlocks the app on this device.';
  const lockOn = account.lock && pin === 'set';

  return (
    <SettingsPage {...header}>
      <StatusLine tone="ok" sx={{ mt: 0, mb: 1 }}>{notice}</StatusLine>
      <SettingsRow
        bold
        icon={<LockOutlined />}
        label="Security lock"
        sub="Ask for your PIN when you open the app."
        end={busy === 'lock' ? undefined : onOff(lockOn)}
        disabled={busy === 'lock' || pin === 'locked' || pin === 'unavailable'}
        onClick={() => {
          setNotice(null);
          if (lockOn) setView('lockOff');
          else if (pin === 'set') void setLock(true);
          else if (pin === 'none') onChangePin?.();
        }}
      />
      <SettingsRow
        bold
        icon={<PinOutlined />}
        label="Handicap Follower PIN"
        sub={pinSub}
        end={
          <Pill tone="secondary" size="small" disabled={pin === 'locked' || pin === 'unavailable'} onClick={onChangePin}>
            {pin === 'none' ? 'Create' : 'Change'}
          </Pill>
        }
      />
      <StatusLine tone="error">{!revoking ? error : null}</StatusLine>

      <SectionDivider />

      <SectionHeader title="Signed-in devices" sub="You stay logged in on a device for 30 days. Sign out any you don’t recognize." />
      {sessionsError ? (
        <StatusLine tone="error">{sessionsError}</StatusLine>
      ) : !sessions ? (
        <PageState status="loading" />
      ) : (
        sessions.map((s) => (
          <SettingsRow
            key={s.id}
            icon={isMobile(s) ? <PhoneIphoneRounded /> : <LaptopMacRounded />}
            label={[s.device, s.browser].filter(Boolean).join(' · ')}
            sub={[s.current ? 'This device' : lastActive(s.lastActiveAt, now), s.place].filter(Boolean).join(' · ')}
            end={
              s.current ? (
                <Box component="span" sx={{ fontSize: 13, fontWeight: 700, color: 'tail.main', whiteSpace: 'nowrap' }}>Current</Box>
              ) : (
                <Pill tone="secondary" size="small" onClick={() => { setError(null); setRevoking(s); }} aria-label={`Sign out ${[s.device, s.browser].filter(Boolean).join(' · ')}`}>
                  Sign out
                </Pill>
              )
            }
          />
        ))
      )}
      {sessions && sessions.length === 1 && <StatusLine tone="info">Only this device is signed in.</StatusLine>}

      <ConfirmSheet
        open={!!revoking}
        title={revoking ? `Sign out ${revoking.device}?` : ''}
        body={revoking ? `${[revoking.browser, revoking.place].filter(Boolean).join(' · ') || 'That device'} will need a code to log in again.` : undefined}
        confirm="Sign out"
        busy={busy === 'revoke'}
        error={revoking ? error : null}
        onClose={() => setRevoking(null)}
        onConfirm={async () => {
          if (!revoking) return;
          setBusy('revoke');
          setError(null);
          const r = (await onRevokeSession?.(revoking.id)) ?? { ok: true };
          setBusy(null);
          if (r.ok) {
            setSessions((list) => list && list.filter((x) => x.id !== revoking.id));
            setNotice(`${revoking.device} is signed out.`);
            setRevoking(null);
          } else setError(r.error);
        }}
      />
    </SettingsPage>
  );
}

// ---- PIN entry page ---------------------------------------------------------------------------------

/** One PIN page: round X, round ?, huge title, 4 dots, keypad, black Next. `onNext` resolves with an error to show, or null. */
function PinPrompt({ title, sub, busy, initialDigits = '', initialError = null, onClose, onNext }: {
  title: string;
  sub?: string;
  busy?: boolean;
  initialDigits?: string;
  initialError?: string | null;
  onClose?: () => void;
  onNext: (pin: string) => Promise<string | null> | string | null;
}) {
  const [digits, setDigits] = useState(initialDigits);
  const [error, setError] = useState<string | null>(initialError);
  const [round, setRound] = useState(initialError ? 1 : 0);
  const [help, setHelp] = useState(false);
  const next = async () => {
    const e = await onNext(digits);
    if (e) {
      setError(e);
      setDigits('');
      setRound((r) => r + 1);
    }
  };
  return (
    <SettingsPage
      left={<CloseButton onClick={onClose} />}
      right={<HelpButton onClick={() => setHelp(true)} />}
      footer={<Pill fullWidth busy={busy} busyLabel="Checking" disabled={digits.length !== PIN_LENGTH} onClick={() => void next()}>Next</Pill>}
    >
      <BigTitle sx={{ mt: 1, textAlign: 'center' }}>{title}</BigTitle>
      {sub && <Typography sx={{ color: 'text.secondary', mt: 1.25, textAlign: 'center' }}>{sub}</Typography>}
      <Box key={round}>
        <PinPad label={title} digits={digits} onChange={(d) => { setError(null); setDigits(d); }} shake={round > 0} disabled={busy} />
      </Box>
      <Box sx={{ minHeight: 28, display: 'flex', justifyContent: 'center' }}>
        <StatusLine tone="error" sx={{ mt: 1.5 }}>{error}</StatusLine>
      </Box>
      <BottomSheet open={help} onClose={() => setHelp(false)} label="About your PIN">
        <Typography sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>About your PIN</Typography>
        <Typography sx={{ color: 'text.secondary', mt: 1 }}>
          Your 4-digit PIN unlocks Handicap Follower on this device. It isn’t your log-in: you always log in with a code sent to your phone or email.
        </Typography>
        <Typography sx={{ color: 'text.secondary', mt: 1 }}>
          Forgot it? Sign out, log back in with a code, and make a new PIN. After 5 wrong tries we sign you out to keep your account safe.
        </Typography>
        <Pill fullWidth sx={{ mt: 2.5 }} onClick={() => setHelp(false)}>Got it</Pill>
      </BottomSheet>
    </SettingsPage>
  );
}

export type PinStep = 'current' | 'new' | 'confirm' | 'reverify';

/**
 * Change (or create) your PIN: Confirm your PIN → Create a new PIN → Confirm
 * your new PIN. If the server wants a fresh code log-in first, a code step
 * slots in before saving. `onDone` gets a message for the toast.
 */
export function PinChangeScreen({ hasPin, initialStep, initialFirst = '', initialDigits = '', initialError = null, initialSentTo = '', demoHint = false, onClose, onCheckPin, onChangePin, onStartReverify, onVerifyReverify, onDone }: {
  /** false: there's no PIN yet, so start at "Create a PIN". */
  hasPin: boolean;
  initialStep?: PinStep;
  /** The new PIN, when a story starts on the confirm step. */
  initialFirst?: string;
  initialDigits?: string;
  initialError?: string | null;
  initialSentTo?: string;
  demoHint?: boolean;
  onClose?: () => void;
  onCheckPin?: (pin: string) => Promise<PinCheck>;
  onChangePin?: (pin: string) => Promise<Result>;
  onStartReverify?: () => Promise<{ ok: true; to: string } | { ok: false; error: string }>;
  onVerifyReverify?: (code: string) => Promise<Result>;
  onDone?: (message: string) => void;
}) {
  const [step, setStep] = useState<PinStep>(initialStep ?? (hasPin ? 'current' : 'new'));
  const [first, setFirst] = useState(initialFirst);
  const [busy, setBusy] = useState(false);
  const [carry, setCarry] = useState<string | null>(initialError); // error carried onto the next step (mismatch)
  const [sentTo, setSentTo] = useState(initialSentTo);
  const [codeError, setCodeError] = useState<string | null>(step === 'reverify' ? initialError : null);
  const [key, setKey] = useState(0);
  const doneMsg = hasPin ? 'PIN changed. Use your new PIN to unlock the app.' : 'PIN created. You’ll use it to unlock the app.';

  const move = (s: PinStep, err: string | null = null) => {
    setStep(s);
    setCarry(err);
    setKey((k) => k + 1);
  };

  const save = async (pin: string): Promise<string | null> => {
    setBusy(true);
    const r = (await onChangePin?.(pin)) ?? { ok: true };
    if (r.ok) {
      setBusy(false);
      onDone?.(doneMsg);
      return null;
    }
    if (r.reverify && onStartReverify) {
      const s = await onStartReverify();
      setBusy(false);
      if (!s.ok) return s.error;
      setSentTo(s.to);
      setCodeError(null);
      move('reverify');
      return null;
    }
    setBusy(false);
    return r.error;
  };

  if (step === 'reverify') {
    return (
      <CodeStep
        title="Confirm it’s you"
        sentTo={sentTo}
        busy={busy}
        error={codeError}
        demoHint={demoHint}
        onBack={onClose}
        onSubmit={async (code) => {
          setBusy(true);
          setCodeError(null);
          const r = (await onVerifyReverify?.(code)) ?? { ok: true };
          if (!r.ok) {
            setBusy(false);
            return setCodeError(r.error);
          }
          const e = await save(first);
          if (e) {
            setBusy(false);
            setCodeError(e);
          }
        }}
      />
    );
  }

  if (step === 'current') {
    return (
      <PinPrompt
        key={key}
        title="Confirm your PIN"
        sub="Enter the PIN you use now."
        busy={busy}
        initialDigits={initialDigits}
        initialError={carry}
        onClose={onClose}
        onNext={async (pin) => {
          setBusy(true);
          const r = (await onCheckPin?.(pin)) ?? { ok: true };
          setBusy(false);
          if (!r.ok) return r.attemptsLeft != null && !r.locked && r.attemptsLeft > 0 ? `${r.error} ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'try' : 'tries'} left.` : r.error;
          move('new');
          return null;
        }}
      />
    );
  }

  if (step === 'new') {
    return (
      <PinPrompt
        key={key}
        title={hasPin ? 'Create a new PIN' : 'Create a PIN'}
        sub="4 digits you’ll remember. Avoid 1234 or a repeated digit."
        busy={busy}
        initialDigits={key === 0 ? initialDigits : ''}
        initialError={carry}
        onClose={onClose}
        onNext={(pin) => {
          if (isWeakPin(pin)) return MESSAGES.pinWeak;
          setFirst(pin);
          move('confirm');
          return null;
        }}
      />
    );
  }

  return (
    <PinPrompt
      key={key}
      title={hasPin ? 'Confirm your new PIN' : 'Confirm your PIN'}
      sub="Enter the same 4 digits again."
      busy={busy}
      initialDigits={key === 0 ? initialDigits : ''}
      initialError={carry}
      onClose={onClose}
      onNext={async (pin) => {
        if (pin !== first) {
          setFirst('');
          move('new', 'PINs didn’t match. Try again.');
          return null;
        }
        return save(pin);
      }}
    />
  );
}
