import { useEffect, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import BackspaceOutlined from '@mui/icons-material/BackspaceOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import { BackButton, ErrorLine, Page, Pill, StatusLine, Subtitle, TextLink, Title } from '../components/authKit';
import { srOnly } from '../components/a11y';
import { PIN_LENGTH, isWeakPin } from '../auth/format';

// ---- the dots + keypad ------------------------------------------------------------------------

/** Four hollow circles that fill black as digits go in. `shake` plays once on mount (wrong / mismatch). */
function PinDots({ count, shake }: { count: number; shake: boolean }) {
  return (
    <Stack
      direction="row"
      spacing={2.5}
      aria-hidden
      sx={{
        justifyContent: 'center',
        my: 4,
        ...(shake && {
          animation: 'hfPinShake 0.42s ease-in-out',
          '@keyframes hfPinShake': {
            '0%, 100%': { transform: 'translateX(0)' },
            '20%, 60%': { transform: 'translateX(-10px)' },
            '40%, 80%': { transform: 'translateX(10px)' },
          },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }),
      }}
    >
      {Array.from({ length: PIN_LENGTH }, (_, i) => (
        <Box
          key={i}
          sx={(t) => ({
            width: 18,
            height: 18,
            borderRadius: 9,
            border: `2px solid ${t.palette.text.primary}`,
            bgcolor: i < count ? t.palette.text.primary : 'transparent',
            transition: 'background-color 80ms',
          })}
        />
      ))}
    </Stack>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

/** An on-screen number pad (works the same in the phone frame and on a real phone), plus hardware keys. */
function Keypad({ disabled, onDigit, onDelete }: { disabled: boolean; onDigit: (d: string) => void; onDelete: () => void }) {
  // Hardware keyboards and desktop testers: digits and Backspace work too.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (disabled || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) onDigit(e.key);
      else if (e.key === 'Backspace') onDelete();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [disabled, onDigit, onDelete]);

  return (
    <Box role="group" aria-label="Number pad" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 1, columnGap: 2, width: '100%', maxWidth: 320, mx: 'auto' }}>
      {KEYS.map((k, i) =>
        k === '' ? (
          <Box key={i} />
        ) : (
          <ButtonBase
            key={i}
            disabled={disabled}
            aria-label={k === 'del' ? 'Delete' : k}
            onClick={() => (k === 'del' ? onDelete() : onDigit(k))}
            sx={(t) => ({
              height: 68,
              borderRadius: 999,
              fontSize: 28,
              fontWeight: 600,
              color: 'text.primary',
              '&:hover': { bgcolor: t.palette.background.subtle },
              '&:active': { bgcolor: t.palette.background.subtle },
              '&.Mui-focusVisible': { outline: `2px solid ${t.palette.primary.main}` },
              '&.Mui-disabled': { color: 'text.disabled' },
            })}
          >
            {k === 'del' ? <BackspaceOutlined /> : k}
          </ButtonBase>
        ),
      )}
    </Box>
  );
}

