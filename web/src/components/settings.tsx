/**
 * Building blocks for the Account & settings screens, in the login concept's
 * visual language: white, huge tight bold titles, 54px pills (ink-black primary
 * that flips in dark mode, grey secondary), round grey icon buttons, and rows
 * with a line icon, a label and a chevron.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button, { type ButtonProps } from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField, { type TextFieldProps } from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, type SxProps, type Theme } from '@mui/material/styles';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import BackspaceOutlined from '@mui/icons-material/BackspaceOutlined';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import ErrorRounded from '@mui/icons-material/ErrorRounded';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';

const sxList = (sx: SxProps<Theme> | undefined) => (Array.isArray(sx) ? sx : [sx]);

export const srOnly = {
  position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
} as const;

// ---- page --------------------------------------------------------------------------------------

/** Header (round buttons, optional centered title; none when all three are empty) + scrolling body + optional pinned footer. */
export function SettingsPage({ left, right, title, children, footer }: {
  left?: ReactNode;
  right?: ReactNode;
  /** Small centered title in the header ("Personal information"). */
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.default', position: 'relative' }}>
      {(left || right || title) && (
        <Box sx={{ display: 'grid', gridTemplateColumns: '48px 1fr 48px', alignItems: 'center', px: 1.5, minHeight: 60, flexShrink: 0 }}>
          <Box>{left}</Box>
          <Typography component="h1" noWrap sx={{ textAlign: 'center', fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
            {title}
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>{right}</Box>
        </Box>
      )}
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', px: 2.5, pb: 3, '&::-webkit-scrollbar': { display: 'none' } }}>
        {children}
      </Box>
      {footer && <Box sx={{ flexShrink: 0, px: 2.5, pt: 1.5, pb: 'calc(24px + env(safe-area-inset-bottom))' }}>{footer}</Box>}
    </Box>
  );
}

/** 40px round grey icon button (close, back, share, help). */
export function RoundButton({ label, onClick, disabled, children }: { label: string; onClick?: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <IconButton
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      sx={(t) => ({ width: 40, height: 40, bgcolor: `${t.palette.background.subtle} !important`, color: 'text.primary', '&:hover': { bgcolor: `${alpha(t.palette.text.primary, 0.1)} !important` } })}
    >
      {children}
    </IconButton>
  );
}
export const CloseButton = ({ onClick, label = 'Close' }: { onClick?: () => void; label?: string }) => (
  <RoundButton label={label} onClick={onClick}><CloseRounded /></RoundButton>
);
export const BackButton = ({ onClick, disabled }: { onClick?: () => void; disabled?: boolean }) => (
  <RoundButton label="Back" onClick={onClick} disabled={disabled}><ArrowBackRounded /></RoundButton>
);
export const HelpButton = ({ onClick }: { onClick?: () => void }) => (
  <RoundButton label="Help" onClick={onClick}><HelpOutlineRounded /></RoundButton>
);

/** The one big h1 on a page (when the header has no title). */
export function BigTitle({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return (
    <Typography component="h1" sx={[{ fontSize: 32, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em', overflowWrap: 'anywhere' }, ...sxList(sx)]}>
      {children}
    </Typography>
  );
}

/** "Personal" + one grey line. */
export function SectionHeader({ title, sub, sx }: { title: string; sub?: ReactNode; sx?: SxProps<Theme> }) {
  return (
    <Box sx={[{ mt: 1, mb: 1 }, ...sxList(sx)]}>
      <Typography component="h2" sx={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.025em', lineHeight: 1.2 }}>{title}</Typography>
      {sub && <Typography sx={{ color: 'text.secondary', fontSize: 15, lineHeight: 1.45, mt: 0.5 }}>{sub}</Typography>}
    </Box>
  );
}

export const SectionDivider = () => <Divider sx={{ my: 2.5, mx: -2.5 }} />;

// ---- rows ----------------------------------------------------------------------------------------

/**
 * A settings row: line icon · label (+ sub) · value / control · chevron.
 * A button when `onClick` is set; plain otherwise.
 */
export function SettingsRow({ icon, label, sub, value, end, chevron, onClick, disabled, bold = false, tone, sx }: {
  icon?: ReactNode;
  label: ReactNode;
  sub?: ReactNode;
  /** Grey text on the right ("On", "jordan@example.com"). */
  value?: ReactNode;
  /** A control on the right (a pill, a switch). */
  end?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  /** Big bold label (Security rows, Cash App style). */
  bold?: boolean;
  tone?: 'danger';
  sx?: SxProps<Theme>;
}) {
  const body = (
    <>
      {icon && <Box aria-hidden sx={{ display: 'flex', color: tone === 'danger' ? 'error.main' : 'text.primary', '& svg': { fontSize: 26 } }}>{icon}</Box>}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: bold ? 17 : 16, fontWeight: bold ? 800 : 600, letterSpacing: bold ? '-0.01em' : 0, color: tone === 'danger' ? 'error.main' : 'text.primary', overflowWrap: 'anywhere' }}>
          {label}
        </Typography>
        {sub && <Typography component="div" variant="body2" sx={{ color: 'text.secondary', mt: 0.25, lineHeight: 1.4 }}>{sub}</Typography>}
      </Box>
      {value != null && (
        <Typography component="div" sx={{ color: 'text.secondary', fontSize: 15, textAlign: 'right', maxWidth: '55%', overflowWrap: 'anywhere' }}>
          {value}
        </Typography>
      )}
      {end}
      {chevron && <ChevronRightRounded aria-hidden sx={{ color: 'text.secondary', ml: -0.5 }} />}
    </>
  );
  const base = { width: 'calc(100% + 24px)', mx: -1.5, px: 1.5, py: 1.5, gap: 1.75, borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'flex-start', textAlign: 'left', minHeight: 56 } as const;
  if (!onClick) return <Box sx={[base, ...sxList(sx)]}>{body}</Box>;
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      sx={[
        (t) => ({ ...base, '&:hover': { bgcolor: t.palette.background.subtle }, '&.Mui-focusVisible': { outline: `2px solid ${t.palette.primary.main}` }, '&.Mui-disabled': { opacity: 0.5 } }),
        ...sxList(sx),
      ]}
    >
      {body}
    </ButtonBase>
  );
}

/** A row with an on/off switch; the whole row toggles it. */
export function ToggleRow({ icon, label, sub, checked, busy, disabled, onChange }: {
  icon?: ReactNode;
  label: string;
  sub?: ReactNode;
  checked: boolean;
  busy?: boolean;
  disabled?: boolean;
  onChange?: (on: boolean) => void;
}) {
  return (
    <SettingsRow
      icon={icon}
      label={label}
      sub={sub}
      onClick={disabled || busy ? undefined : () => onChange?.(!checked)}
      end={
        busy ? (
          <CircularProgress size={22} aria-label="Saving" />
        ) : (
          <Switch checked={checked} disabled={disabled} tabIndex={-1} slotProps={{ input: { 'aria-label': label } }} sx={{ pointerEvents: 'none' }} />
        )
      }
    />
  );
}

// ---- pills -----------------------------------------------------------------------------------

type Tone = 'primary' | 'secondary' | 'danger';

/** 54px pill. Primary is ink-black (text.primary on background.default) so dark mode flips it. */
export function Pill({ tone = 'primary', busy = false, busyLabel = 'Working', size = 'large', sx, children, disabled, ...rest }: ButtonProps & {
  tone?: Tone;
  busy?: boolean;
  busyLabel?: string;
  size?: 'large' | 'small';
}) {
  const toneSx = (t: Theme) => {
    if (tone === 'primary') {
      return {
        bgcolor: t.palette.text.primary,
        color: t.palette.background.default,
        '&:hover': { bgcolor: alpha(t.palette.text.primary, 0.84) },
        '&.Mui-disabled': { bgcolor: t.palette.background.subtle, color: t.palette.text.disabled },
      };
    }
    return {
      bgcolor: t.palette.background.subtle,
      color: tone === 'danger' ? t.palette.error.main : t.palette.text.primary,
      '&:hover': { bgcolor: alpha(t.palette.text.primary, 0.1) },
      '&.Mui-disabled': { bgcolor: t.palette.background.subtle, color: t.palette.text.disabled },
    };
  };
  const dims = size === 'small' ? { height: 36, fontSize: 14, px: 1.75 } : { height: 54, fontSize: 16, px: 2.5 };
  return (
    <Button
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
      sx={[(t) => ({ ...dims, borderRadius: 999, fontWeight: 700, whiteSpace: 'nowrap', minWidth: 0, textTransform: 'none', ...toneSx(t) }), ...sxList(sx)]}
    >
      {busy ? <CircularProgress size={size === 'small' ? 16 : 22} color="inherit" aria-label={busyLabel} /> : children}
    </Button>
  );
}

// ---- status ------------------------------------------------------------------------------------

/** Icon AND text, so meaning never rides on color alone. */
export function StatusLine({ tone, children, sx }: { tone: 'ok' | 'error' | 'info'; children?: ReactNode; sx?: SxProps<Theme> }) {
  if (!children) return null;
  const Icon = tone === 'ok' ? CheckCircleRounded : tone === 'error' ? ErrorRounded : InfoOutlined;
  const color = tone === 'ok' ? 'tail.main' : tone === 'error' ? 'error.main' : 'text.secondary';
  return (
    <Stack direction="row" spacing={0.75} role={tone === 'error' ? 'alert' : 'status'} sx={[{ alignItems: 'flex-start', mt: 1.25 }, ...sxList(sx)]}>
      <Icon aria-hidden sx={{ fontSize: 18, mt: '2px', color }} />
      <Typography variant="body2" sx={{ color: tone === 'info' ? 'text.secondary' : 'text.primary', fontWeight: tone === 'info' ? 400 : 600 }}>
        {children}
      </Typography>
    </Stack>
  );
}

/** Loading / failed placeholder for a whole settings page. */
export function PageState({ status, error, onRetry }: { status: 'loading' | 'error'; error?: string; onRetry?: () => void }) {
  if (status === 'loading') {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 10 }}>
        <CircularProgress aria-label="Loading your account" />
      </Box>
    );
  }
  return (
    <Box sx={{ py: 6 }}>
      <StatusLine tone="error">{error || 'Couldn’t load your account.'}</StatusLine>
      {onRetry && (
        <Pill tone="secondary" size="small" sx={{ mt: 2 }} onClick={onRetry}>
          Try again
        </Pill>
      )}
    </Box>
  );
}

// ---- avatar ----------------------------------------------------------------------------------------

/** Big avatar (photo or initials) with a camera badge that picks a new photo. */
export function BigAvatar({ photoUrl, initials, busy, onPick }: { photoUrl: string | null; initials: string; busy?: boolean; onPick?: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Box sx={{ position: 'relative', width: 112, height: 112, mx: 'auto' }}>
      <Avatar src={photoUrl ?? undefined} alt="" sx={{ width: 112, height: 112, fontSize: 40, fontWeight: 800, bgcolor: 'primary.main', color: '#fff' }}>
        {initials}
      </Avatar>
      {busy && (
        <Box sx={{ position: 'absolute', inset: 0, borderRadius: '50%', bgcolor: 'rgba(14,18,32,0.4)', display: 'grid', placeItems: 'center' }}>
          <CircularProgress size={28} sx={{ color: '#fff' }} aria-label="Uploading photo" />
        </Box>
      )}
      {onPick && (
        <>
          <IconButton
            aria-label={photoUrl ? 'Change photo' : 'Add a photo'}
            onClick={() => input.current?.click()}
            disabled={busy}
            sx={(t) => ({
              position: 'absolute', right: -2, bottom: -2, width: 38, height: 38,
              bgcolor: `${t.palette.background.subtle} !important`, color: 'text.primary',
              border: `3px solid ${t.palette.background.default}`,
            })}
          >
            <PhotoCameraRounded sx={{ fontSize: 18 }} />
          </IconButton>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            data-testid="photo-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(f);
              e.target.value = '';
            }}
          />
        </>
      )}
    </Box>
  );
}

