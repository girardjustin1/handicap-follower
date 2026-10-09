/**
 * Building blocks for the log-in / sign-up screens (big type, lots of space,
 * ink-black pills). Promoted from the approved login concept; the concept's
 * stories import these too, so there is one copy.
 */
import { useContext, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button, { type ButtonProps } from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import TextField, { type TextFieldProps } from '@mui/material/TextField';
import Typography, { type TypographyProps } from '@mui/material/Typography';
import { alpha, type SxProps, type Theme } from '@mui/material/styles';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import ErrorRounded from '@mui/icons-material/ErrorRounded';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import SportsFootballRounded from '@mui/icons-material/SportsFootballRounded';
import { AutofillContext } from './autofill';

const sxList = (sx: SxProps<Theme> | undefined) => (Array.isArray(sx) ? sx : [sx]);

/** Huge, tight page title — the one h1 on each step. */
export function Title({ children, sx, ...rest }: TypographyProps) {
  return (
    <Typography
      component="h1"
      {...rest}
      sx={[{ fontSize: 30, fontWeight: 800, lineHeight: 1.12, letterSpacing: '-0.025em', overflowWrap: 'anywhere' }, ...sxList(sx)]}
    >
      {children}
    </Typography>
  );
}

/** Grey line under the title. */
export function Subtitle({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return <Typography sx={[{ color: 'text.secondary', mt: 1.25, fontSize: 16, lineHeight: 1.45 }, ...sxList(sx)]}>{children}</Typography>;
}

/** Header row + scrolling body + footer pinned to the bottom of the phone. */
export function Page({ left, right, children, footer }: { left?: ReactNode; right?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 1.5, minHeight: 56, flexShrink: 0 }}>
        <Box>{left}</Box>
        <Box>{right}</Box>
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', px: 3, pb: 2, '&::-webkit-scrollbar': { display: 'none' } }}>
        {children}
      </Box>
      {footer && <Box sx={{ flexShrink: 0, px: 3, pt: 1.5, pb: 'calc(28px + env(safe-area-inset-bottom))' }}>{footer}</Box>}
    </Box>
  );
}

export function AppIcon() {
  return (
    <Box role="img" aria-label="Handicap Follower" sx={{ ml: 1.5, width: 40, height: 40, borderRadius: '11px', bgcolor: 'primary.main', color: '#fff', display: 'grid', placeItems: 'center' }}>
      <SportsFootballRounded sx={{ fontSize: 24 }} />
    </Box>
  );
}

export function BackButton({ onClick, disabled }: { onClick?: () => void; disabled?: boolean }) {
  return (
    <IconButton aria-label="Back" size="large" onClick={onClick} disabled={disabled} sx={{ color: 'text.primary' }}>
      <ArrowBackRounded />
    </IconButton>
  );
}

export function HelpButton({ onClick }: { onClick?: () => void }) {
  return (
    <IconButton aria-label="Help" size="large" onClick={onClick} sx={{ color: 'text.primary' }}>
      <HelpOutlineRounded />
    </IconButton>
  );
}

type Tone = 'primary' | 'secondary' | 'onDark';

/** 54px pill. Primary is ink-black (text.primary); blue stays for links and focus. `busy` swaps the label for a spinner. */
export function Pill({ tone = 'primary', busy = false, busyLabel = 'Working', sx, children, disabled, ...rest }: ButtonProps & { tone?: Tone; busy?: boolean; busyLabel?: string }) {
  const toneSx = (t: Theme) => {
    if (tone === 'onDark') return { bgcolor: '#23262F', color: '#fff', '&:hover': { bgcolor: '#2E323D' } };
    if (tone === 'secondary') {
      return {
        bgcolor: t.palette.background.subtle,
        color: t.palette.text.primary,
        '&:hover': { bgcolor: alpha(t.palette.text.primary, 0.1) },
        '&.Mui-disabled': { bgcolor: t.palette.background.subtle, color: t.palette.text.disabled },
      };
    }
    return {
      bgcolor: t.palette.text.primary,
      color: t.palette.background.default,
      '&:hover': { bgcolor: alpha(t.palette.text.primary, 0.84) },
      '&.Mui-disabled': { bgcolor: t.palette.background.subtle, color: t.palette.text.disabled },
    };
  };
  return (
    <Button
      disableRipple={false}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
      sx={[(t) => ({ height: 54, borderRadius: 999, fontSize: 16, fontWeight: 700, px: 2.5, whiteSpace: 'nowrap', ...toneSx(t) }), ...sxList(sx)]}
    >
      {busy ? <CircularProgress size={22} color="inherit" aria-label={busyLabel} /> : children}
    </Button>
  );
}

/** 56px outlined input, 8px radius, light border. */
export function Field({ sx, ...rest }: TextFieldProps) {
  return (
    <TextField
      fullWidth
      {...rest}
      sx={[
        (t) => ({
          '& .MuiOutlinedInput-root': { borderRadius: '8px', minHeight: 56, fontSize: 17 },
          '& .MuiOutlinedInput-root:not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline': { borderColor: alpha(t.palette.text.primary, 0.18) },
          '& .MuiOutlinedInput-root:not(.Mui-focused):not(.Mui-error):hover .MuiOutlinedInput-notchedOutline': { borderColor: alpha(t.palette.text.primary, 0.36) },
        }),
        ...sxList(sx),
      ]}
    />
  );
}

export function TextLink({ children, onClick, disabled, sx }: { children: ReactNode; onClick?: () => void; disabled?: boolean; sx?: SxProps<Theme> }) {
  return (
    <Link
      component="button"
      type="button"
      onClick={onClick}
      disabled={disabled}
      underline="always"
      sx={[{ fontSize: 15, fontWeight: 600, color: 'primary.main', textUnderlineOffset: 3, '&:disabled': { color: 'text.disabled', cursor: 'default' } }, ...sxList(sx)]}
    >
      {children}
    </Link>
  );
}

/** Only shown when the prototype's tap-to-fill is on. */
export function AutofillHint({ children = 'Prototype: tap the field to fill it in.' }: { children?: ReactNode }) {
  const on = useContext(AutofillContext);
  if (!on) return null;
  return (
    <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 1.5 }}>
      {children}
    </Typography>
  );
}

export type StatusTone = 'ok' | 'error' | 'info';

/** A status line with an icon AND text, so meaning never rides on color alone. */
export function StatusLine({ tone, children, live = false, sx }: { tone: StatusTone; children: ReactNode; live?: boolean; sx?: SxProps<Theme> }) {
  const Icon = tone === 'ok' ? CheckCircleRounded : tone === 'error' ? ErrorRounded : InfoOutlined;
  const color = tone === 'ok' ? 'tail.main' : tone === 'error' ? 'error.main' : 'text.secondary';
  return (
    <Stack
      direction="row"
      spacing={0.75}
      role={tone === 'error' && live ? 'alert' : live ? 'status' : undefined}
      sx={[{ alignItems: 'flex-start', mt: 1.25 }, ...sxList(sx)]}
    >
      <Icon aria-hidden sx={{ fontSize: 18, mt: '2px', color }} />
      <Typography variant="body2" sx={{ color: tone === 'info' ? 'text.secondary' : 'text.primary', fontWeight: tone === 'info' ? 400 : 600 }}>
        {children}
      </Typography>
    </Stack>
  );
}

/** A friendly inline error under a field or above the buttons. */
export function ErrorLine({ children, sx }: { children?: ReactNode; sx?: SxProps<Theme> }) {
  if (!children) return null;
  return (
    <StatusLine tone="error" live sx={sx}>
      {children}
    </StatusLine>
  );
}
