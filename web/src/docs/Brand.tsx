/**
 * The Foundations/Brand page's pieces: the ROAR wordmark and app mark in use, the
 * brand colors, the Welcome art, the four stories and the voice. The logo is the real
 * <Logo> component and the art is the real Welcome image, so nothing here is a copy.
 * The words follow brand-final/BRAND.md.
 */
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import { lightTheme } from '../theme/theme';
import { AppMark, Logo, LOGO_MIN_HEIGHT, ROAR_BLUE, ROAR_INK } from '../components/Logo';
import welcomeArt from '../assets/brand/welcome-art.webp';
import welcomeStrokes from '../assets/brand/welcome-strokes.webp';

function Frame({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={lightTheme}>{children}</ThemeProvider>;
}

function Tile({ dark, label, children }: { dark?: boolean; label: string; children: ReactNode }) {
  return (
    <Box sx={{ flex: 1, minWidth: 220 }}>
      <Box sx={{ height: 160, borderRadius: 3, display: 'grid', placeItems: 'center', bgcolor: dark ? ROAR_INK : '#fff', border: dark ? 0 : 1, borderColor: 'divider' }}>{children}</Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>{label}</Typography>
    </Box>
  );
}

/** Blue on light, white on dark — the only two ways the wordmark is drawn. */
export function BrandLogos() {
  return (
    <Frame>
      <Stack direction="row" sx={{ gap: 2, flexWrap: 'wrap' }}>
        <Tile label="Blue #2F4BFF on white and light surfaces (light theme default)"><Logo size={72} color={ROAR_BLUE} /></Tile>
        <Tile dark label="White on Ink #090B12 and dark surfaces (dark theme, Welcome)"><Logo size={72} color="#fff" /></Tile>
        <Tile label="App mark: the brush R on a blue rounded square (favicon, toasts)">
          <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-end' }}>
            <AppMark size={64} sx={{ borderRadius: '15px' }} />
            <AppMark size={40} sx={{ borderRadius: '10px' }} />
            <AppMark size={20} sx={{ borderRadius: '5px' }} />
          </Stack>
        </Tile>
      </Stack>
    </Frame>
  );
}

/** Sizes in use, down to the minimum. */
export function BrandSizes() {
  const sizes: [number, string][] = [
    [LOGO_MIN_HEIGHT, `Minimum · ${LOGO_MIN_HEIGHT}px tall`],
    [24, 'Top bar · 24px (every tab)'],
    [40, 'Large · 40px'],
    [64, 'Display · 64px'],
  ];
  return (
    <Frame>
      <Stack direction="row" sx={{ gap: 4, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {sizes.map(([h, label]) => (
          <Stack key={h} spacing={1}>
            <Logo size={h} color={ROAR_BLUE} />
            <Typography variant="caption" color="text.secondary">{label}</Typography>
          </Stack>
        ))}
      </Stack>
    </Frame>
  );
}

/** Keep clear space of half the wordmark's height on every side. */
export function BrandClearSpace() {
  const h = 64;
  return (
    <Frame>
      <Stack direction="row" spacing={3} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Box sx={{ p: `${h / 2}px`, outline: '1px dashed', outlineColor: ROAR_BLUE, bgcolor: 'rgba(47,75,255,0.06)', borderRadius: 1, display: 'inline-block' }}>
          <Box sx={{ outline: '1px solid rgba(47,75,255,0.35)' }}><Logo size={h} color={ROAR_BLUE} /></Box>
        </Box>
        <Typography variant="body2" sx={{ maxWidth: 360 }}>
          Clear space is half the wordmark's height on every side (the shaded band). Nothing else (text, icons,
          other marks, the edge of a card) goes inside it. In the top bar the 24px mark keeps at least 12px before the title.
        </Typography>
      </Stack>
    </Frame>
  );
}

const COLORS: [name: string, hex: string, use: string][] = [
  ['ROAR Blue', ROAR_BLUE, 'The wordmark, the Get started pill, links and selected states (theme primary.main in light mode).'],
  ['Ink', ROAR_INK, 'The Welcome screen and anything that carries the brush art. Darker than a plain black, never pure #000.'],
  ['White', '#FFFFFF', 'The wordmark on Ink, the pick card in the art, body text on dark.'],
];

export function BrandColors() {
  return (
    <Frame>
      <Stack direction="row" sx={{ gap: 2, flexWrap: 'wrap' }}>
        {COLORS.map(([name, hex, use]) => (
          <Box key={hex} sx={{ flex: 1, minWidth: 200, borderRadius: 3, overflow: 'hidden', border: 1, borderColor: 'divider' }}>
            <Box sx={{ height: 96, bgcolor: hex }} />
            <Box sx={{ p: 1.5 }}>
              <Typography variant="subtitle2">{name}</Typography>
              <Typography variant="mono" component="div" sx={{ fontSize: 13 }}>{hex}</Typography>
              <Typography variant="caption" color="text.secondary">{use}</Typography>
            </Box>
          </Box>
        ))}
      </Stack>
    </Frame>
  );
}

/** The Brush Rush art as the Welcome screen uses it: top graphic + bottom-corner strokes. */
export function BrandArt() {
  return (
    <Frame>
      <Stack direction="row" sx={{ gap: 3, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <Box sx={{ width: 300, borderRadius: 4, overflow: 'hidden', bgcolor: ROAR_INK, position: 'relative', pb: 2 }}>
          <Box component="img" src={welcomeArt} alt="The Brush Rush art: ROAR wordmark, a tilted Nick Kostos pick card for Ravens +3.5, a blue NK avatar, TAIL / FADE lettering and DraftKings and FanDuel chips over blue brush strokes." sx={{ width: '100%', display: 'block' }} />
          <Box component="img" src={welcomeStrokes} alt="" sx={{ width: '100%', display: 'block', mt: 2 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 260 }}>
          <Typography variant="body2">
            <b>welcome-art.webp</b> (780×811) is rendered from <code>brand-final/roar-brush-rush-screen-art.svg</code>, rows 0–1580 of 2688: the graphic only, without the
            headline that's baked into the SVG. <b>welcome-strokes.webp</b> (780×312) is rows 2080–2688, the bottom-corner strokes that sit behind the buttons.
          </Typography>
          <Typography variant="body2" sx={{ mt: 1.5 }}>
            Regenerate with <code>node scripts/render-welcome-art.mjs</code> in <code>web/</code>. In the app the art is decorative (<code>alt=""</code>); the
            headline and buttons are always live text.
          </Typography>
          <Typography variant="body2" sx={{ mt: 1.5 }}>
            The pick card in the art is a sample (Kostos, Ravens +3.5, DraftKings −110, FanDuel −108). Don't reuse it as if it were a real, current line.
          </Typography>
        </Box>
      </Stack>
    </Frame>
  );
}

const STORIES: [story: string, covers: string, inApp: string][] = [
  ['The call', 'Who made the pick, their reasoning, the original moment.', 'Bet idea › "The call" (the quote, the timestamp in the show, the reasons)'],
  ['The line', 'The odds, what moved, and when.', 'Bet idea › "The line" (every book\'s price); Game › spread chart'],
  ['The conversation', 'Who\'s tailing or fading, and why.', 'Bet idea › "The conversation"; the composer asks "Tail or fade? Make your case."'],
  ['The record', 'How the pick finished, and how it fits the handicapper\'s history.', 'Profile › Insights › "The record"; Game › "Final whistle."'],
];

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <Frame>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${head.length}, minmax(0, 1fr))`, border: 1, borderColor: 'divider', borderRadius: 3, overflow: 'hidden' }}>
        {head.map((h) => <Box key={h} sx={{ px: 1.5, py: 1, fontWeight: 700, fontSize: 13, bgcolor: 'background.subtle' }}>{h}</Box>)}
        {rows.map((r) => r.map((c, i) => (
          <Box key={`${r[0]}-${i}`} sx={{ px: 1.5, py: 1.25, borderTop: 1, borderColor: 'divider', fontSize: 14, fontWeight: i === 0 ? 700 : 400 }}>{c}</Box>
        )))}
      </Box>
    </Frame>
  );
}

export function BrandStories() {
  return <Table head={['Story', 'What it covers', 'Where it shows up']} rows={STORIES.map((s) => [...s])} />;
}

const LINES: [where: string, line: string, inApp: string][] = [
  ['Main tagline', 'Follow the call.', 'Page description; the prototype welcome sheet'],
  ['Brand promise', 'Every pick. On record.', 'Profile › Insights, under "The record"'],
  ['Product description', 'Expert picks. Live odds. Community takes.', 'Page description'],
  ['Welcome', '"Hear the call. Check the line. Tail or fade." / "Find the picks, compare the lines, and follow every result."', 'Welcome screen'],
  ['Daily roundup', '"The Daily ROAR"', 'Not built yet: a daily digest in the Inbox or a Feed header'],
  ['New-pick notification', '"Kostos called Ravens +3.5. See the reasoning and current line."', 'Live-show toast and Inbox alerts'],
  ['Community prompt', '"Tail or fade? Make your case."', 'Bet idea composer'],
  ['Results recap', '"Final whistle. Here\'s how the calls finished."', 'Game › bets, once the game is final'],
];

export function BrandLines() {
  return <Table head={['Use', 'Line', 'In the app']} rows={LINES.map((l) => [...l])} />;
}

const DO_DONT: [doIt: string, dont: string][] = [
  ['Kostos called Ravens +3.5. See the reasoning and current line.', '🔥🔥 LOCK OF THE CENTURY!!! Don\'t miss this one!!!'],
  ['Line moved: Ravens +3.5 is +3 at BetMGM. DraftKings still has +3.5.', 'The line is moving fast — act now!'],
  ['Final whistle. Here\'s how the calls finished.', 'Another massive win for ROAR nation!'],
  ['Tail or fade? Make your case.', 'Share your thoughts with the community.'],
];

const RULES: [doIt: string, dont: string][] = [
  ['Use the wordmark in blue on light or white on dark, at 16px tall or more.', 'Stretch it, outline it, add a shadow, or recolor it (no green, no gradients).'],
  ['Let the brush art and lettering bring the energy.', 'Set UI text, buttons or numbers in brush lettering.'],
  ['Back every claim with a source, a price, a timestamp or a result.', 'Promise wins, hype a pick, or show a number the data doesn\'t have.'],
  ['Say "the call" for the pick, the tail/fade and the outcome.', 'Call ROAR "Handicap Follower" anywhere a user can see it.'],
];

function DoDontRow({ doIt, dont }: { doIt: string; dont: string }) {
  return (
    <Box sx={{ display: 'contents' }}>
      <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(14,159,110,0.08)', borderLeft: '4px solid', borderColor: 'tail.main', fontSize: 14 }}>{doIt}</Box>
      <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(224,54,79,0.07)', borderLeft: '4px solid', borderColor: 'fade.main', fontSize: 14 }}>{dont}</Box>
    </Box>
  );
}

export function BrandDoDont({ kind = 'copy' }: { kind?: 'copy' | 'rules' }) {
  const rows = kind === 'copy' ? DO_DONT : RULES;
  return (
    <Frame>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
        <Typography variant="subtitle2" sx={{ color: 'tail.main' }}>Do</Typography>
        <Typography variant="subtitle2" sx={{ color: 'fade.main' }}>Don't</Typography>
        {rows.map(([d, n]) => <DoDontRow key={d} doIt={d} dont={n} />)}
      </Box>
    </Frame>
  );
}