// ---- fields -----------------------------------------------------------------------------------------

/** 56px outlined input, 8px radius, light border (same as the login screens). */
export function Field({ sx, ...rest }: TextFieldProps) {
  return (
    <TextField
      fullWidth
      {...rest}
      sx={[
        (t) => ({
          '& .MuiOutlinedInput-root': { borderRadius: '8px', minHeight: 56, fontSize: 17 },
          '& .MuiOutlinedInput-root:not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline': { borderColor: alpha(t.palette.text.primary, 0.18) },
        }),
        ...sxList(sx),
      ]}
    />
  );
}

/** 6-digit code box: big, spaced digits, numeric keyboard, one-time-code autofill. */
export function CodeField({ value, onChange, error, disabled, autoFocus = true }: {
  value: string;
  onChange: (digits: string) => void;
  error?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <InputBase
      value={value.length > 3 ? `${value.slice(0, 3)}-${value.slice(3)}` : value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      disabled={disabled}
      autoFocus={autoFocus}
      placeholder="000-000"
      inputProps={{ inputMode: 'numeric', autoComplete: 'one-time-code', 'aria-label': '6-digit code', 'aria-invalid': error || undefined }}
      sx={(t) => ({
        width: '100%', mt: 3, px: 2, height: 64, borderRadius: '12px', fontSize: 30, fontWeight: 700, letterSpacing: '0.18em',
        border: `2px solid ${error ? t.palette.error.main : alpha(t.palette.text.primary, 0.18)}`,
        '&.Mui-focused': { borderColor: error ? t.palette.error.main : t.palette.text.primary },
        '& input::placeholder': { color: t.palette.text.disabled, opacity: 1 },
      })}
    />
  );
}

// ---- PIN ---------------------------------------------------------------------------------------------

export const PIN_LENGTH = 4;

/** Four hollow circles that fill as digits go in. `shake` plays once on mount. */
export function PinDots({ count, shake }: { count: number; shake?: boolean }) {
  return (
    <Stack
      direction="row"
      spacing={2.5}
      aria-hidden
      sx={{
        justifyContent: 'center',
        my: 4,
        ...(shake && {
          animation: 'hfSettingsPinShake 0.42s ease-in-out',
          '@keyframes hfSettingsPinShake': {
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
          sx={(t) => ({ width: 18, height: 18, borderRadius: 9, border: `2px solid ${t.palette.text.primary}`, bgcolor: i < count ? t.palette.text.primary : 'transparent', transition: 'background-color 80ms' })}
        />
      ))}
    </Stack>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

/** On-screen number pad, plus hardware digits / Backspace. */
export function Keypad({ disabled, onDigit, onDelete }: { disabled?: boolean; onDigit: (d: string) => void; onDelete: () => void }) {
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
    <Box role="group" aria-label="Number pad" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', rowGap: 0.5, columnGap: 2, maxWidth: 300, mx: 'auto' }}>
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
              height: 60, borderRadius: 999, fontSize: 28, fontWeight: 600, color: 'text.primary',
              '&:hover, &:active': { bgcolor: t.palette.background.subtle },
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

/** Dots + keypad, holding the digits; `digits`/`onChange` let the parent read them for a Next pill. */
export function PinPad({ label, digits, onChange, shake, disabled }: { label: string; digits: string; onChange: (d: string) => void; shake?: boolean; disabled?: boolean }) {
  return (
    <>
      <Box role="status" aria-live="polite" sx={srOnly}>{`${label}: ${digits.length} of ${PIN_LENGTH} digits entered`}</Box>
      <PinDots count={digits.length} shake={shake} />
      <Keypad
        disabled={disabled}
        onDigit={(d) => digits.length < PIN_LENGTH && onChange(digits + d)}
        onDelete={() => onChange(digits.slice(0, -1))}
      />
    </>
  );
}

/** Hook-free helper for "busy" async handlers in screens. */
export function useBusy() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async <T,>(key: string, f: () => Promise<T>): Promise<T> => {
    setBusy(key);
    try {
      return await f();
    } finally {
      setBusy(null);
    }
  };
  return [busy, run] as const;
}

// ---- sheets & steps ------------------------------------------------------------------------------

/** A bottom sheet inside the phone (confirmations, help). */
export function BottomSheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <>
      <Box onClick={onClose} sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(14,18,32,0.45)', zIndex: 40 }} />
      <Box
        role="dialog"
        aria-modal="true"
        aria-label={label}
        // Never taller than the screen it covers (between the top bar and the nav): a sheet with
        // long content scrolls its own middle (see `SheetBody`) instead of pushing its top off-screen.
        sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 41, maxHeight: 'calc(100% - 12px)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', bgcolor: 'background.default', borderRadius: '24px 24px 0 0', px: 2.5, pt: 1.25, pb: 'calc(20px + env(safe-area-inset-bottom))', '& > *': { flexShrink: 0 } }}
      >
        <Box sx={{ width: 40, height: 5, borderRadius: 3, bgcolor: 'divider', mx: 'auto', mb: 2 }} />
        {children}
      </Box>
    </>
  );
}

/** The scrolling middle of a BottomSheet: takes what height is left between its header and footer. */
export function SheetBody({ children }: { children: ReactNode }) {
  return <Box sx={{ flex: '1 1 auto !important', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', mx: -2.5, px: 2.5, WebkitOverflowScrolling: 'touch' }}>{children}</Box>;
}

/** "Remove (201) 555-0188?" with a red confirm and Cancel. */
export function ConfirmSheet({ open, title, body, confirm, busy, error, onConfirm, onClose }: {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirm: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet open={open} onClose={busy ? () => {} : onClose} label={title}>
      <Typography sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</Typography>
      {body && <Typography sx={{ color: 'text.secondary', mt: 0.75 }}>{body}</Typography>}
      <StatusLine tone="error">{error}</StatusLine>
      <Stack spacing={1} sx={{ mt: 2.5 }}>
        <Pill tone="danger" fullWidth busy={busy} busyLabel={confirm} onClick={onConfirm}>{confirm}</Pill>
        <Pill tone="secondary" fullWidth disabled={busy} onClick={onClose} sx={{ bgcolor: 'transparent !important' }}>Cancel</Pill>
      </Stack>
    </BottomSheet>
  );
}

/**
 * A full "enter the code" step: verifying a new phone/email, or confirming it's
 * you before a sensitive change. Next is enabled at 6 digits.
 */
export function CodeStep({ title, sentTo, busy, error, notice, demoHint, initialCode = '', onBack, onSubmit, onResend }: {
  title: string;
  /** Masked destination: "(•••) •••-0123". */
  sentTo: string;
  busy?: boolean;
  error?: string | null;
  notice?: string | null;
  /** Prototype: say which codes work. */
  demoHint?: boolean;
  initialCode?: string;
  onBack?: () => void;
  onSubmit: (code: string) => void;
  onResend?: () => void;
}) {
  const [code, setCode] = useState(initialCode);
  return (
    <SettingsPage
      left={<BackButton onClick={onBack} disabled={busy} />}
      footer={<Pill fullWidth busy={busy} busyLabel="Checking the code" disabled={code.length !== 6} onClick={() => onSubmit(code)}>Next</Pill>}
    >
      <BigTitle sx={{ mt: 1 }}>{title}</BigTitle>
      <Typography sx={{ color: 'text.secondary', mt: 1.25, fontSize: 16 }}>We sent a 6-digit code to {sentTo}.</Typography>
      <Box component="form" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) onSubmit(code); }}>
        <CodeField value={code} onChange={setCode} error={!!error} disabled={busy} />
      </Box>
      <StatusLine tone="error">{error}</StatusLine>
      <StatusLine tone="ok">{!error ? notice : null}</StatusLine>
      {onResend && (
        <Pill tone="secondary" size="small" sx={{ mt: 2.5 }} disabled={busy} onClick={onResend}>
          Send a new code
        </Pill>
      )}
      {demoHint && <StatusLine tone="info" sx={{ mt: 2 }}>Prototype: any 6 digits work, except 000000.</StatusLine>}
    </SettingsPage>
  );
}
