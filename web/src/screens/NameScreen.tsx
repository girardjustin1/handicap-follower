import { useState } from 'react';
import Stack from '@mui/material/Stack';
import { SAMPLES, useAutofill } from '../components/autofill';
import { AutofillHint, BackButton, ErrorLine, Field, Page, Pill, Subtitle, Title } from '../components/authKit';
import { cleanName } from '../auth/format';

export interface FullName {
  first: string;
  last: string;
}

/** Sign-up step 1: first and last name (saved to Clerk and shown as the display name). */
export function NameScreen({ initial, busy = false, error, onBack, onNext }: {
  initial?: Partial<FullName>;
  busy?: boolean;
  error?: string | null;
  onBack?: () => void;
  onNext?: (name: FullName) => void;
}) {
  const [first, setFirst] = useState(initial?.first ?? '');
  const [last, setLast] = useState(initial?.last ?? '');
  const fill = useAutofill();
  const ready = first.trim().length > 0 && last.trim().length > 0;
  const submit = () => {
    if (ready && !busy) onNext?.({ first: first.trim(), last: last.trim() });
  };
  return (
    <Page
      left={<BackButton onClick={onBack} disabled={busy} />}
      footer={<Pill fullWidth disabled={!ready} busy={busy} onClick={submit}>Next</Pill>}
    >
      <Title sx={{ mt: 1 }}>What’s your name?</Title>
      <Subtitle sx={{ mb: 3 }}>This is how friends will see you.</Subtitle>
      <Stack spacing={2}>
        <Field
          label="First name"
          value={first}
          disabled={busy}
          onChange={(e) => setFirst(cleanName(e.target.value))}
          onFocus={fill(first, setFirst, SAMPLES.firstName)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          autoFocus
          slotProps={{ htmlInput: { autoComplete: 'given-name', autoCapitalize: 'words' } }}
        />
        <Field
          label="Last name"
          value={last}
          disabled={busy}
          onChange={(e) => setLast(cleanName(e.target.value))}
          onFocus={fill(last, setLast, SAMPLES.lastName)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{ htmlInput: { autoComplete: 'family-name', autoCapitalize: 'words' } }}
        />
      </Stack>
      <ErrorLine>{error}</ErrorLine>
      <AutofillHint />
    </Page>
  );
}
