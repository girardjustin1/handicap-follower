import { create } from 'storybook/theming/create';
import { ROAR_LOGO_WHITE } from './roar-logo';

/**
 * ROAR's Storybook chrome: the sidebar, toolbar and docs pages wear the product's own
 * colours, so the library reads as part of ROAR and not as a developer tool.
 *
 *   - Sidebar: ROAR Ink (#090B12, the dark app background) with the white brush wordmark.
 *     Rows are the dark theme's secondary text (#9AA3B5); the selected row carries the
 *     brand blue (#2F4BFF) as a bar, with the dark theme's lighter blue (#7D93FF) for its icon.
 *   - Content: the light app. White surfaces on the theme's subtle grey (#F2F4F8),
 *     borders #ECEEF3, text #0E1220.
 *
 * The theme below sets what Storybook's theme API reaches. The sidebar's text, hover and
 * selected states are finished in manager-head.html, because one Storybook theme cannot
 * pair a dark sidebar with a light content area.
 *
 * roar-logo.ts is src/assets/brand/roar-wordmark.svg with a white fill, inlined as a data
 * URI. If the wordmark changes, regenerate it from that file.
 */
export const ROAR_CHROME = {
  navBg: '#090B12',
  navText: '#9AA3B5',
  navDivider: '#23283A',
  navActive: '#2F4BFF',
  navActiveSoft: '#7D93FF',
  canvas: '#F2F4F8',
  surface: '#FFFFFF',
  border: '#ECEEF3',
  text: '#0E1220',
  textMuted: '#69728A',
} as const;

export const ROAR_FONT = '"Inter Variable", Inter, -apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
export const ROAR_MONO = '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace';

/** Manager (sidebar + toolbar) theme. */
export const roarManagerTheme = (brandTitle: string) =>
  create({
    base: 'light',
    brandTitle,
    brandUrl: './',
    brandTarget: '_self',
    brandImage: ROAR_LOGO_WHITE,

    fontBase: ROAR_FONT,
    fontCode: ROAR_MONO,

    colorPrimary: ROAR_CHROME.navActive,
    colorSecondary: ROAR_CHROME.navActive,

    appBg: ROAR_CHROME.navBg,
    appContentBg: ROAR_CHROME.surface,
    appPreviewBg: ROAR_CHROME.canvas,
    appBorderColor: ROAR_CHROME.border,
    appBorderRadius: 8,

    textColor: ROAR_CHROME.text,
    textInverseColor: '#ffffff',
    textMutedColor: ROAR_CHROME.textMuted,

    barBg: ROAR_CHROME.surface,
    barTextColor: ROAR_CHROME.textMuted,
    barHoverColor: ROAR_CHROME.text,
    barSelectedColor: ROAR_CHROME.navActive,

    inputBg: ROAR_CHROME.surface,
    inputBorder: '#D9DDE6',
    inputTextColor: ROAR_CHROME.text,
    inputBorderRadius: 8,
  });

/** Docs pages theme: the light app's colours and Inter. */
export const roarDocsTheme = create({
  base: 'light',
  fontBase: ROAR_FONT,
  fontCode: ROAR_MONO,
  colorPrimary: ROAR_CHROME.navActive,
  colorSecondary: ROAR_CHROME.navActive,
  appBg: ROAR_CHROME.canvas,
  appContentBg: ROAR_CHROME.surface,
  appPreviewBg: ROAR_CHROME.surface,
  appBorderColor: ROAR_CHROME.border,
  appBorderRadius: 12,
  textColor: ROAR_CHROME.text,
  textMutedColor: ROAR_CHROME.textMuted,
});
