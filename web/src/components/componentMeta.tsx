/**
 * Shared setup for the Components/* story files: a 390px card, the width of
 * the phone, so pieces render at the size they ship at. Spread it into a
 * default export that spells out its own title:
 *   export default { title: 'Components/Bets', ...componentMeta } satisfies Meta;
 */
import type { ReactNode } from 'react';
import type { Meta } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

export const componentMeta = {
  decorators: [(Story) => <Box sx={{ width: 390, bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 3, py: 1 }}><Story /></Box>],
} satisfies Omit<Meta, 'title'>;

/** Horizontal page padding, like inside a screen. */
export const pad = (node: ReactNode) => <Box sx={{ px: 2 }}>{node}</Box>;

/** A small caption above a variant. */
export function Label({ children, first = false }: { children: ReactNode; first?: boolean }) {
  return (
    <Typography variant="overline" color="text.secondary" component="div" sx={{ px: 2, mt: first ? 0 : 2.5 }}>
      {children}
    </Typography>
  );
}
