/**
 * CONCEPT: passwordless log-in / sign-up in a big-type, lots-of-space style.
 * Presentational only — no Clerk. Each step is its own component, driven by
 * `initial*` props and callbacks, so stories can pin any state and the
 * clickable flows (FlowReturning, FlowNew) can chain them with local state.
 */
import { useContext, useId, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button, { type ButtonProps } from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Link from '@mui/material/Link';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import TextField, { type TextFieldProps } from '@mui/material/TextField';
import Typography, { type TypographyProps } from '@mui/material/Typography';
import { alpha, type SxProps, type Theme } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import ChatBubbleOutlineRounded from '@mui/icons-material/ChatBubbleOutlineRounded';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import MailOutlineRounded from '@mui/icons-material/MailOutlineRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import SportsFootballRounded from '@mui/icons-material/SportsFootballRounded';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import type { BetIdea, Handicapper } from '../../domain/types';
import { insights } from '../../domain/derive';
import { AutofillContext, SAMPLES, useAutofill } from '../../components/autofill';
import { PersonAvatar } from '../../components/social';
import {
  CODE_LENGTH,
  CONCEPT_SAMPLES,
  RESEND_AFTER,
  WRONG_CODE,
  countdownAnnouncement,
  formatCode,
  formatPhone,
  isEmail,
  isPhone,
  maskEmail,
  maskPhone,
  onlyDigits,
  useCountdown,
  type CodeMethod,
  type InfoMode,
  type RememberedAccount,
} from './authConceptLogic';

// ---- building blocks ------------------------------------------------------------------

const srOnly = {
  position: 'absolute', width: 1, height: 1, p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
} as const;

/** Huge, tight page title — the one h1 on each step. */
function Title({ children, sx, ...rest }: TypographyProps) {
  return (
    <Typography
      component="h1"
      {...rest}
      sx={[{ fontSize: 30, fontWeight: 800, lineHeight: 1.12, letterSpacing: '-0.025em', overflowWrap: 'anywhere' }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {children}
    </Typography>
  );
}

/** Header row + scrolling body + footer pinned to the bottom of the phone. */
function Page({ left, right, children, footer }: { left?: ReactNode; right?: ReactNode; children: ReactNode; footer?: ReactNode }) {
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

function AppIcon() {
  return (
    <Box role="img" aria-label="Handicap Follower" sx={{ ml: 1.5, width: 40, height: 40, borderRadius: '11px', bgcolor: 'primary.main', color: '#fff', display: 'grid', placeItems: 'center' }}>
      <SportsFootballRounded sx={{ fontSize: 24 }} />
    </Box>
  );
}

function BackButton({ onClick }: { onClick?: () => void }) {
  return (
    <IconButton aria-label="Back" size="large" onClick={onClick} sx={{ color: 'text.primary' }}>
      <ArrowBackRounded />
    </IconButton>
  );
}

function HelpButton({ onClick }: { onClick?: () => void }) {
  return (
    <IconButton aria-label="Help" size="large" onClick={onClick} sx={{ color: 'text.primary' }}>
      <HelpOutlineRounded />
    </IconButton>
  );
}

type Tone = 'primary' | 'secondary' | 'onDark';

/** 54px pill. Primary is ink-black (text.primary) like the reference; blue stays for links and focus. */
export function Pill({ tone = 'primary', sx, ...rest }: ButtonProps & { tone?: Tone }) {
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
      {...rest}
      sx={[
        (t) => ({ height: 54, borderRadius: 999, fontSize: 16, fontWeight: 700, px: 2.5, whiteSpace: 'nowrap', ...toneSx(t) }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}

/** 56px outlined input, 8px radius, light border. */
function Field({ sx, ...rest }: TextFieldProps) {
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
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}

function TextLink({ children, onClick, sx }: { children: ReactNode; onClick?: () => void; sx?: SxProps<Theme> }) {
  return (
    <Link component="button" type="button" onClick={onClick} underline="always" sx={[{ fontSize: 15, fontWeight: 600, color: 'primary.main', textUnderlineOffset: 3 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </Link>
  );
}

/** Only shown when the prototype's tap-to-fill is on. */
function AutofillHint({ code = false }: { code?: boolean }) {
  const on = useContext(AutofillContext);
  if (!on) return null;
  return (
    <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 1.5 }}>
      Prototype: tap the field to fill it in.{code && ' Any 6 digits work, except 000000.'}
    </Typography>
  );
}

// ---- A1 · choose an account --------------------------------------------------------------------

function AccountRow({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub?: string; onClick?: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={(t) => ({
        width: 'calc(100% + 24px)', mx: -1.5, px: 1.5, py: 1.5, gap: 1.75, borderRadius: '14px', justifyContent: 'flex-start', textAlign: 'left',
        '&:hover': { bgcolor: t.palette.background.subtle },
        '&.Mui-focusVisible': { outline: `2px solid ${t.palette.primary.main}` },
      })}
    >
      <Box aria-hidden sx={{ display: 'flex' }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.01em' }} noWrap>{title}</Typography>
        {sub && <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>{sub}</Typography>}
      </Box>
      <ChevronRightRounded sx={{ color: 'text.secondary' }} />
    </ButtonBase>
  );
}

export function ChooseAccountScreen({ accounts, onPick, onOther, onMenu }: {
  accounts: RememberedAccount[];
  onPick?: (a: RememberedAccount) => void;
  onOther?: () => void;
  onMenu?: () => void;
}) {
  return (
    <Page left={<AppIcon />} right={<IconButton aria-label="More options" size="large" onClick={onMenu} sx={{ color: 'text.primary' }}><MoreHorizRounded /></IconButton>}>
      <Title sx={{ mt: 2.5, mb: 2.5 }}>Choose an account</Title>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.5 }}>
        {accounts.map((a) => (
          <li key={a.person.id}>
            <AccountRow
              icon={<PersonAvatar person={a.person} size={48} />}
              title={`@${a.person.handle}`}
              sub={maskEmail(a.email)}
              onClick={() => onPick?.(a)}
            />
          </li>
        ))}
        <li>
          <AccountRow
            icon={<Box sx={{ width: 48, height: 48, borderRadius: 24, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', flexShrink: 0 }}><AddRounded /></Box>}
            title="Sign in to another account"
            onClick={onOther}
          />
        </li>
      </Box>
    </Page>
  );
}

// ---- A2 · how to get the code ---------------------------------------------------------------------

function MethodCard({ value, label, detail, icon, checked }: { value: CodeMethod; label: string; detail: string; icon: ReactNode; checked: boolean }) {
  return (
    <Box
      component="label"
      sx={(t) => ({
        display: 'flex', alignItems: 'center', gap: 2, pl: 2.25, pr: 1, py: 1.75, borderRadius: '14px', cursor: 'pointer',
        border: 2, borderColor: checked ? t.palette.text.primary : alpha(t.palette.text.primary, 0.12),
        '&:has(input:focus-visible)': { outline: `2px solid ${t.palette.primary.main}`, outlineOffset: 2 },
      })}
    >
      <Box sx={{ width: 40, height: 40, borderRadius: 20, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', flexShrink: 0 }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 17 }}>{label}</Typography>
        <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>{detail}</Typography>
      </Box>
      <Radio value={value} sx={{ color: 'text.secondary', '&.Mui-checked': { color: 'text.primary' } }} />
    </Box>
  );
}

export function CodeMethodScreen({ account, initialMethod = 'email', onBack, onNext, onOther }: {
  account: RememberedAccount;
  initialMethod?: CodeMethod;
  onBack?: () => void;
  onNext?: (method: CodeMethod) => void;
  onOther?: () => void;
}) {
  const [method, setMethod] = useState<CodeMethod>(initialMethod);
  const titleId = useId();
  return (
    <Page
      left={<BackButton onClick={onBack} />}
      footer={
        <Stack direction="row" spacing={1.5}>
          <Pill tone="secondary" fullWidth onClick={onOther} sx={{ fontSize: 15, px: 1.5 }}>Verify another way</Pill>
          <Pill fullWidth onClick={() => onNext?.(method)}>Next</Pill>
        </Stack>
      }
    >
      <Title id={titleId} sx={{ mt: 1, mb: 3 }}>Get a code to log into your account</Title>
      <RadioGroup aria-labelledby={titleId} name="code-method" value={method} onChange={(e) => setMethod(e.target.value as CodeMethod)} sx={{ gap: 1.5 }}>
        <MethodCard value="email" label="Email" detail={maskEmail(account.email)} icon={<MailOutlineRounded fontSize="small" />} checked={method === 'email'} />
        {account.phone && <MethodCard value="text" label="Text" detail={maskPhone(account.phone)} icon={<ChatBubbleOutlineRounded fontSize="small" />} checked={method === 'text'} />}
      </RadioGroup>
    </Page>
  );
}

// ---- A3 / B3 · enter the code -----------------------------------------------------------------------

export function EnterCodeScreen({ destination, initialCode = '', initialError = null, initialSeconds = RESEND_AFTER, showHelpLink = false, onBack, onHelp, onResend, onVerified }: {
  /** Masked email or phone, shown in the title. */
  destination: string;
  initialCode?: string;
  initialError?: string | null;
  /** Seconds left before "Resend code" unlocks. 0 = available now. */
  initialSeconds?: number;
  /** New/logged-out flow: show "Need help logging in?" under the field. */
  showHelpLink?: boolean;
  onBack?: () => void;
  onHelp?: () => void;
  onResend?: () => void;
  /** A full code that isn't 000000 was entered. */
  onVerified?: (code: string) => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(initialError);
  const [left, restart] = useCountdown(initialSeconds);
  const fill = useAutofill();
  const ready = code.length === CODE_LENGTH;
  const edit = (v: string) => { setCode(onlyDigits(v, CODE_LENGTH)); setError(null); };
  const submit = () => {
    if (!ready) return;
    if (code === WRONG_CODE) setError('That code didn’t work. Check it and try again.');
    else onVerified?.(code);
  };
  const resend = () => { restart(); setError(null); onResend?.(); };

  return (
    <Page
      left={<BackButton onClick={onBack} />}
      right={<HelpButton onClick={onHelp} />}
      footer={
        <>
          <Typography aria-hidden variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', mb: 1.5, fontVariantNumeric: 'tabular-nums' }}>
            {left > 0 ? `You can request another code in ${left} second${left === 1 ? '' : 's'}` : 'Didn’t get it? You can request another code now.'}
          </Typography>
          <Box aria-live="polite" sx={srOnly}>{countdownAnnouncement(left)}</Box>
          <Stack direction="row" spacing={1.5}>
            <Pill tone="secondary" fullWidth disabled={left > 0} onClick={resend}>Resend code</Pill>
            <Pill fullWidth disabled={!ready} onClick={submit}>Next</Pill>
          </Stack>
        </>
      }
    >
      <Title sx={{ mt: 1, mb: 3 }}>Please enter the code sent to {destination}</Title>
      <Field
        label="Confirmation code"
        value={formatCode(code)}
        error={!!error}
        helperText={error ? <span role="alert">{error}</span> : undefined}
        onChange={(e) => edit(e.target.value)}
        onFocus={fill(code, edit, SAMPLES.code)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: CODE_LENGTH + 1, style: { letterSpacing: '0.08em', fontSize: 20, fontWeight: 600 } } }}
      />
      {showHelpLink && <Box sx={{ mt: 2 }}><TextLink onClick={onHelp}>Need help logging in?</TextLink></Box>}
      <AutofillHint code />
    </Page>
  );
}

// ---- A4 · success -----------------------------------------------------------------------------

export function HelloScreen({ title, subtitle = 'Taking you to your feed…', onReplay }: {
  title: string;
  subtitle?: string;
  /** Clickable-flow only: a tester control to start the flow over. */
  onReplay?: () => void;
}) {
  return (
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: 3, textAlign: 'center', position: 'relative' }}>
      <Box role="status" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Box sx={{ width: 84, height: 84, borderRadius: 42, border: 4, borderColor: 'tail.main', color: 'tail.main', display: 'grid', placeItems: 'center' }}>
          <CheckRounded sx={{ fontSize: 50 }} />
        </Box>
        <Title sx={{ mt: 3 }}>{title}</Title>
        {subtitle && <Typography sx={{ color: 'text.secondary', mt: 1 }}>{subtitle}</Typography>}
      </Box>
      {onReplay && (
        <Box sx={{ position: 'absolute', bottom: 'calc(32px + env(safe-area-inset-bottom))' }}>
          <TextLink onClick={onReplay}>Prototype: replay this flow</TextLink>
        </Box>
      )}
    </Box>
  );
}

// ---- B1 · splash -----------------------------------------------------------------------------

/** Wrapper that rotates; the inner box floats. Two transforms, so they don't fight. */
function Floater({ top, left, right, rotate, delay = 0, children }: { top: number | string; left?: number | string; right?: number | string; rotate: number; delay?: number; children: ReactNode }) {
  return (
    <Box sx={{ position: 'absolute', top, left, right, transform: `rotate(${rotate}deg)` }}>
      <Box
        sx={{
          animation: `hfConceptFloat 6s ease-in-out ${delay}s infinite`,
          '@keyframes hfConceptFloat': { '0%, 100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-9px)' } },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

const MONO = '"JetBrains Mono Variable", ui-monospace, Menlo, monospace';

function SplashObjects() {
  return (
    <Box aria-hidden sx={{ position: 'absolute', inset: 0 }}>
      {/* live scoreboard chip */}
      <Floater top={30} right={20} rotate={6} delay={0.4}>
        <Box sx={{ px: 1.75, py: 1, borderRadius: 999, bgcolor: '#1B1E27', border: '1px solid rgba(255,255,255,0.12)', fontFamily: MONO, fontSize: 13, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap' }}>
          TB 24 · DAL 16 <Box component="span" sx={{ color: '#AEB6C8' }}>· Final</Box>
        </Box>
      </Floater>

      {/* bet idea card */}
      <Floater top={92} left={22} rotate={-7}>
        <Box sx={{ width: 196, p: 1.5, borderRadius: '16px', bgcolor: '#fff', color: '#0E1220', boxShadow: '0 18px 40px rgba(0,0,0,0.45)' }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box sx={{ width: 22, height: 22, borderRadius: 11, bgcolor: '#2F4BFF', color: '#fff', fontSize: 9, fontWeight: 800, display: 'grid', placeItems: 'center' }}>NK</Box>
            <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Nick Kostos</Typography>
            <VerifiedRounded sx={{ fontSize: 13, color: '#2F4BFF' }} />
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>Ravens +3.5</Typography>
          <Stack direction="row" sx={{ mt: 0.5, alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography sx={{ fontSize: 12, color: '#5B6478', fontWeight: 600 }}>BAL @ ATL · Sun</Typography>
            <Typography sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>-110</Typography>
          </Stack>
          <Box sx={{ mt: 1.25, display: 'inline-block', px: 1.25, py: 0.4, borderRadius: 999, bgcolor: '#047857', color: '#fff', fontSize: 12, fontWeight: 800 }}>Tail</Box>
        </Box>
      </Floater>

      {/* handicapper avatar bubble */}
      <Floater top={196} right={40} rotate={-5} delay={1.2}>
        <Box sx={{ position: 'relative', width: 78, height: 78, borderRadius: 39, bgcolor: '#2F4BFF', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 28, fontWeight: 800, boxShadow: '0 0 0 5px rgba(47,75,255,0.25)' }}>
          NK
          <Box sx={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, bgcolor: '#fff', display: 'grid', placeItems: 'center' }}>
            <VerifiedRounded sx={{ fontSize: 22, color: '#2F4BFF' }} />
          </Box>
        </Box>
      </Floater>

      {/* football tag */}
      <Floater top={322} left={186} rotate={10} delay={2}>
        <Box sx={{ px: 1.5, py: 0.75, borderRadius: 999, bgcolor: '#D7F45B', color: '#1A1F00', fontSize: 14, fontWeight: 800, whiteSpace: 'nowrap' }}>🏈 NFL · Week 6</Box>
      </Floater>

      {/* sportsbook slip chips */}
      <Floater top={366} left={28} rotate={5} delay={0.8}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', pl: 0.75, pr: 1.5, py: 0.75, borderRadius: '12px', bgcolor: '#53D337', color: '#0B0D12', whiteSpace: 'nowrap' }}>
          <Box sx={{ px: 0.75, py: 0.25, borderRadius: '6px', bgcolor: '#0B0D12', color: '#53D337', fontSize: 11, fontWeight: 900 }}>DK</Box>
          <Typography sx={{ fontSize: 13, fontWeight: 800 }}>Ravens +3.5</Typography>
          <Typography sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>-110</Typography>
        </Stack>
      </Floater>
      <Floater top={436} right={24} rotate={-6} delay={1.6}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', pl: 0.75, pr: 1.5, py: 0.75, borderRadius: '12px', bgcolor: '#0A6CDA', color: '#fff', whiteSpace: 'nowrap' }}>
          <Box sx={{ px: 0.75, py: 0.25, borderRadius: '6px', bgcolor: '#fff', color: '#0A6CDA', fontSize: 11, fontWeight: 900 }}>FD</Box>
          <Typography sx={{ fontSize: 13, fontWeight: 800 }}>Ravens +3.5</Typography>
          <Typography sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>-108</Typography>
        </Stack>
      </Floater>
    </Box>
  );
}

export function SplashScreen({ onStart }: { onStart?: () => void }) {
  return (
    // Covers the phone frame's own (light) status bar and draws a white one.
    <Box sx={{ position: 'absolute', inset: 0, zIndex: 1, bgcolor: '#05060A', color: '#fff', display: 'flex', flexDirection: 'column' }}>
      <Stack aria-hidden direction="row" sx={{ justifyContent: 'space-between', px: 4, pt: 1.75, pb: 0.5, flexShrink: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>9:41</Typography>
        <Typography variant="body2" sx={{ fontWeight: 700, letterSpacing: 2 }}>▪▪▪ ◒ ▭</Typography>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 3, pt: 1.5, flexShrink: 0 }}>
        <SportsFootballRounded sx={{ fontSize: 22, color: '#7D93FF' }} />
        <Typography sx={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.02em' }}>handicap follower</Typography>
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
        <SplashObjects />
      </Box>
      <Box sx={{ flexShrink: 0, px: 3, pb: 'calc(28px + env(safe-area-inset-bottom))' }}>
        <Typography component="h1" sx={{ fontSize: 50, fontWeight: 800, lineHeight: 0.98, letterSpacing: '-0.04em' }}>
          Follow the bets, not the noise
        </Typography>
        <Pill tone="onDark" fullWidth onClick={onStart} sx={{ mt: 3.5 }}>Get started</Pill>
      </Box>
    </Box>
  );
}

// ---- B2 · enter your info --------------------------------------------------------------------

export function EnterInfoScreen({ initialMode = 'phone', initialValue = '', onBack, onHelp, onTerms, onNext }: {
  initialMode?: InfoMode;
  /** Phone digits (no formatting) or an email address. */
  initialValue?: string;
  onBack?: () => void;
  onHelp?: () => void;
  onTerms?: () => void;
  onNext?: (mode: InfoMode, value: string) => void;
}) {
  const [mode, setMode] = useState<InfoMode>(initialMode);
  const [value, setValue] = useState(initialValue);
  const fill = useAutofill();
  const phone = mode === 'phone';
  const ready = phone ? isPhone(value) : isEmail(value);
  const edit = (v: string) => setValue(phone ? onlyDigits(v, 10) : v);
  const flip = () => { setMode(phone ? 'email' : 'phone'); setValue(''); };
  const submit = () => ready && onNext?.(mode, value.trim());

  return (
    <Page
      left={onBack && <BackButton onClick={onBack} />}
      footer={
        <>
          <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mb: 2, lineHeight: 1.5 }}>
            By tapping Next, you agree to the Handicap Follower{' '}
            <Link component="button" type="button" onClick={onTerms} sx={{ fontSize: 'inherit', verticalAlign: 'baseline', color: 'text.primary', textDecorationColor: 'currentColor' }}>Terms</Link> and{' '}
            <Link component="button" type="button" onClick={onTerms} sx={{ fontSize: 'inherit', verticalAlign: 'baseline', color: 'text.primary', textDecorationColor: 'currentColor' }}>Privacy Policy</Link>
            , and confirm you’re 21 or older.{phone && ' We’ll text you a one-time code. Message and data rates may apply.'}
          </Typography>
          <Stack direction="row" spacing={1.5}>
            <Pill tone="secondary" fullWidth onClick={flip}>{phone ? 'Use email' : 'Use phone'}</Pill>
            <Pill fullWidth disabled={!ready} onClick={submit}>Next</Pill>
          </Stack>
        </>
      }
    >
      <Title sx={{ mt: 1, mb: 3 }}>Enter your info to log in or create an account</Title>
      {phone ? (
        <Field
          key="phone"
          label="Phone number"
          type="tel"
          value={formatPhone(value)}
          onChange={(e) => edit(e.target.value)}
          onFocus={fill(value, setValue, CONCEPT_SAMPLES.phone)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{
            input: { startAdornment: <InputAdornment position="start"><Typography sx={{ fontWeight: 700, color: 'text.primary' }}>+1</Typography></InputAdornment> },
            htmlInput: { inputMode: 'tel', autoComplete: 'tel-national' },
          }}
        />
      ) : (
        <Field
          key="email"
          label="Email"
          type="email"
          value={value}
          onChange={(e) => edit(e.target.value)}
          onFocus={fill(value, setValue, SAMPLES.email)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          slotProps={{ htmlInput: { autoComplete: 'email', inputMode: 'email' } }}
        />
      )}
      <Box sx={{ mt: 2 }}><TextLink onClick={onHelp}>Need help logging in?</TextLink></Box>
      <AutofillHint />
    </Page>
  );
}

// ---- B4 · new account: pick who to follow ---------------------------------------------------------

export function PickFollowScreen({ handicappers, ideas, initialFollowing = [], onContinue }: {
  handicappers: Handicapper[];
  ideas: BetIdea[];
  initialFollowing?: string[];
  onContinue?: (following: string[]) => void;
}) {
  const [following, setFollowing] = useState<string[]>(initialFollowing);
  const toggle = (id: string) => setFollowing((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  return (
    <Page
      footer={
        <>
          <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', mb: 1.5 }}>
            {following.length ? `Following ${following.length}. You can change this anytime.` : 'Pick at least one to continue.'}
          </Typography>
          <Pill fullWidth disabled={following.length === 0} onClick={() => onContinue?.(following)}>Continue</Pill>
        </>
      }
    >
      <Title sx={{ mt: 1 }}>Who do you want to follow?</Title>
      <Typography sx={{ color: 'text.secondary', mt: 1.25, mb: 2 }}>
        Every bet they name, on air or on X, lands in your feed with the line attached.
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {handicappers.map((h) => {
          const on = following.includes(h.id);
          const s = insights(ideas, h.id);
          return (
            <Stack component="li" key={h.id} direction="row" spacing={1.75} sx={{ alignItems: 'center', py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
              <PersonAvatar person={h} size={48} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 16 }} noWrap>{h.name}</Typography>
                  {h.verified && <VerifiedRounded sx={{ fontSize: 16, color: 'primary.main' }} />}
                </Stack>
                <Typography variant="body2" sx={{ color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {h.tagline}{s.total ? ` · ${s.total} bet${s.total === 1 ? '' : 's'}` : ''}
                </Typography>
              </Box>
              <Pill
                tone={on ? 'secondary' : 'primary'}
                aria-pressed={on}
                onClick={() => toggle(h.id)}
                startIcon={on ? <CheckRounded /> : undefined}
                sx={{ height: 38, fontSize: 14, px: 1.5, width: 112, flexShrink: 0, '& .MuiButton-startIcon': { mr: 0.5 } }}
              >
                {on ? 'Following' : 'Follow'}
                <Box component="span" sx={srOnly}> {h.name}</Box>
              </Pill>
            </Stack>
          );
        })}
      </Box>
    </Page>
  );
}

// ---- clickable flows ------------------------------------------------------------------------

type StepA = 'choose' | 'method' | 'code' | 'other' | 'otherCode' | 'hello';

/** Flow A: returning user on a device that remembers accounts. */
export function FlowReturning({ accounts }: { accounts: RememberedAccount[] }) {
  const [step, setStep] = useState<StepA>('choose');
  const [account, setAccount] = useState<RememberedAccount>(accounts[0]);
  const [destination, setDestination] = useState('');
  /** Came in through "Sign in to another account", so there's no remembered handle. */
  const [viaOther, setViaOther] = useState(false);

  switch (step) {
    case 'choose':
      return <ChooseAccountScreen accounts={accounts} onPick={(a) => { setAccount(a); setViaOther(false); setStep('method'); }} onOther={() => { setViaOther(true); setStep('other'); }} />;
    case 'method':
      return (
        <CodeMethodScreen
          key={account.person.id}
          account={account}
          onBack={() => setStep('choose')}
          onOther={() => { setViaOther(true); setStep('other'); }}
          onNext={(m) => { setDestination(m === 'email' ? maskEmail(account.email) : maskPhone(account.phone ?? '')); setStep('code'); }}
        />
      );
    case 'code':
      return <EnterCodeScreen destination={destination} onBack={() => setStep('method')} onVerified={() => setStep('hello')} />;
    case 'other':
      return (
        <EnterInfoScreen
          onBack={() => setStep('choose')}
          onNext={(mode, v) => { setDestination(mode === 'email' ? maskEmail(v) : maskPhone(v)); setStep('otherCode'); }}
        />
      );
    case 'otherCode':
      return <EnterCodeScreen destination={destination} showHelpLink onBack={() => setStep('other')} onVerified={() => setStep('hello')} />;
    case 'hello':
      return <HelloScreen title={viaOther ? 'Hello!' : `Hello @${account.person.handle}!`} onReplay={() => { setViaOther(false); setStep('choose'); }} />;
  }
}

type StepB = 'splash' | 'info' | 'code' | 'follow' | 'hello';

/** Flow B: new or logged-out user. */
export function FlowNew({ handicappers, ideas }: { handicappers: Handicapper[]; ideas: BetIdea[] }) {
  const [step, setStep] = useState<StepB>('splash');
  const [destination, setDestination] = useState('');
  const [info, setInfo] = useState<{ mode: InfoMode; value: string }>({ mode: 'phone', value: '' });

  switch (step) {
    case 'splash':
      return <SplashScreen onStart={() => setStep('info')} />;
    case 'info':
      return (
        <EnterInfoScreen
          key={info.mode}
          initialMode={info.mode}
          initialValue={info.value}
          onBack={() => setStep('splash')}
          onNext={(mode, value) => { setInfo({ mode, value }); setDestination(mode === 'email' ? maskEmail(value) : maskPhone(value)); setStep('code'); }}
        />
      );
    case 'code':
      return <EnterCodeScreen destination={destination} showHelpLink onBack={() => setStep('info')} onVerified={() => setStep('follow')} />;
    case 'follow':
      return <PickFollowScreen handicappers={handicappers} ideas={ideas} onContinue={() => setStep('hello')} />;
    case 'hello':
      return <HelloScreen title="You’re all set!" subtitle="Taking you to your feed…" onReplay={() => { setInfo({ mode: 'phone', value: '' }); setStep('splash'); }} />;
  }
}
