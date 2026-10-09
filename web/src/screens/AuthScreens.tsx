import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import CheckRounded from '@mui/icons-material/CheckRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import KeyboardArrowUpRounded from '@mui/icons-material/KeyboardArrowUpRounded';
import SportsFootballRounded from '@mui/icons-material/SportsFootballRounded';
import VisibilityRounded from '@mui/icons-material/VisibilityRounded';
import VisibilityOffRounded from '@mui/icons-material/VisibilityOffRounded';
import type { BetIdea, Handicapper } from '../domain/types';
import { insights } from '../domain/derive';
import { Screen } from '../components/chrome';
import { SAMPLES, useAutofill } from '../components/autofill';
import { PersonAvatar } from '../components/social';

function Wordmark({ dark = false }: { dark?: boolean }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: dark ? '#fff' : 'text.primary' }}>
      <SportsFootballRounded sx={{ color: dark ? '#fff' : 'primary.main', fontSize: 22 }} />
      <Typography sx={{ fontWeight: 800, fontSize: 20, letterSpacing: '-0.02em' }}>handicap follower</Typography>
    </Stack>
  );
}

// ---- splash -----------------------------------------------------------------------

export function SplashScreen({ onCreate, onLogin }: { onCreate?: () => void; onLogin?: () => void }) {
  const points = [
    'Every bet your handicappers name on air or on X, with the line attached',
    'See the reasoning straight from the transcript',
    'Tail or fade with everyone else, then one tap to your sportsbook',
  ];
  return (
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', bgcolor: '#05060A', color: '#fff', mt: '-28px', pt: '28px', position: 'relative', overflow: 'hidden' }}>
      <Box
        aria-hidden
        sx={{
          position: 'absolute', top: -120, left: -80, right: -80, height: 420,
          background: 'radial-gradient(60% 50% at 30% 40%, rgba(47,75,255,0.85), transparent 70%), radial-gradient(40% 40% at 75% 30%, rgba(215,244,91,0.55), transparent 70%), radial-gradient(50% 50% at 60% 70%, rgba(224,54,79,0.45), transparent 70%)',
          filter: 'blur(10px)',
          transform: 'rotate(-12deg)',
        }}
      />
      <Box sx={{ position: 'relative', px: 3.5, pt: 3 }}><Wordmark dark /></Box>
      <Box sx={{ position: 'relative', px: 3.5, mt: 'auto', mb: 2 }}>
        <Typography sx={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.02em' }}>
          Follow the bets,
          <br />
          not the noise
        </Typography>
        <Stack spacing={1.5} sx={{ mt: 2.5 }}>
          {points.map((p) => (
            <Stack key={p} direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
              <CheckRounded sx={{ color: '#7D93FF', fontSize: 18, mt: '2px' }} />
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.86)' }}>{p}</Typography>
            </Stack>
          ))}
        </Stack>
      </Box>
      <Stack spacing={1.5} sx={{ position: 'relative', px: 3.5, pt: 4, pb: 'calc(36px + env(safe-area-inset-bottom))' }}>
        <Button size="large" variant="contained" onClick={onCreate} sx={{ py: 1.5 }}>Create account</Button>
        <Button size="large" variant="outlined" onClick={onLogin} sx={{ py: 1.5, color: '#fff', borderColor: 'rgba(255,255,255,0.4)' }}>Log in</Button>
      </Stack>
    </Box>
  );
}

// ---- log in / sign up ------------------------------------------------------------------

export function CredentialsScreen({ mode = 'login', onBack, onSubmit, onSwitch }: {
  mode?: 'login' | 'signup';
  onBack?: () => void;
  onSubmit?: (email: string) => void;
  onSwitch?: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const fill = useAutofill();
  const signup = mode === 'signup';
  const ready = /\S+@\S+\.\S+/.test(email) && password.length >= 6 && (!signup || name.trim().length > 0);

  return (
    <Screen>
      <Box sx={{ px: 3.5, pt: 3, display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        <Wordmark />
        <Typography variant="h4" sx={{ mt: 4, mb: 2.5 }}>{signup ? 'Create account' : 'Log in'}</Typography>
        <Stack spacing={2}>
          {signup && <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} onFocus={fill(name, setName, SAMPLES.name)} autoComplete="name" fullWidth />}
          <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onFocus={fill(email, setEmail, SAMPLES.email)} autoComplete="email" fullWidth autoFocus={!signup} />
          <TextField
            label="Password"
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onFocus={fill(password, setPassword, SAMPLES.password)}
            autoComplete={signup ? 'new-password' : 'current-password'}
            helperText={signup ? 'At least 6 characters' : undefined}
            fullWidth
            onKeyDown={(e) => e.key === 'Enter' && ready && onSubmit?.(email)}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} edge="end" sx={{ bgcolor: 'transparent !important' }}>
                      {show ? <VisibilityOffRounded fontSize="small" /> : <VisibilityRounded fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
        </Stack>
        <ButtonBase onClick={signup ? onSwitch : undefined} sx={{ alignSelf: 'flex-start', mt: 2, color: 'primary.main', fontWeight: 700, fontSize: 14 }}>
          {signup ? 'Already have an account? Log in' : 'Forgot password?'}
        </ButtonBase>
        {!signup && (
          <ButtonBase onClick={onSwitch} sx={{ alignSelf: 'flex-start', mt: 1.5, color: 'text.secondary', fontWeight: 600, fontSize: 14 }}>
            New here? Create an account
          </ButtonBase>
        )}
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mt: 'auto', pt: 6, pb: 'calc(28px + env(safe-area-inset-bottom))' }}>
          <IconButton aria-label="Back" onClick={onBack} sx={{ width: 52, height: 52 }}><KeyboardArrowUpRounded /></IconButton>
          <Button size="large" variant="contained" disabled={!ready} onClick={() => onSubmit?.(email)} sx={{ px: 3.5, py: 1.4 }}>
            {signup ? 'Continue' : 'Log in'}
          </Button>
        </Stack>
        <Typography variant="caption" color="text.disabled" sx={{ textAlign: 'center', pb: 2 }}>
          Prototype: tap a field to fill it in.
        </Typography>
      </Box>
    </Screen>
  );
}

