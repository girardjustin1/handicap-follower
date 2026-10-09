import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';
import { ROAR_ASPECT, ROAR_PATHS, ROAR_R_INDEX, ROAR_VIEWBOX } from '../assets/brand/roarWordmark';

/** Brand blue and ink. The theme's primary.main is the same blue in light mode. */
export const ROAR_BLUE = '#2F4BFF';
export const ROAR_INK = '#090B12';
/** The smallest height the wordmark is drawn at — below this the brush detail turns to mush. */
export const LOGO_MIN_HEIGHT = 16;

const sxList = (sx?: SxProps<Theme>) => (Array.isArray(sx) ? sx : sx ? [sx] : []);

/**
 * The ROAR brush wordmark, painted in currentColor. Blue on light surfaces, white on
 * dark ones: by default it follows the theme (brand blue in light mode, white in dark);
 * pass `color` to force one (e.g. `color="#fff"` on the always-dark Welcome screen).
 * `size` is the height in px; the width follows the mark's 1.69:1 shape.
 */
export function Logo({ size = 24, color, sx }: { size?: number; color?: string; sx?: SxProps<Theme> }) {
  const h = Math.max(size, LOGO_MIN_HEIGHT);
  return (
    <Box
      component="svg"
      role="img"
      aria-label="ROAR"
      viewBox={ROAR_VIEWBOX}
      sx={[
        (t: Theme) => ({ display: 'block', flexShrink: 0, height: h, width: h * ROAR_ASPECT, color: color ?? (t.palette.mode === 'dark' ? '#fff' : ROAR_BLUE) }),
        ...sxList(sx),
      ]}
    >
      <g fill="currentColor">
        {ROAR_PATHS.map((p) => <path key={p.transform} d={p.d} transform={p.transform} />)}
      </g>
    </Box>
  );
}

/**
 * The square app icon: the first brush "R" in white on a blue rounded square. For
 * places a square fits better than the wordmark (auth headers; same art as the favicon).
 * `decorative`: hidden from screen readers, for when "ROAR" is already written next to it.
 */
export function AppMark({ size = 40, decorative = false, sx }: { size?: number; decorative?: boolean; sx?: SxProps<Theme> }) {
  const r = ROAR_PATHS[ROAR_R_INDEX];
  return (
    <Box component="svg" {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'ROAR' })} viewBox="0 0 64 64" sx={[{ display: 'block', flexShrink: 0, width: size, height: size }, ...sxList(sx)]}>
      <rect width="64" height="64" rx="15" fill={ROAR_BLUE} />
      {/* The R's ink box is x 12–239, y 59–359 in wordmark units: scale to 42px tall, centred. */}
      <g fill="#fff" transform="translate(16.1 11) scale(0.14) translate(-12 -59)">
        <path d={r.d} transform={r.transform} />
      </g>
    </Box>
  );
}
