import { useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useAutofill } from '../components/autofill';
import { AutofillHint, BackButton, ErrorLine, Field, HelpButton, Page, Pill, StatusLine, TextLink, Title } from '../components/authKit';
import { srOnly } from '../components/a11y';
import { CODE_LENGTH, RESEND_AFTER, countdownAnnouncement, formatCode, onlyDigits, useCountdown } from '../auth/format';

/** "Please enter the code sent to (•••) •••-0100" — the one-time code for log-in and sign-up. */
export function CodeScreen({
  destination,
  via = 'text',
  initialCode = '',
  initialSeconds = RESEND_AFTER,
  busy = false,
  sending = false,
  error,
  notice,
  sampleCode,
  onBack,
  onHelp,
  onResend,
  onSubmit,
  onEdit,
  stale = false,
  onStartOver,
}: {
  /** Masked phone or email, shown in the title. */
  destination: string;
  /** How the code travelled — changes the "didn't get it?" wording. */
  via?: 'text' | 'email';
  initialCode?: string;
  /** Seconds left before "Resend code" unlocks. 0 = available now. */
  initialSeconds?: number;
  /** Checking the code. */
  busy?: boolean;
  /** Sending a new code. */
  sending?: boolean;
  /** Wrong / expired code, too many tries, offline… */
  error?: string | null;
  /** e.g. "We sent a new code." */
  notice?: string | null;
  /** Demo only: tapping the field fills this. Real codes are never filled in. */
  sampleCode?: string;
  onBack?: () => void;
  onHelp?: () => void;
  onResend?: () => void;
  onSubmit?: (code: string) => void;
  /** The user changed the code (App clears a stale error). */
  onEdit?: () => void;
  /** No code is waiting (a reload, an old link): the only way on is to start again. */
  stale?: boolean;
  /** Back to "Enter your info" for a new code — a different number, or after a dead end. */
  onStartOver?: () => void;
}) {
  const [code, setCode] = useState(onlyDigits(initialCode, CODE_LENGTH));
  const [left, restart] = useCountdown(initialSeconds);
  const fill = useAutofill();
  const ready = code.length === CODE_LENGTH;
  const edit = (v: string) => {
    setCode(onlyDigits(v, CODE_LENGTH));
    onEdit?.();
  };
  const submit = () => {
    if (ready && !busy) onSubmit?.(code);
  };
  const resend = () => {
    restart();
    setCode('');
    onResend?.();
  };

  return (
    <Page
      left={<BackButton onClick={onBack} disabled={busy} />}
      right={<HelpButton onClick={onHelp} />}
      footer={
        <>
          {!stale && (
            <>
              <Typography aria-hidden variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', mb: 1.5, fontVariantNumeric: 'tabular-nums' }}>
                {left > 0 ? `You can request another code in ${left} second${left === 1 ? '' : 's'}` : 'Didn’t get it? You can request another code now.'}
              </Typography>
              <Box aria-live="polite" sx={srOnly}>{countdownAnnouncement(left)}</Box>
            </>
          )}
          {stale ? (
            <Pill fullWidth onClick={onStartOver}>Start again</Pill>
          ) : (
            <Stack direction="row" spacing={1.5}>
              <Pill tone="secondary" fullWidth disabled={left > 0 || busy} busy={sending} busyLabel="Sending a new code" onClick={resend}>Resend code</Pill>
              <Pill fullWidth disabled={!ready || sending} busy={busy} busyLabel="Checking the code" onClick={submit}>Next</Pill>
            </Stack>
          )}
        </>
      }
    >
      <Title sx={{ mt: 1, mb: 3 }}>Please enter the code sent to {destination}</Title>
      <Field
        label="Confirmation code"
        value={formatCode(code)}
        error={!!error}
        disabled={busy}
        onChange={(e) => edit(e.target.value)}
        onFocus={sampleCode ? fill(code, edit, sampleCode) : undefined}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        autoFocus
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: CODE_LENGTH + 1, 'aria-describedby': 'code-status', style: { letterSpacing: '0.08em', fontSize: 20, fontWeight: 600 } } }}
      />
      <Box id="code-status">
        <ErrorLine>{error}</ErrorLine>
        {!error && notice && <StatusLine tone="ok" live>{notice}</StatusLine>}
      </Box>
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2 }}>
        {via === 'text' ? 'Texts can take a minute. Check that the number is right, or go back and use email.' : 'Check your spam folder if it isn’t in your inbox.'}
      </Typography>
      <Stack spacing={1.5} sx={{ mt: 2, alignItems: 'flex-start' }}>
        {onStartOver && !stale && <TextLink onClick={onStartOver}>Use a different {via === 'text' ? 'number' : 'email'}</TextLink>}
        <TextLink onClick={onHelp}>Need help logging in?</TextLink>
      </Stack>
      {sampleCode && <AutofillHint>Prototype: tap the field to fill a code. Any 6 digits work, except 000000.</AutofillHint>}
    </Page>
  );
}
