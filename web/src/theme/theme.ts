import { createTheme, type Theme } from '@mui/material/styles';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';

declare module '@mui/material/styles' {
  interface Palette {
    tail: Palette['primary'];
    fade: Palette['primary'];
    engine: Palette['primary'];
    pending: Palette['primary'];
  }
  interface PaletteOptions {
    tail?: PaletteOptions['primary'];
    fade?: PaletteOptions['primary'];
    engine?: PaletteOptions['primary'];
    pending?: PaletteOptions['primary'];
  }
  interface TypeBackground {
    subtle: string;
  }
  interface TypographyVariants {
    mono: React.CSSProperties;
  }
  interface TypographyVariantsOptions {
    mono?: React.CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    mono: true;
  }
}

declare module '@mui/material/Chip' {
  interface ChipPropsColorOverrides {
    tail: true;
    fade: true;
    engine: true;
    pending: true;
  }
}

declare module '@mui/material/Button' {
  interface ButtonPropsColorOverrides {
    tail: true;
    fade: true;
  }
}

export const MONO = '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace';

function build(mode: 'light' | 'dark'): Theme {
  const dark = mode === 'dark';
  const base = createTheme({
    shape: { borderRadius: 6 },
    typography: {
      fontFamily: '"Inter Variable", -apple-system, system-ui, sans-serif',
      h4: { fontWeight: 800, letterSpacing: '-0.02em' },
      h5: { fontWeight: 800, letterSpacing: '-0.02em' },
      h6: { fontWeight: 700, letterSpacing: '-0.01em' },
      subtitle1: { fontWeight: 700 },
      subtitle2: { fontWeight: 700 },
      body1: { fontSize: 15, lineHeight: 1.45 },
      body2: { fontSize: 14, lineHeight: 1.45 },
      caption: { fontSize: 12.5 },
      mono: { fontFamily: MONO, fontVariantNumeric: 'tabular-nums', fontWeight: 600 },
    },
    palette: {
      mode,
      primary: { main: dark ? '#7D93FF' : '#2F4BFF' },
      secondary: { main: dark ? '#B9C2D9' : '#5B6478' },
      tail: { main: dark ? '#34D399' : '#0E9F6E', contrastText: '#fff' },
      fade: { main: dark ? '#FB7185' : '#E0364F', contrastText: '#fff' },
      engine: { main: '#D7F45B', contrastText: '#1A1F00' },
      pending: { main: dark ? '#FBBF24' : '#B7791F', contrastText: '#000' },
      background: dark
        ? { default: '#0B0D12', paper: '#0B0D12', subtle: '#171A22' }
        : { default: '#FFFFFF', paper: '#FFFFFF', subtle: '#F2F4F8' },
      divider: dark ? 'rgba(255,255,255,0.08)' : '#ECEEF3',
      text: dark ? { primary: '#F1F3F8', secondary: '#9AA3B5' } : { primary: '#0E1220', secondary: '#69728A' },
    },
  });

  return createTheme(base, {
    components: {
      MuiCssBaseline: { styleOverrides: { body: { WebkitFontSmoothing: 'antialiased' } } },
      MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { textTransform: 'none', fontWeight: 700, borderRadius: 999 } },
      },
      MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
      MuiIconButton: {
        styleOverrides: { root: { '&.MuiIconButton-sizeMedium': { background: base.palette.background.subtle } } },
      },
      MuiBottomNavigationAction: {
        styleOverrides: {
          root: { minWidth: 0, color: base.palette.text.disabled, '&.Mui-selected': { color: base.palette.primary.main } },
          label: { fontWeight: 600, fontSize: 11, '&.Mui-selected': { fontSize: 11 } },
        },
      },
    },
  });
}

export const lightTheme = build('light');
export const darkTheme = build('dark');
