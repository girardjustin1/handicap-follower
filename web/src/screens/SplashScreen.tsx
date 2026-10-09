import { useContext } from 'react';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Pill } from '../components/authKit';
import { InPhoneFrame } from '../components/frame';
import { ROAR_BLUE, ROAR_INK } from '../components/Logo';
import welcomeArt from '../assets/brand/welcome-art.webp';
import welcomeStrokes from '../assets/brand/welcome-strokes.webp';

/** welcome-art.webp's shape (rendered from brand-final/roar-brush-rush-screen-art.svg, y 0–1580 of 2688). */
const ART_RATIO = '1520 / 1580';
/**
 * When the art is drawn narrower than the screen, the empty band on each side, in
 * container units: (container width − drawn width) / 2, drawn width = height × 1520/1580.
 * The mask fades the art out over 16px from its real edge (the wordmark starts just inside it).
 */
const GAP = 'calc((100cqw - 100cqh * 1520 / 1580) / 2)';
const EDGE_FADE = `linear-gradient(90deg, transparent ${GAP}, #000 calc(${GAP} + 16px), #000 calc(100% - ${GAP} - 16px), transparent calc(100% - ${GAP}))`;
/**
 * The strokes run off the art's top edge. When something sits above it (the frame's fake
 * status bar, or a notch's safe area) fade that edge instead of cutting it. With no inset
 * (a browser tab) the stop is 0 and nothing fades.
 */
const topFade = (framed: boolean) => `linear-gradient(180deg, transparent 0, #000 ${framed ? '32px' : 'calc(env(safe-area-inset-top) * 0.6)'})`;

/**
 * First screen for anyone signed out. One way in: the next screen works out from
 * the phone number or email whether you're new or coming back.
 *
 * Always dark, whatever the app theme. The brush art (ROAR wordmark, the sample pick
 * card, TAIL/FADE, the book chips) is one decorative image; the words are live text.
 * The art sits at the top at full width; the headline follows it and the buttons sit at
 * the bottom, with any spare height between. On short phones the art scales down (its
 * side edges fade out) and never covers the headline or the buttons.
 */
export function SplashScreen({ onStart, onLogin }: {
  onStart?: () => void;
  /** "I already have an account" — goes to the same screen; it's there for reassurance. */
  onLogin?: () => void;
}) {
  // In the desktop/Storybook phone frame, cover its dark-on-light fake status bar with a light one.
  const framed = useContext(InPhoneFrame);
  return (
    <Box sx={{ position: 'absolute', inset: 0, zIndex: 1, bgcolor: ROAR_INK, color: '#fff', display: 'flex', flexDirection: 'column', overflow: 'hidden', pt: framed ? 0 : 'env(safe-area-inset-top)', containerType: 'size', containerName: 'roar-welcome' }}>
      {/* Brush strokes in the bottom corners, behind the buttons. */}
      <Box component="img" src={welcomeStrokes} alt="" aria-hidden sx={{ position: 'absolute', left: 0, bottom: 0, width: '100%', display: 'block', pointerEvents: 'none', userSelect: 'none' }} />
      {framed && (
        <Stack aria-hidden direction="row" sx={{ justifyContent: 'space-between', px: 4, pt: 1.75, pb: 0.5, flexShrink: 0, position: 'relative' }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>9:41</Typography>
          <Typography variant="body2" sx={{ fontWeight: 700, letterSpacing: 2 }}>▪▪▪ ◒ ▭</Typography>
        </Stack>
      )}

      {/* Full width at its own shape when there's room; shrinks first when there isn't. A size
          container, so the image can tell when it's being drawn narrower than the screen. */}
      <Box sx={{ flex: '0 1 auto', width: '100%', aspectRatio: ART_RATIO, minHeight: 0, position: 'relative', containerType: 'size' }}>
        <Box
          component="img"
          src={welcomeArt}
          alt=""
          aria-hidden
          draggable={false}
          sx={{
            display: 'block',
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            // Pinned to the top: the strokes run off the top edge, as in the reference.
            objectPosition: '50% 0%',
            userSelect: 'none',
            // Shorter than the art at full width: it's drawn narrower, so fade its side
            // edges into the background instead of showing where the strokes are cut.
            // (1530, not 1520: at full width the ratio is equal, give or take rounding.)
            maskImage: topFade(framed),
            '@container (min-aspect-ratio: 1530 / 1580)': { maskImage: `${topFade(framed)}, ${EDGE_FADE}`, maskComposite: 'intersect' },
            animation: 'roarArtIn 700ms cubic-bezier(.2,.7,.2,1) both',
            '@keyframes roarArtIn': { from: { opacity: 0, transform: 'translateY(14px) scale(0.985)' }, to: { opacity: 1, transform: 'none' } },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        />
      </Box>

      <Box sx={{ flexShrink: 0, position: 'relative', px: 3, pt: 1 }}>
        {/* Three beats, one per line: the call → the line → the conversation. */}
        <Typography component="h1" sx={{ fontSize: 42, fontWeight: 800, lineHeight: 1.02, letterSpacing: '-0.04em', '@container roar-welcome (max-height: 700px)': { fontSize: 38 } }}>
          Hear the call. <br />Check the line. <br />Tail or fade.
        </Typography>
        <Typography sx={{ mt: 1.75, fontSize: 17, lineHeight: 1.4, fontWeight: 500, color: 'rgba(255,255,255,0.75)', maxWidth: 330 }}>
          Find the picks, compare the lines, and follow every result.
        </Typography>
      </Box>

      {/* Spare height goes here, between the words and the buttons. */}
      <Box sx={{ flex: '1 0 24px' }} />

      <Box sx={{ flexShrink: 0, position: 'relative', px: 3, pb: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <Pill tone="brand" fullWidth onClick={onStart} sx={{ height: 56, fontSize: 18, fontWeight: 800 }}>Get started</Pill>
        {onLogin && (
          <Box sx={{ textAlign: 'center', mt: 1.25 }}>
            <Link
              component="button"
              type="button"
              onClick={onLogin}
              underline="always"
              sx={{ color: '#fff', fontSize: 16, fontWeight: 700, py: 1, textDecorationColor: ROAR_BLUE, textDecorationThickness: 2, textUnderlineOffset: 5, '&:focus-visible': { outline: '2px solid #fff', outlineOffset: 2, borderRadius: 1 } }}
            >
              I already have an account
            </Link>
          </Box>
        )}
      </Box>
    </Box>
  );
}