/** Dots, a message slot, then the keypad low on the screen (thumb reach); calls `onComplete` on the 4th digit. */
function PinEntry({ initialDigits = '', shake = false, disabled = false, label, message, below, onComplete }: {
  initialDigits?: string;
  shake?: boolean;
  disabled?: boolean;
  /** For screen readers, e.g. "Create a PIN". */
  label: string;
  /** Error / spinner under the dots. */
  message?: ReactNode;
  /** Under the keypad (Forgot PIN?). */
  below?: ReactNode;
  onComplete: (pin: string) => void;
}) {
  const [digits, setDigits] = useState(initialDigits.slice(0, PIN_LENGTH));
  const add = (d: string) => {
    if (digits.length >= PIN_LENGTH) return;
    const next = digits + d;
    setDigits(next);
    if (next.length === PIN_LENGTH) onComplete(next);
  };
  return (
    <>
      <Box role="status" aria-live="polite" sx={srOnly}>{`${label}: ${digits.length} of ${PIN_LENGTH} digits entered`}</Box>
      <PinDots count={digits.length} shake={shake} />
      <Box sx={{ minHeight: 52, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{message}</Box>
      <Box sx={{ flex: 1, minHeight: 16 }} />
      <Keypad disabled={disabled || digits.length >= PIN_LENGTH} onDigit={add} onDelete={() => setDigits((x) => x.slice(0, -1))} />
      <Box sx={{ minHeight: 40, mt: 1.5, textAlign: 'center' }}>{below}</Box>
    </>
  );
}

/** Fills the page so the keypad sits low, like a phone's own lock screen. */
function PinColumn({ children }: { children: ReactNode }) {
  return <Box sx={{ minHeight: '100%', display: 'flex', flexDirection: 'column', pb: 'env(safe-area-inset-bottom)' }}>{children}</Box>;
}

// ---- create + confirm ----------------------------------------------------------------------------

/**
 * "Create a Handicap Follower PIN" → "Please confirm your PIN". Mismatch shakes,
 * says so, and starts over. The PIN goes to the server (bcrypt) only after both match.
 */
export function PinCreateScreen({ initialPhase = 'create', initialFirst = '', initialDigits = '', initialError = null, busy = false, error, reset = false, onBack, onSubmit }: {
  initialPhase?: 'create' | 'confirm';
  /** The first entry, when starting on the confirm step (stories). */
  initialFirst?: string;
  initialDigits?: string;
  /** e.g. the mismatch message (stories). */
  initialError?: string | null;
  /** Saving the PIN. */
  busy?: boolean;
  /** Server refused (weak PIN, offline…). App remounts the screen with a new key so it starts over. */
  error?: string | null;
  /** Replacing a forgotten / locked PIN (different subtitle). */
  reset?: boolean;
  onBack?: () => void;
  onSubmit?: (pin: string) => void;
}) {
  const [phase, setPhase] = useState(initialPhase);
  const [first, setFirst] = useState(initialFirst);
  const [problem, setProblem] = useState<string | null>(initialError);
  // Remount the entry (clears the dots, replays the shake) after each attempt.
  const [round, setRound] = useState(0);
  const shown = problem ?? error ?? null;

  const complete = (pin: string) => {
    if (phase === 'create') {
      if (isWeakPin(pin)) {
        setProblem('That PIN is too easy to guess. Try a different one.');
        setRound((r) => r + 1);
        return;
      }
      setFirst(pin);
      setProblem(null);
      setPhase('confirm');
      setRound((r) => r + 1);
      return;
    }
    if (pin !== first) {
      setProblem('PINs didn’t match, try again');
      setFirst('');
      setPhase('create');
      setRound((r) => r + 1);
      return;
    }
    onSubmit?.(pin);
  };

  const confirm = phase === 'confirm';
  return (
    <Page left={confirm ? <BackButton disabled={busy} onClick={() => { setPhase('create'); setFirst(''); setProblem(null); setRound((r) => r + 1); }} /> : onBack && <BackButton onClick={onBack} />}>
      <PinColumn>
      <Title sx={{ mt: 1, textAlign: 'center' }}>{confirm ? 'Please confirm your PIN' : reset ? 'Create a new PIN' : 'Create a Handicap Follower PIN'}</Title>
      <Subtitle sx={{ textAlign: 'center' }}>
        {confirm ? 'Enter the same 4 digits again.' : 'You’ll use this to unlock the app on this device.'}
      </Subtitle>
      <PinEntry
        key={`${phase}-${round}`}
        label={confirm ? 'Confirm your PIN' : 'Create a PIN'}
        initialDigits={round === 0 ? initialDigits : ''}
        shake={!!shown && round > 0}
        disabled={busy}
        message={busy ? <CircularProgress size={22} aria-label="Saving your PIN" /> : <ErrorLine sx={{ mt: 0 }}>{shown}</ErrorLine>}
        onComplete={complete}
      />
      </PinColumn>
    </Page>
  );
}

// ---- unlock --------------------------------------------------------------------------------------

/**
 * "Enter your PIN" before any content: on every app open with a saved session,
 * after 5+ minutes in the background, and once after a code log-in on a new device.
 */
export function PinUnlockScreen({ who, initialDigits = '', busy = false, error, attemptsLeft, locked = false, attempt = 0, demoHint = false, onSubmit, onForgot, onLoginAgain }: {
  /** "@jordan" — whose account this is. */
  who?: string;
  initialDigits?: string;
  busy?: boolean;
  /** Wrong PIN, offline… */
  error?: string | null;
  /** After a wrong PIN: tries left before the PIN locks. */
  attemptsLeft?: number;
  /** Too many wrong PINs: you've been logged out; log in with a code to set a new PIN. */
  locked?: boolean;
  /** Bumped by App after each wrong try, so the dots clear and shake. */
  attempt?: number;
  /** Prototype: explain that any PIN works. */
  demoHint?: boolean;
  onSubmit?: (pin: string) => void;
  onForgot?: () => void;
  onLoginAgain?: () => void;
}) {
  if (locked) {
    return (
      <Page footer={<Pill fullWidth onClick={onLoginAgain}>Log in with a code</Pill>}>
        <Box aria-hidden sx={{ width: 64, height: 64, borderRadius: 32, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', mt: 3, mb: 3 }}>
          <LockOutlined sx={{ fontSize: 32 }} />
        </Box>
        <Title>Too many wrong PINs</Title>
        <Subtitle>To keep your account safe, we logged you out. Log in with a code sent to your phone or email, then set a new PIN.</Subtitle>
      </Page>
    );
  }
  const wrong = error && attemptsLeft != null;
  return (
    <Page>
      <PinColumn>
        <Title sx={{ mt: 1, textAlign: 'center' }}>Enter your PIN</Title>
        <Subtitle sx={{ textAlign: 'center' }}>{who ? `Unlock Handicap Follower for ${who}.` : 'Unlock Handicap Follower on this device.'}</Subtitle>
        <PinEntry
          key={attempt}
          label="Enter your PIN"
          initialDigits={attempt === 0 ? initialDigits : ''}
          shake={!!error && attempt > 0}
          disabled={busy}
          onComplete={(pin) => onSubmit?.(pin)}
          message={
            busy ? (
              <CircularProgress size={22} aria-label="Checking your PIN" />
            ) : wrong ? (
              <ErrorLine sx={{ mt: 0 }}>
                {error} {attemptsLeft === 1 ? '1 try left before you’ll need to log in again.' : `${attemptsLeft} tries left.`}
              </ErrorLine>
            ) : (
              <ErrorLine sx={{ mt: 0 }}>{error}</ErrorLine>
            )
          }
          below={
            <>
              <TextLink onClick={onForgot} disabled={busy}>Forgot PIN?</TextLink>
              {demoHint && (
                <StatusLine tone="info" sx={{ justifyContent: 'center', mt: 1 }}>
                  Prototype: any PIN works here except 0000, which shows a wrong PIN.
                </StatusLine>
              )}
            </>
          }
        />
      </PinColumn>
    </Page>
  );
}
