/**
 * Foundations pages, read straight from the MUI themes in src/theme/theme.ts —
 * change a value there and these pages change with it. Nothing is retyped.
 */
import type { CSSProperties, ComponentType } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ThemeProvider, type Theme } from '@mui/material/styles';
import { darkTheme, lightTheme } from '../theme/theme';
import { ICONS } from './icons';

// ---- Colors -----------------------------------------------------------------------

/** Token → what it's for. The value is looked up in each theme. */
const COLOR_TOKENS: [token: string, use: string][] = [
  ['primary.main', 'Links, selected tab, send, the brand blue'],
  ['secondary.main', 'Quiet labels (lean, guest pick)'],
  ['tail.main', 'Tail, won, on track'],
  ['tail.contrastText', 'Text on tail'],
  ['fade.main', 'Fade, lost, live dot'],
  ['fade.contrastText', 'Text on fade'],
  ['engine.main', 'The Engine (line-move notes)'],
  ['engine.contrastText', 'Text on engine'],
  ['pending.main', 'Pending, ambiguous match, needs more'],
  ['background.default', 'Screen background'],
  ['background.subtle', 'Cards, quote boxes, round buttons'],
  ['text.primary', 'Body text'],
  ['text.secondary', 'Secondary text, captions'],
  ['text.disabled', 'Disabled, placeholders'],
  ['divider', 'Hairlines between rows'],
];

const get = (t: Theme, token: string) => token.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t.palette) as string;

function Swatch({ theme, token }: { theme: Theme; token: string }) {
  const value = get(theme, token);
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', p: 1, bgcolor: theme.palette.background.default, color: theme.palette.text.primary, borderRadius: 2 }}>
      <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: value, border: `1px solid ${theme.palette.divider}`, flexShrink: 0 }} />
      <Typography variant="mono" sx={{ fontSize: 12.5 }}>{value}</Typography>
    </Stack>
  );
}

export function ColorPalette() {
  return (
    <ThemeProvider theme={lightTheme}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1.2fr) 1fr 1fr', border: 1, borderColor: 'divider', borderRadius: 3, overflow: 'hidden' }}>
        {['Token', 'Light', 'Dark'].map((h, i) => (
          <Box key={h} sx={{ px: 1.5, py: 1, fontWeight: 700, fontSize: 13, bgcolor: i === 2 ? darkTheme.palette.background.default : 'background.subtle', color: i === 2 ? darkTheme.palette.text.primary : 'text.primary' }}>{h}</Box>
        ))}
        {COLOR_TOKENS.map(([token, use]) => (
          <Box key={token} sx={{ display: 'contents' }}>
            <Box sx={{ px: 1.5, py: 1, borderTop: 1, borderColor: 'divider' }}>
              <Typography variant="mono" component="div" sx={{ fontSize: 13 }}>{token}</Typography>
              <Typography variant="caption" color="text.secondary">{use}</Typography>
            </Box>
            <Box sx={{ px: 0.5, py: 0.5, borderTop: 1, borderColor: 'divider' }}><Swatch theme={lightTheme} token={token} /></Box>
            <Box sx={{ px: 0.5, py: 0.5, borderTop: 1, borderColor: darkTheme.palette.divider, bgcolor: darkTheme.palette.background.default }}><Swatch theme={darkTheme} token={token} /></Box>
          </Box>
        ))}
      </Box>
    </ThemeProvider>
  );
}

// ---- Typography ----------------------------------------------------------------------

const VARIANTS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'subtitle1', 'subtitle2', 'body1', 'body2', 'button', 'caption', 'overline', 'mono'] as const;

const SAMPLE: Partial<Record<(typeof VARIANTS)[number], string>> = {
  h4: 'Ravens +3.5',
  h5: 'Ravens +3.5',
  h6: 'Opening DraftKings',
  subtitle1: 'What people are saying',
  subtitle2: 'Best line · DraftKings',
  body1: 'Got +3.5 at -110 before it dipped to 3 at a couple books.',
  body2: 'Said on air: Ravens +3.5',
  button: 'Continue to DraftKings',
  caption: 'Sample prices until TheRundown is connected.',
  overline: 'The case, from the show',
  mono: '+3.5 -110 · 24–17',
};

const px = (v: unknown, base = 16) => (typeof v === 'number' ? `${v}px` : typeof v === 'string' && v.endsWith('rem') ? `${Math.round(parseFloat(v) * base * 10) / 10}px` : String(v ?? 'size set where used'));

export function TypeScale() {
  const t = lightTheme.typography;
  return (
    <ThemeProvider theme={lightTheme}>
      <Stack sx={{ border: 1, borderColor: 'divider', borderRadius: 3, overflow: 'hidden' }}>
        {VARIANTS.map((v) => {
          const s = t[v] as CSSProperties;
          const family = String(s.fontFamily ?? t.fontFamily).split(',')[0].replace(/"/g, '');
          return (
            <Stack key={v} direction="row" spacing={2} sx={{ px: 2, py: 1.5, borderTop: 1, borderColor: 'divider', '&:first-of-type': { borderTop: 0 }, alignItems: 'baseline' }}>
              <Box sx={{ width: 170, flexShrink: 0 }}>
                <Typography variant="mono" component="div" sx={{ fontSize: 13 }}>{v}</Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  {family} · {px(s.fontSize)} · {String(s.fontWeight ?? 400)}
                  {s.lineHeight ? ` · lh ${s.lineHeight}` : ''}
                  {s.letterSpacing ? ` · ${s.letterSpacing}` : ''}
                </Typography>
              </Box>
              <Typography variant={v} component="div" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{SAMPLE[v] ?? 'Follow the bets'}</Typography>
            </Stack>
          );
        })}
      </Stack>
    </ThemeProvider>
  );
}

// ---- Spacing, shape, icons -------------------------------------------------------------

const STEPS = [0.5, 1, 1.5, 2, 2.5, 3, 4];

export function SpacingScale() {
  return (
    <ThemeProvider theme={lightTheme}>
      <Stack spacing={1}>
        {STEPS.map((n) => (
          <Stack key={n} direction="row" spacing={2} sx={{ alignItems: 'center' }}>
            <Typography variant="mono" sx={{ width: 190, flexShrink: 0, fontSize: 13 }}>spacing({n}) = {lightTheme.spacing(n)}</Typography>
            <Box sx={{ height: 16, width: lightTheme.spacing(n), bgcolor: 'primary.main', borderRadius: 0.5 }} />
          </Stack>
        ))}
        <Typography variant="body2" sx={{ pt: 1 }}>
          Corner radius <Box component="code">shape.borderRadius</Box> = {lightTheme.shape.borderRadius}px. Buttons and chips are pills.
        </Typography>
      </Stack>
    </ThemeProvider>
  );
}

export function IconGrid() {
  const entries = Object.entries(ICONS) as [string, ComponentType<{ sx?: object }>][];
  return (
    <ThemeProvider theme={lightTheme}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 1 }}>
        {entries.map(([name, Icon]) => (
          <Stack key={name} spacing={0.5} sx={{ alignItems: 'center', p: 1.25, borderRadius: 2, bgcolor: 'background.subtle', color: 'text.primary' }}>
            <Icon sx={{ fontSize: 26 }} />
            <Typography variant="caption" sx={{ fontSize: 11, textAlign: 'center', overflowWrap: 'anywhere' }}>{name}</Typography>
          </Stack>
        ))}
      </Box>
    </ThemeProvider>
  );
}
