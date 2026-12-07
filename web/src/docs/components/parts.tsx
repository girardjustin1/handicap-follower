/**
 * Blocks for the component guidance pages (Components › Overview and the six pages it lists),
 * on top of the hub's own (../hub/ui). Every guidance page has the same six parts, in the same
 * order: what it is for, anatomy, states and variants, do and don't, accessibility, live examples.
 */
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import { lightTheme } from '../../theme/theme';
import { BLUE, LINE, TEXT, Eyebrow, sb } from '../hub/ui';

export interface StateRow {
  state: string;
  /** What the code does in this state. */
  what: ReactNode;
  /** The story that shows it: its id and the name it has in the sidebar. Omit when there is none. */
  story?: { id: string; name: string };
}

/** Every state the code implements, each with the story that shows it, or a plain "No story". */
export function StateList({ rows }: { rows: StateRow[] }) {
  return (
    <Box sx={{ my: 3, overflow: 'hidden', borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}` }}>
      {rows.map((r, i) => (
        <Box key={r.state} sx={{ display: 'grid', columnGap: 3, rowGap: 0.5, px: 3, py: 2, gridTemplateColumns: { xs: '1fr', md: '190px 1fr 220px' }, alignItems: 'start', borderTop: i > 0 ? `1px solid ${LINE}` : 0 }}>
          <Box sx={{ fontSize: 15, fontWeight: 700, color: TEXT }}>{r.state}</Box>
          <Box sx={{ fontSize: 15 }}>{r.what}</Box>
          {r.story ? (
            <Box component="a" href={sb(r.story.id)} target="_top" sx={{ fontSize: 14, lineHeight: 1.4, fontWeight: 700, color: BLUE, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
              {r.story.name} <span aria-hidden="true">→</span>
            </Box>
          ) : (
            <Box sx={{ fontSize: 14, lineHeight: 1.4, color: '#8A93A8' }}>No story</Box>
          )}
        </Box>
      ))}
    </Box>
  );
}

/** Accessibility as two lists of facts: what the code does, and what it does not handle. */
export function A11y({ does, gaps }: { does: ReactNode[]; gaps: ReactNode[] }) {
  const list = (items: ReactNode[]) => (
    <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.5, fontSize: 15, color: '#3B4459', '& li + li': { mt: 1 } }}>
      {items.map((it, i) => <li key={i}>{it}</li>)}
    </Box>
  );
  return (
    <Box sx={{ my: 3, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
      <Box sx={{ p: 3, borderRadius: 3, bgcolor: '#fff', border: `1px solid ${LINE}` }}>
        <Eyebrow>What the code does</Eyebrow>
        {list(does)}
      </Box>
      <Box sx={{ p: 3, borderRadius: 3, bgcolor: 'rgba(183,121,31,0.08)', border: '1px solid rgba(183,121,31,0.25)' }}>
        <Eyebrow color="#8A5A12">Not handled</Eyebrow>
        {list(gaps)}
      </Box>
    </Box>
  );
}

/** Live stories side by side. Each child is an `Example`. */
export function Examples({ children }: { children: ReactNode }) {
  return <Box sx={{ my: 3, display: 'grid', gap: 3, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' } }}>{children}</Box>;
}

/**
 * One live story with its name above it and a link to the story itself. A tall story scrolls
 * inside its frame, so the page stays short enough to scan.
 */
export function Example({ title, story, children }: { title: string; story: string; children: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, mb: 1 }}>
        <Box component="h3" sx={{ m: 0, fontSize: 15, fontWeight: 700, color: TEXT }}>{title}</Box>
        <Box component="a" href={sb(story)} target="_top" sx={{ flexShrink: 0, fontSize: 13.5, fontWeight: 700, color: BLUE, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
          Open the story <span aria-hidden="true">→</span>
        </Box>
      </Box>
      {/* A story in a docs page inherits the page's text styles. Give it back the app's own (what
          CssBaseline sets on a story's canvas), and undo the page's rules for <b> and <p>. */}
      <Box
        sx={{
          '& .sbdocs-preview': { m: 0 },
          '& .docs-story': { maxHeight: 620, overflow: 'auto', color: lightTheme.palette.text.primary, ...lightTheme.typography.body1 },
          '& .docs-story b, & .docs-story strong': { color: 'inherit', fontWeight: 'bolder' },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