// ---- verification code ------------------------------------------------------------------

export function VerifyScreen({ emailHint = 't•••••@handicapfollower.app', onClose, onVerified }: { emailHint?: string; onClose?: () => void; onVerified?: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const fill = useAutofill();
  const digits = code.replace(/\D/g, '').slice(0, 6);
  const shown = digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
  const submit = () => {
    if (digits.length !== 6 || busy) return;
    setBusy(true);
    setTimeout(() => onVerified?.(), 900);
  };

  return (
    <Screen>
      <Box sx={{ px: 3.5, pt: 2, display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        <IconButton aria-label="Close" onClick={onClose} sx={{ alignSelf: 'flex-end' }}><CloseRounded fontSize="small" /></IconButton>
        <Typography variant="h5" sx={{ mt: 1 }}>Enter the code we emailed you</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          To securely log in, enter the 6-digit code we sent to {emailHint}.
        </Typography>
        <TextField
          label="Code"
          placeholder="XXX XXX"
          value={shown}
          onChange={(e) => setCode(e.target.value)}
          onFocus={fill(code, setCode, SAMPLES.code)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          autoFocus
          fullWidth
          sx={{ mt: 3 }}
          slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'one-time-code', 'aria-label': 'Verification code', style: { letterSpacing: '0.12em', fontSize: 18 } } }}
        />
        <Typography variant="caption" color="text.disabled" sx={{ mt: 1 }}>Prototype: tap the field to fill a code.</Typography>
        <Stack direction="row" spacing={1.5} sx={{ mt: 'auto', pt: 6, pb: 'calc(28px + env(safe-area-inset-bottom))' }}>
          <Button size="large" fullWidth sx={(t) => ({ bgcolor: 'background.subtle', color: 'text.primary', '&:hover': { bgcolor: alpha(t.palette.text.primary, 0.08) } })}>
            Need help
          </Button>
          <Button size="large" fullWidth variant="contained" disabled={digits.length !== 6 || busy} onClick={submit}>
            {busy ? <CircularProgress size={22} color="inherit" /> : 'Submit'}
          </Button>
        </Stack>
      </Box>
    </Screen>
  );
}

// ---- pick who to follow (new accounts) ------------------------------------------------------

export function OnboardFollowScreen({ handicappers, ideas, following, onToggle, onDone }: {
  handicappers: Handicapper[];
  ideas: BetIdea[];
  following: string[];
  onToggle?: (id: string) => void;
  onDone?: () => void;
}) {
  const count = handicappers.filter((h) => following.includes(h.id)).length;
  return (
    <Screen
      nav={
        <Box sx={{ px: 3, pt: 1.5, pb: 'calc(28px + env(safe-area-inset-bottom))', borderTop: 1, borderColor: 'divider', flexShrink: 0 }}>
          <Button fullWidth size="large" variant="contained" disabled={count === 0} onClick={onDone} sx={{ py: 1.4 }}>
            {count ? `Follow ${count} and see the feed` : 'Pick at least one'}
          </Button>
        </Box>
      }
    >
      <Box sx={{ px: 3, pt: 3, pb: 1 }}>
        <Typography variant="h5">Who do you want to follow?</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          We'll pull every bet they name — on air or on X — into your feed, with the best line attached.
        </Typography>
      </Box>
      {handicappers.map((h) => {
        const on = following.includes(h.id);
        const s = insights(ideas, h.id);
        return (
          <ButtonBase
            key={h.id}
            onClick={() => onToggle?.(h.id)}
            sx={(t) => ({ width: 'calc(100% - 32px)', mx: 2, my: 0.75, p: 1.5, gap: 1.5, borderRadius: 3, textAlign: 'left', border: 2, borderColor: on ? 'primary.main' : 'divider', bgcolor: on ? alpha(t.palette.primary.main, 0.05) : 'transparent' })}
          >
            <PersonAvatar person={h} size={48} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" noWrap>{h.name}</Typography>
              <Typography variant="caption" color="text.secondary" component="div" noWrap>
                {h.tagline}{s.total ? ` · ${s.total} bets · ${s.sports.map((x) => x.key).join(', ')}` : ''}
              </Typography>
            </Box>
            <Box sx={{ width: 26, height: 26, borderRadius: 13, display: 'grid', placeItems: 'center', bgcolor: on ? 'primary.main' : 'transparent', border: on ? 0 : 2, borderColor: 'divider', color: '#fff' }}>
              {on && <CheckRounded sx={{ fontSize: 18 }} />}
            </Box>
          </ButtonBase>
        );
      })}
      <Box sx={{ height: 12 }} />
    </Screen>
  );
}
