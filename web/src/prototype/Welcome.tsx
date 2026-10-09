import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Fade from '@mui/material/Fade';
import InputBase from '@mui/material/InputBase';
import Slide from '@mui/material/Slide';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import RateReviewRounded from '@mui/icons-material/RateReviewRounded';
import IosShareRounded from '@mui/icons-material/IosShareRounded';
import { SAMPLES, useAutofill } from '../components/autofill';
import { AppMark } from '../components/Logo';
import type { InstallPlatform } from './install';

const SEEN_KEY = 'hf-prototype-welcome-seen';

function readSeen() {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode — fine, they'll just see it again */
  }
}

function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <>
      <Fade in={open}>
        <Box onClick={onClose} sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(14,18,32,0.45)', zIndex: 40 }} />
      </Fade>
      <Slide in={open} direction="up" mountOnEnter unmountOnExit>
        <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 41, bgcolor: 'background.default', borderRadius: '24px 24px 0 0', px: 2.5, pt: 1.25, pb: 'calc(28px + env(safe-area-inset-bottom))', maxHeight: '88%', overflowY: 'auto' }}>
          <Box sx={{ width: 40, height: 5, borderRadius: 3, bgcolor: 'divider', mx: 'auto', mb: 2 }} />
          {children}
        </Box>
      </Slide>
    </>
  );
}

/** First-visit explainer for people we share the prototype with. */
export function WelcomeSheet({ onStartLive, initialOpen, live = false }: {
  onStartLive?: () => void;
  initialOpen?: boolean;
  /** Signed in for real: the account and follows are saved. */
  live?: boolean;
}) {
  const [open, setOpen] = useState(() => initialOpen ?? !readSeen());
  const close = () => {
    writeSeen();
    setOpen(false);
  };
  return (
    <Sheet open={open} onClose={close}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
        <AppMark size={44} decorative />
        <Box>
          <Typography variant="h6">ROAR</Typography>
          <Typography variant="caption" color="text.secondary">Prototype · we'd love your feedback</Typography>
        </Box>
      </Stack>
      <Typography variant="body1">
        Follow the call. Every bet a handicapper names on their show — with the moment they said it, their reasoning, the
        best line, and one tap to your sportsbook. Tail or fade with everyone else, and see how every pick finished.
      </Typography>
      <Box sx={{ mt: 2, p: 1.75, borderRadius: 3, bgcolor: 'background.subtle' }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>What's real</Typography>
        <Typography variant="body2" color="text.secondary">
          {live
            ? 'Every confirmed bet from the shows we follow, with quotes, timestamps, TheRundown prices and grades. Your account, follows, votes, takes, comments and reactions are saved.'
            : 'Quotes, timestamps and bets from the Oct 8, 2026 episode of You Better You Bet.'}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 700, mt: 1 }}>What's made up</Typography>
        <Typography variant="body2" color="text.secondary">
          {live
            ? 'Nothing on the bets. Game score pages exist only for games we track; the live-show replay is demo-only.'
            : 'Prices, follower counts, other users, votes, comments, and anything marked sample. Nothing you do is saved or sent.'}
        </Typography>
      </Box>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
        An independent prototype — not affiliated with or endorsed by Nick Kostos, Femi Abebefe, Westwood One, DraftKings,
        FanDuel or TheRundown. No real bets are placed.
      </Typography>
      {onStartLive && (
        <Button
          fullWidth
          size="large"
          variant="contained"
          sx={{ mt: 2 }}
          onClick={() => {
            close();
            onStartLive();
          }}
        >
          Watch a show go live
        </Button>
      )}
      <Button fullWidth {...(onStartLive ? { color: 'inherit' as const, sx: { mt: 1 } } : { variant: 'contained' as const, size: 'large' as const, sx: { mt: 2 } })} onClick={close}>
        {onStartLive ? 'Just look around' : 'Take a look'}
      </Button>
    </Sheet>
  );
}

/** Saves a note to the account (signed in for real). Without it the sheet hands the note to the share sheet. */
export type SendFeedback = (note: { mood: string | null; text: string }) => Promise<{ ok: true } | { ok: false; error: string }>;

/**
 * The floating Feedback pill. Signed in for real, notes are saved for the owner
 * (`onSend`, public.feedback). In the demo and Storybook there's no backend: the
 * note goes to the phone's share sheet (text it, email it), or is copied on a laptop.
 */
export function FeedbackButton({ screenLabel, bottom = 92, initialOpen = false, onSend }: { screenLabel: string; bottom?: number; initialOpen?: boolean; onSend?: SendFeedback }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <>
      <ButtonBase
        onClick={() => setOpen(true)}
        aria-label="Send feedback"
        sx={{ position: 'absolute', left: 10, bottom, zIndex: 15, px: 1.5, py: 0.75, borderRadius: 99, bgcolor: 'primary.main', color: '#fff', fontSize: 12, fontWeight: 700, gap: 0.5, boxShadow: '0 6px 16px rgba(47,75,255,0.35)' }}
      >
        <RateReviewRounded sx={{ fontSize: 16 }} />
        Feedback
      </ButtonBase>
      <FeedbackSheet open={open} screenLabel={screenLabel} onSend={onSend} onClose={() => setOpen(false)} />
    </>
  );
}

