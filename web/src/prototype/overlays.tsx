import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Slide from '@mui/material/Slide';
import Fade from '@mui/material/Fade';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ReceiptLongRounded from '@mui/icons-material/ReceiptLongRounded';
import type { Line } from '../domain/types';
import { BOOKS, fmtLine, fmtPrice } from '../domain/format';
import type { Toast } from './store';
import { AppMark } from '../components/Logo';

/** iOS-style push banner inside the phone. */
export function ToastBanner({ toast, onOpen, onClose }: { toast: Toast | null; onOpen?: (t: Toast) => void; onClose: () => void }) {
  return (
    <Slide in={!!toast} direction="down" mountOnEnter unmountOnExit>
      <Box sx={{ position: 'absolute', top: 44, left: 10, right: 10, zIndex: 20 }}>
        {toast && (
          <ButtonBase
            onClick={() => (toast.ideaId || toast.thread ? onOpen?.(toast) : onClose())}
            sx={{ width: '100%', textAlign: 'left', alignItems: 'flex-start', gap: 1.25, p: 1.5, borderRadius: 4, bgcolor: 'rgba(250,250,252,0.94)', backdropFilter: 'blur(16px)', boxShadow: '0 10px 30px rgba(14,18,32,0.18)', color: '#0E1220' }}
          >
            <AppMark size={36} decorative sx={{ borderRadius: '9px' }} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#69728A', letterSpacing: '0.02em' }}>ROAR</Typography>
                <Typography variant="caption" sx={{ color: '#69728A' }}>now</Typography>
              </Stack>
              <Typography variant="body2" sx={{ fontWeight: 800 }}>{toast.title}</Typography>
              <Typography variant="body2" sx={{ color: '#3D4459' }}>{toast.body}</Typography>
            </Box>
          </ButtonBase>
        )}
      </Box>
    </Slide>
  );
}

/** What tapping a book button does: hand the bet to the sportsbook app. */
export function HandoffSheet({ handoff, onClose, sample = true }: {
  handoff: { line: Line; selection: string } | null;
  onClose: () => void;
  /** Fixture prices (demo): the button only closes. Real prices: it opens the book's real link. */
  sample?: boolean;
}) {
  const b = handoff ? BOOKS[handoff.line.book] : null;
  const slip = handoff?.line.link.depth === 'slip';
  const teaser = handoff?.selection.includes('teaser');
  return (
    <>
      <Fade in={!!handoff}>
        <Box onClick={onClose} sx={{ position: 'absolute', inset: 0, bgcolor: 'rgba(14,18,32,0.4)', zIndex: 30 }} />
      </Fade>
      <Slide in={!!handoff} direction="up" mountOnEnter unmountOnExit>
        <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 31, bgcolor: 'background.default', borderRadius: '24px 24px 0 0', px: 2.5, pt: 1.25, pb: 4 }}>
          {handoff && b && (
            <>
              <Box sx={{ width: 40, height: 5, borderRadius: 3, bgcolor: 'divider', mx: 'auto', mb: 2 }} />
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                <Box sx={{ width: 48, height: 48, borderRadius: 3, bgcolor: b.color, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>{b.short}</Box>
                <Box>
                  <Typography variant="h6">Opening {b.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {slip ? 'Your bet will be waiting in the slip' : 'Opens the game — tap the line yourself'}
                  </Typography>
                </Box>
              </Stack>
              <Box sx={{ mt: 2.5, p: 2, borderRadius: 3, bgcolor: 'background.subtle' }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                  <ReceiptLongRounded sx={{ fontSize: 18, color: 'text.secondary' }} />
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>{slip ? 'BET SLIP' : 'FIND IN THE APP'}</Typography>
                </Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <Typography variant="subtitle1">{handoff.selection}</Typography>
                  <Typography variant="mono" sx={{ fontSize: 16 }}>
                    {handoff.line.line !== null && !teaser ? `${fmtLine(handoff.line.line)} ` : ''}
                    {fmtPrice(handoff.line.price)}
                  </Typography>
                </Stack>
                {teaser && (
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                    Books can't pre-load a teaser: add both legs, then switch the slip to Teaser.
                  </Typography>
                )}
              </Box>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
                {sample
                  ? `Prototype: the real app opens ${b.name} directly (it's a universal link on iPhone). Prices shown are sample data.`
                  : `Price from TheRundown when we last checked. Lines move: confirm it in ${b.name} before you bet.`}
              </Typography>
              <Button
                fullWidth
                variant="contained"
                size="large"
                onClick={onClose}
                {...(!sample && handoff.line.link.url ? { href: handoff.line.link.url, target: '_blank', rel: 'noopener noreferrer' } : {})}
                sx={{ mt: 1, bgcolor: b.color, '&:hover': { bgcolor: b.color } }}
              >
                Continue to {b.name}
              </Button>
              <Button fullWidth color="inherit" onClick={onClose} sx={{ mt: 1 }}>Not now</Button>
            </>
          )}
        </Box>
      </Slide>
    </>
  );
}
