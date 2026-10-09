import { useState } from 'react';
import Box from '@mui/material/Box';
import CakeOutlined from '@mui/icons-material/CakeOutlined';
import { SAMPLES, useAutofill } from '../components/autofill';
import { AutofillHint, BackButton, Field, Page, Pill, StatusLine, Subtitle, Title } from '../components/authKit';
import { MIN_AGE, checkBirthday, formatBirthday, localToday, onlyDigits, type Ymd } from '../auth/format';

/**
 * Sign-up step 2: the 21+ gate. One masked MM/DD/YYYY field on the numeric
 * keypad. Age is worked out in the user's own time zone; nothing is created in
 * Clerk or Supabase before this passes.
 */
export function BirthdayScreen({ initialDigits = '', today, onBack, onNext, onTooYoung }: {
  /** MMDDYYYY digits (stories). */
  initialDigits?: string;
  /** Fixed "today" for stories and tests. Defaults to the device's local date. */
  today?: Ymd;
  onBack?: () => void;
  /** 21 or older. */
  onNext?: (birth: Ymd) => void;
  /** A real date, but under 21. */
  onTooYoung?: () => void;
}) {
  const [digits, setDigits] = useState(onlyDigits(initialDigits, 8));
  const fill = useAutofill();
  const check = checkBirthday(digits, today ?? localToday());
  const submit = () => {
    if (!check.ok) return;
    if (check.age >= MIN_AGE) onNext?.(check.birth);
    else onTooYoung?.();
  };
  const problem = !check.ok && check.reason !== 'incomplete'
    ? check.reason === 'future' ? 'That date hasn’t happened yet.' : 'That isn’t a real date. Use MM/DD/YYYY.'
    : null;

  return (
    <Page left={<BackButton onClick={onBack} />} footer={<Pill fullWidth disabled={!check.ok} onClick={submit}>Next</Pill>}>
      <Title sx={{ mt: 1 }}>When’s your birthday?</Title>
      <Subtitle sx={{ mb: 3 }}>You need to be {MIN_AGE} or older to use Handicap Follower. We keep your birthday private.</Subtitle>
      <Field
        label="Birthday"
        placeholder="MM/DD/YYYY"
        value={formatBirthday(digits)}
        error={!!problem}
        onChange={(e) => setDigits(onlyDigits(e.target.value, 8))}
        onFocus={fill(digits, setDigits, SAMPLES.birthday)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        autoFocus
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { inputMode: 'numeric', autoComplete: 'bday', maxLength: 10, 'aria-describedby': 'birthday-hint', style: { letterSpacing: '0.04em', fontSize: 20, fontWeight: 600 } } }}
      />
      <Box id="birthday-hint">
        {problem ? <StatusLine tone="error" live>{problem}</StatusLine> : <StatusLine tone="info">Month, day, then the 4-digit year.</StatusLine>}
      </Box>
      <AutofillHint />
    </Page>
  );
}

/** The kind stop for under-21s. No account has been made at this point. */
export function AgeStopScreen({ onBack, onSignOut }: {
  onBack?: () => void;
  /** Shown instead of Back when someone is already logged in (an older account finishing its profile). */
  onSignOut?: () => void;
}) {
  return (
    <Page
      left={onSignOut ? undefined : <BackButton onClick={onBack} />}
      footer={onSignOut ? <Pill fullWidth onClick={onSignOut}>Log out</Pill> : <Pill tone="secondary" fullWidth onClick={onBack}>Back</Pill>}
    >
      <Box aria-hidden sx={{ width: 64, height: 64, borderRadius: 32, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', mt: 3, mb: 3 }}>
        <CakeOutlined sx={{ fontSize: 32 }} />
      </Box>
      <Title>You need to be {MIN_AGE} or older to use Handicap Follower</Title>
      <Subtitle>
        {onSignOut
          ? 'Thanks for your interest. We haven’t saved your birthday, and you can’t use the app with this account yet.'
          : 'Thanks for your interest. We haven’t created an account or saved anything you entered.'}
      </Subtitle>
    </Page>
  );
}
