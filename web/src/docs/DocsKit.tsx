/**
 * Small helpers for the MDX pages under Overview, Foundations and Concepts:
 * the app theme around docs content, and links into other Storybook entries.
 */
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import { ThemeProvider } from '@mui/material/styles';
import { isExportStory, storyNameFromExport, toId } from 'storybook/internal/csf';
import { lightTheme } from '../theme/theme';
import type { Status } from './status';

/** Docs pages render outside story decorators, so they bring the app theme themselves. */
export function AppTheme({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={lightTheme}>{children}</ThemeProvider>;
}

/** Story id the way Storybook builds it from a title and an export name. */
export const storyId = (title: string, exportName: string) => toId(title, storyNameFromExport(exportName));

/**
 * Links open in the Storybook manager (the top window), not inside the docs
 * iframe. Relative, so they work locally and under /handicap-follower/storybook/.
 */
export const storyHref = (id: string) => `./?path=/story/${id}`;
export const docsHref = (title: string) => `./?path=/docs/${toId(title, 'docs')}`;

export function SbLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Box component="a" href={href} target="_top" sx={{ color: 'primary.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
      {children}
    </Box>
  );
}

export interface StoryModule {
  default: { title: string };
  __namedExportsOrder?: string[];
  [name: string]: unknown;
}

/** The stories in a CSF module, in file order: export name, display name, id. */
export function storiesOf(mod: StoryModule) {
  const title = mod.default.title;
  const names = mod.__namedExportsOrder ?? Object.keys(mod);
  return names
    .filter((key) => key !== 'default' && key !== '__namedExportsOrder' && isExportStory(key, mod.default as Parameters<typeof isExportStory>[1]))
    .map((key) => {
      const story = mod[key] as { name?: string };
      return { exportName: key, name: story.name ?? storyNameFromExport(key), id: storyId(title, key) };
    });
}

const STATUS_COLOR: Record<Status, 'default' | 'secondary' | 'primary' | 'tail'> = {
  Concept: 'default',
  Designed: 'secondary',
  'In prototype': 'primary',
  'Live data': 'tail',
};

export function StatusChip({ status }: { status: Status }) {
  return <Chip size="small" label={status} color={STATUS_COLOR[status]} variant={status === 'Concept' ? 'outlined' : 'filled'} />;
}
