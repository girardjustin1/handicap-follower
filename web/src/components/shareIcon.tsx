import { createSvgIcon } from '@mui/material/utils';

/**
 * The app's share icon: an arrow up out of an open tray, drawn as a line icon (our own SVG —
 * MUI's IosShare is a closed box). Used by every share button; the iOS install steps keep
 * IosShareRounded, because there it pictures Safari's own Share button.
 */
export const ShareIcon = createSvgIcon(
  <g fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 15.5V3.5" />
    <path d="M7.5 8L12 3.5 16.5 8" />
    <path d="M4 14.5v4A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5v-4" />
  </g>,
  'Share',
);