/** The feedback note itself — opened by FeedbackButton, and by Account › Feedback. */
export function FeedbackSheet({ open, screenLabel, onClose, onSend, initialText = '', initialMood = null, initialStatus = null }: {
  open: boolean;
  screenLabel: string;
  onClose: () => void;
  onSend?: SendFeedback;
  /** Stories: start with a note written / a face picked / a result shown. */
  initialText?: string;
  initialMood?: string | null;
  initialStatus?: { ok: boolean; text: string } | null;
}) {
  const [mood, setMood] = useState<string | null>(initialMood);
  const [text, setText] = useState(initialText);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(initialStatus);
  const [sending, setSending] = useState(false);
  const fill = useAutofill();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setStatus(null);
  }

  const send = async () => {
    if (onSend) {
      setSending(true);
      setStatus(null);
      const r = await onSend({ mood, text });
      setSending(false);
      if (r.ok) {
        setStatus({ ok: true, text: 'Thanks! Sent to the ROAR team.' });
        setText('');
        setMood(null);
      } else setStatus({ ok: false, text: r.error });
      return;
    }
    const body = `ROAR feedback\nScreen: ${screenLabel}\n${mood ? `Feeling: ${mood}\n` : ''}\n${text}`.trim();
    try {
      if (navigator.share) {
        await navigator.share({ title: 'ROAR feedback', text: body });
        setStatus({ ok: true, text: 'Thanks! Sent.' });
      } else {
        await navigator.clipboard.writeText(body);
        setStatus({ ok: true, text: 'Copied — paste it into a text or email to send.' });
      }
      setText('');
      setMood(null);
    } catch {
      setStatus(null); // share sheet dismissed
    }
  };

  return (
    <Sheet open={open} onClose={onClose}>
      <Typography variant="h6">What do you think?</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        You're on <b>{screenLabel}</b>. Anything confusing, missing, or great?
      </Typography>
      <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 2 }}>
        {['😍', '🙂', '😐', '😕', '😤'].map((m) => (
          <ButtonBase
            key={m}
            onClick={() => setMood(m)}
            aria-pressed={mood === m}
            sx={{ fontSize: 30, width: 56, height: 56, borderRadius: 3, bgcolor: mood === m ? 'background.subtle' : 'transparent', outline: mood === m ? 2 : 0, outlineColor: 'primary.main' }}
          >
            {m}
          </ButtonBase>
        ))}
      </Stack>
      <InputBase
        multiline
        minRows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={fill(text, setText, SAMPLES.feedback)}
        placeholder="e.g. I'd want to see his record on teasers before tailing…"
        inputProps={{ 'aria-label': 'Your feedback', maxLength: 4000 }}
        sx={{ width: '100%', p: 1.5, borderRadius: 3, border: 1, borderColor: 'divider', fontSize: 15 }}
      />
      {status && (
        <Typography variant="body2" role="status" sx={{ mt: 1.5, color: status.ok ? 'tail.main' : 'error.main', fontWeight: 600 }}>
          {status.text}
        </Typography>
      )}
      {onSend && !status && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.25 }}>
          Goes to the ROAR team with the screen you're on and your @handle. Only the team can read it.
        </Typography>
      )}
      <Button fullWidth size="large" variant="contained" sx={{ mt: 2 }} disabled={(!text.trim() && !mood) || sending} onClick={() => void send()}>
        {sending ? 'Sending…' : 'Send feedback'}
      </Button>
    </Sheet>
  );
}

// ---- Add to Home Screen --------------------------------------------------------------------

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start', mt: 1.25 }}>
      <Box sx={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: '#fff', fontSize: 13, fontWeight: 800 }}>{n}</Box>
      <Typography variant="body2" sx={{ pt: '3px' }}>{children}</Typography>
    </Stack>
  );
}

/** How to put ROAR on the Home Screen: iPhone steps, or Chrome's Install button when it offers one. */
export function InstallSheet({ open, onClose, platform, onInstall }: {
  open: boolean;
  onClose: () => void;
  platform: InstallPlatform;
  /** Chrome's one-tap install, when available. */
  onInstall?: () => Promise<void>;
}) {
  return (
    <Sheet open={open} onClose={onClose}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1 }}>
        <AppMark size={44} decorative />
        <Box>
          <Typography variant="h6">Add ROAR to your Home Screen</Typography>
          <Typography variant="caption" color="text.secondary">Opens full screen, like an app. Nothing to download.</Typography>
        </Box>
      </Stack>
      {platform === 'ios' ? (
        <>
          <Step n={1}>Open this page in <b>Safari</b>.</Step>
          <Step n={2}>
            Tap <b>Share</b> <IosShareRounded aria-label="(the share icon)" sx={{ fontSize: 17, verticalAlign: '-3px', color: 'primary.main' }} /> at the bottom of the screen.
          </Step>
          <Step n={3}>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</Step>
          <Step n={4}>Open ROAR from your Home Screen and log in once more — the Home Screen app keeps its own sign-in.</Step>
        </>
      ) : onInstall ? (
        <Typography variant="body2" sx={{ mt: 1 }}>Your browser can install ROAR in one tap.</Typography>
      ) : (
        <>
          <Step n={1}>Open the browser menu (<b>⋮</b> in Chrome).</Step>
          <Step n={2}>Tap <b>Add to Home screen</b> or <b>Install app</b>.</Step>
          <Step n={3}>Open ROAR from your Home Screen and log in once more.</Step>
        </>
      )}
      {onInstall && platform !== 'ios' ? (
        <Button fullWidth size="large" variant="contained" sx={{ mt: 2.5 }} onClick={() => void onInstall().then(onClose)}>
          Install ROAR
        </Button>
      ) : (
        <Button fullWidth size="large" variant="contained" sx={{ mt: 2.5 }} onClick={onClose}>
          Got it
        </Button>
      )}
    </Sheet>
  );
}
