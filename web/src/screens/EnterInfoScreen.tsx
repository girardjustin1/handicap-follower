import { useState } from 'react';
import Box from '@mui/material/Box';
import InputAdornment from '@mui/material/InputAdornment';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { SAMPLES, useAutofill } from '../components/autofill';
import { AutofillHint, BackButton, ErrorLine, Field, Page, Pill, StatusLine, TextLink, Title } from '../components/authKit';
import { formatPhone, isEmail, isPhone, phoneDigits, type Identifier, type InfoMode } from '../auth/format';

/**
 * One entry for everyone: a phone number (or email). The app then asks Clerk
 * whether that account exists — returning users get a code, new ones sign up.
 */
export function EnterInfoScreen({ initialMode = 'phone', initialValue = '', initialTouched = false, busy = false, error, notice, onBack, onHelp, onTerms, onNext, onEdit }: {
  initialMode?: InfoMode;
  /** Phone digits (no formatting) or an email address. */
  initialValue?: string;
  /** Show "doesn't look right" hints straight away (stories). */
  initialTouched?: boolean;
  /** Looking up the account / sending the code. */
  busy?: boolean;
  error?: string | null;
  /** An explanation carried over from elsewhere, e.g. "You were logged out after too many PIN tries." */
  notice?: string | null;
  onBack?: () => void;
  onHelp?: () => void;
  onTerms?: () => void;
  onNext?: (id: Identifier) => void;
  /** The user changed the field (App clears a stale error). */
  onEdit?: () => void;
}) {
  const [mode, setMode] = useState<InfoMode>(initialMode);
  const [value, setValue] = useState(initialValue);
  const [touched, setTouched] = useState(initialTouched);
  const fill = useAutofill();
  const phone = mode === 'phone';
  const ready = phone ? isPhone(value) : isEmail(value);
  const edit = (v: string) => {
    setValue(phone ? phoneDigits(v) : v.replace(/\s/g, ''));
    onEdit?.();
  };
  const flip = () => {
    setMode(phone ? 'email' : 'phone');
    setValue('');
    setTouched(false);
    onEdit?.();
  };
  const submit = () => {
    setTouched(true);
    if (ready && !busy) onNext?.({ kind: mode, value: phone ? value : value.trim().toLowerCase() });
  };
  // Only nag once there's something to judge: a full-length phone number, or an email after leaving the field.
  const hint = !ready && value && (phone ? value.length === 10 : touched)
    ? phone ? 'That doesn’t look like a US mobile number. Check the area code.' : 'That email doesn’t look right. Check for typos.'
    : null;

  return (
    <Page
      left={onBack && <BackButton onClick={onBack} disabled={busy} />}
      footer={
        <>
          <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mb: 2, lineHeight: 1.5 }}>
            By tapping Next, you agree to the ROAR{' '}
            <Link component="button" type="button" onClick={onTerms} sx={{ fontSize: 'inherit', verticalAlign: 'baseline', color: 'text.primary', textDecorationColor: 'currentColor' }}>Terms</Link> and{' '}
            <Link component="button" type="button" onClick={onTerms} sx={{ fontSize: 'inherit', verticalAlign: 'baseline', color: 'text.primary', textDecorationColor: 'currentColor' }}>Privacy Policy</Link>
            .{phone && ' We’ll text you a one-time code. Message and data rates may apply.'}
          </Typography>
          <Stack direction="row" spacing={1.5}>
            <Pill tone="secondary" fullWidth onClick={flip} disabled={busy}>{phone ? 'Use email' : 'Use phone'}</Pill>
            <Pill fullWidth disabled={!ready} busy={busy} busyLabel="Checking" onClick={submit}>Next</Pill>
          </Stack>
        </>
      }
    >
      <Title sx={{ mt: 1, mb: 3 }}>Enter your info to log in or create an account</Title>
      {notice && <StatusLine tone="info" sx={{ mt: 0, mb: 2.5 }}>{notice}</StatusLine>}
      {phone ? (
        <Field
          key="phone"
          label="Phone number"
          type="tel"
          value={formatPhone(value)}
          disabled={busy}
          error={!!hint || !!error}
          onChange={(e) => edit(e.target.value)}
          onFocus={fill(value, setValue, SAMPLES.phone)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{
            input: { startAdornment: <InputAdornment position="start"><Typography sx={{ fontWeight: 700, color: 'text.primary' }}>+1</Typography></InputAdornment> },
            htmlInput: { inputMode: 'tel', autoComplete: 'tel-national', 'aria-describedby': 'info-hint' },
          }}
        />
      ) : (
        <Field
          key="email"
          label="Email"
          type="email"
          value={value}
          disabled={busy}
          error={!!hint || !!error}
          onChange={(e) => edit(e.target.value)}
          onBlur={() => setTouched(true)}
          onFocus={fill(value, setValue, SAMPLES.email)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{ htmlInput: { autoComplete: 'email', inputMode: 'email', autoCapitalize: 'none', spellCheck: false, 'aria-describedby': 'info-hint' } }}
        />
      )}
      <Box id="info-hint">
        {hint && <StatusLine tone="error">{hint}</StatusLine>}
        <ErrorLine>{error}</ErrorLine>
      </Box>
      {/* Clerk's bot protection mounts its challenge here: a new number starts the sign-up on Next. */}
      <Box id="clerk-captcha" sx={{ mt: 2 }} />
      <Box sx={{ mt: 2 }}><TextLink onClick={onHelp}>Need help logging in?</TextLink></Box>
      <AutofillHint />
    </Page>
  );
}
