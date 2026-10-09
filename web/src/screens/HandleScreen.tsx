import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { SAMPLES, useAutofill } from '../components/autofill';
import { AutofillHint, BackButton, ErrorLine, Field, Page, Pill, StatusLine, Subtitle, Title } from '../components/authKit';
import { HANDLE_MAX, HANDLE_MIN, handleProblem, handleSuggestions, normalizeHandle, type HandleCheck } from '../auth/format';

/** How long to wait after the last keystroke before asking the server. */
export const HANDLE_DEBOUNCE_MS = 300;

type Status = { h: string; s: 'checking' | HandleCheck };

/**
 * Sign-up step 3: pick a unique @handle. Typing is normalized to the rules as
 * you go; availability is checked live (debounced) and the answer is spelled out
 * with an icon and words, never color alone. Taken → a few suggestions.
 */
export function HandleScreen({ initialHandle = '', check, firstName = '', lastName = '', busy = false, error, onBack, onNext, onEdit }: {
  initialHandle?: string;
  /** Is this (well-formed) handle free? Supabase `handle_available` in the app; a fake in the demo. */
  check: (handle: string) => Promise<HandleCheck>;
  /** Used for suggestions when a handle is taken. */
  firstName?: string;
  lastName?: string;
  /** Creating the account / saving the profile. */
  busy?: boolean;
  /** e.g. "Someone just took @jordan. Pick another." */
  error?: string | null;
  onBack?: () => void;
  onNext?: (handle: string) => void;
  onEdit?: () => void;
}) {
  const [handle, setHandle] = useState(normalizeHandle(initialHandle));
  const [status, setStatus] = useState<Status | null>(null);
  const fill = useAutofill();
  const problem = handleProblem(handle);

  useEffect(() => {
    if (problem) return;
    let live = true;
    const t = setTimeout(() => {
      setStatus({ h: handle, s: 'checking' });
      check(handle)
        .then((s) => live && setStatus({ h: handle, s }))
        .catch(() => live && setStatus({ h: handle, s: 'error' }));
    }, HANDLE_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [handle, problem, check]);

  // Only trust an answer about what's in the box right now.
  const s = !problem && status?.h === handle ? status.s : problem ? null : 'checking';
  const suggestions = useMemo(() => (s === 'taken' ? handleSuggestions(handle, firstName, lastName, handle.length) : []), [s, handle, firstName, lastName]);
  // "Couldn't check" still lets you continue: the server checks again when the profile is saved.
  const ready = !problem && (s === 'available' || s === 'error');
  const edit = (v: string) => {
    setHandle(normalizeHandle(v));
    onEdit?.();
  };
  const submit = () => {
    if (ready && !busy) onNext?.(handle);
  };

  let line = null;
  if (problem === 'empty') line = <StatusLine tone="info">{HANDLE_MIN}–{HANDLE_MAX} characters: letters, numbers and underscores. Starts with a letter.</StatusLine>;
  else if (problem === 'start') line = <StatusLine tone="error" live>Start with a letter.</StatusLine>;
  else if (problem === 'short') line = <StatusLine tone="info">At least {HANDLE_MIN} characters.</StatusLine>;
  else if (s === 'checking') {
    line = (
      <Stack direction="row" spacing={0.75} role="status" sx={{ alignItems: 'center', mt: 1.25 }}>
        <CircularProgress size={14} aria-hidden />
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>Checking @{handle}…</Typography>
      </Stack>
    );
  } else if (s === 'available') line = <StatusLine tone="ok" live>@{handle} is available</StatusLine>;
  // A save error ("someone just took it") already says it; don't say it twice.
  else if (s === 'taken') line = error ? null : <StatusLine tone="error" live>@{handle} is taken</StatusLine>;
  else if (s === 'error') line = <StatusLine tone="info" live>Couldn’t check right now. You can still continue; we’ll check again.</StatusLine>;

  return (
    <Page
      left={<BackButton onClick={onBack} disabled={busy} />}
      footer={<Pill fullWidth disabled={!ready} busy={busy} busyLabel="Saving" onClick={submit}>Next</Pill>}
    >
      <Title sx={{ mt: 1 }}>Choose your @handle</Title>
      <Subtitle sx={{ mb: 3 }}>It’s how people find and mention you. You can’t share one with anyone else.</Subtitle>
      <Field
        label="Handle"
        value={handle}
        disabled={busy}
        error={problem === 'start' || s === 'taken' || !!error}
        onChange={(e) => edit(e.target.value)}
        onFocus={fill(handle, edit, SAMPLES.handle)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        autoFocus
        slotProps={{
          input: { startAdornment: <InputAdornment position="start"><Typography sx={{ fontWeight: 700, color: 'text.primary', fontSize: 17 }}>@</Typography></InputAdornment> },
          htmlInput: { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, autoComplete: 'username', maxLength: HANDLE_MAX, 'aria-describedby': 'handle-status' },
        }}
      />
      <Box id="handle-status">{line}</Box>
      {suggestions.length > 0 && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>Try one of these:</Typography>
          <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
            {suggestions.map((x) => (
              <ButtonBase
                key={x}
                onClick={() => edit(x)}
                aria-label={`Use @${x}`}
                sx={(t) => ({ px: 1.5, height: 36, borderRadius: 999, bgcolor: 'background.subtle', fontWeight: 700, fontSize: 15, '&.Mui-focusVisible': { outline: `2px solid ${t.palette.primary.main}` } })}
              >
                @{x}
              </ButtonBase>
            ))}
          </Stack>
        </Box>
      )}
      <ErrorLine>{error}</ErrorLine>
      {/* Clerk's bot protection mounts its challenge here when the account is created. */}
      <Box id="clerk-captcha" sx={{ mt: 2 }} />
      <AutofillHint>Prototype: tap the field to fill it in. @nick and @kostos are taken.</AutofillHint>
    </Page>
  );
}
