import { useContext, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import SportsFootballRounded from '@mui/icons-material/SportsFootballRounded';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import { Pill } from '../components/authKit';
import { InPhoneFrame } from '../components/frame';

/** Wrapper that rotates; the inner box floats. Two transforms, so they don't fight. */
function Floater({ top, left, right, rotate, delay = 0, children }: { top: number | string; left?: number | string; right?: number | string; rotate: number; delay?: number; children: ReactNode }) {
  return (
    <Box sx={{ position: 'absolute', top, left, right, transform: `rotate(${rotate}deg)` }}>
      <Box
        sx={{
          animation: `hfSplashFloat 6s ease-in-out ${delay}s infinite`,
          '@keyframes hfSplashFloat': { '0%, 100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-9px)' } },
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

/**
 * First screen for anyone signed out. One way in: the next screen works out from
 * the phone number or email whether you're new or coming back.
 */
export function SplashScreen({ onStart, onLogin }: {
  onStart?: () => void;
  /** "I already have an account" — goes to the same screen; it's there for reassurance. */
  onLogin?: () => void;
}) {
  // In the desktop/Storybook phone frame, cover its dark-on-light fake status bar with a light one.
  const framed = useContext(InPhoneFrame);
  return (
    <Box sx={{ position: 'absolute', inset: 0, zIndex: 1, bgcolor: '#05060A', color: '#fff', display: 'flex', flexDirection: 'column', pt: framed ? 0 : 'env(safe-area-inset-top)' }}>
      {framed && (
        <Stack aria-hidden direction="row" sx={{ justifyContent: 'space-between', px: 4, pt: 1.75, pb: 0.5, flexShrink: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>9:41</Typography>
          <Typography variant="body2" sx={{ fontWeight: 700, letterSpacing: 2 }}>▪▪▪ ◒ ▭</Typography>
        </Stack>
      )}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 3, pt: 1.5, flexShrink: 0 }}>
        <SportsFootballRounded sx={{ fontSize: 22, color: '#7D93FF' }} />
        <Typography sx={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.02em' }}>handicap follower</Typography>
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
        <SplashObjects />
      </Box>
      <Box sx={{ flexShrink: 0, px: 3, pb: 'calc(24px + env(safe-area-inset-bottom))' }}>
        <Typography component="h1" sx={{ fontSize: 50, fontWeight: 800, lineHeight: 0.98, letterSpacing: '-0.04em' }}>
          Follow the bets, not the noise
        </Typography>
        <Pill tone="onDark" fullWidth onClick={onStart} sx={{ mt: 3.5 }}>Get started</Pill>
        {onLogin && (
          <Box sx={{ textAlign: 'center', mt: 2 }}>
            <Link component="button" type="button" onClick={onLogin} underline="always" sx={{ color: '#fff', fontSize: 15, fontWeight: 600, textUnderlineOffset: 3 }}>
              I already have an account
            </Link>
          </Box>
        )}
      </Box>
    </Box>
  );
}
