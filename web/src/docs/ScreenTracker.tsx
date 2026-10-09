/**
 * Every screen and every state, generated from code so it can't drift:
 *   - rows come from the screen story files (src/screens/*.stories.tsx) and
 *     any concept story files (src/concepts/**), one row per story;
 *   - status and data notes come from ./status.ts;
 *   - the Prototype column comes from the prototype manifest.
 */
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { PROTOTYPE_TITLE, SCREENS } from '../prototype/manifest';
import { CONCEPT_STATUS, SCREEN_STATUS, STATUSES, type ScreenStatus } from './status';
import { AppTheme, SbLink, StatusChip, storiesOf, storyHref, storyId, type StoryModule } from './DocsKit';

const screenModules = import.meta.glob<StoryModule>('../screens/*.stories.tsx', { eager: true });
const conceptModules = import.meta.glob<StoryModule>('../concepts/**/*.stories.tsx', { eager: true });

/** Same order as the sidebar (.storybook/preview.tsx). */
const TAB_ORDER = ['Login & sign-up', 'Board', 'Cappers', 'Feed', 'Account', 'Top bar'];
const SCREEN_ORDER = ['Login & sign-up', 'Board', 'Game', 'Cappers', 'Profile', 'Feed', 'Bet idea', 'Comments', 'Search', 'Account', 'Saved', 'Personal information', 'Security', 'Favorites', 'Privacy', 'Review queue', 'Inbox'];
const rank = (list: string[], v: string) => (list.includes(v) ? list.indexOf(v) : list.length);

export interface TrackerRow {
  tab: string;
  screen: string;
  file: string;
  state: string;
  storyId: string;
  status: ScreenStatus;
  prototypeId?: string;
}

const MISSING: ScreenStatus = { status: 'Designed', real: 'sample', data: 'No entry in src/docs/status.ts yet.' };

export function trackerRows(): TrackerRow[] {
  const rows: TrackerRow[] = [];
  for (const [path, mod] of Object.entries(screenModules)) {
    const file = path.split('/').pop()!.replace('.stories.tsx', '');
    const [, tab, screen] = mod.default.title.split('/');
    for (const s of storiesOf(mod)) {
      const proto = SCREENS.find((e) => e.file === file && e.story === s.exportName);
      rows.push({ tab, screen, file, state: s.name, storyId: s.id, status: SCREEN_STATUS[file] ?? MISSING, prototypeId: proto && storyId(PROTOTYPE_TITLE, proto.id) });
    }
  }
  // Stable sort: stories keep their file order inside each screen.
  rows.sort((a, b) => rank(TAB_ORDER, a.tab) - rank(TAB_ORDER, b.tab) || rank(SCREEN_ORDER, a.screen) - rank(SCREEN_ORDER, b.screen));
  for (const [path, mod] of Object.entries(conceptModules)) {
    const file = path.split('/').pop()!.replace('.stories.tsx', '');
    const parts = mod.default.title.split('/');
    for (const s of storiesOf(mod)) {
      rows.push({ tab: 'Concepts', screen: parts.slice(1).join(' / '), file, state: s.name, storyId: s.id, status: CONCEPT_STATUS });
    }
  }
  return rows;
}

const REAL_LABEL = { real: 'Real', mixed: 'Real + sample', sample: 'Sample' } as const;

export function ScreenTracker() {
  const rows = trackerRows();
  const screens = new Set(rows.map((r) => `${r.tab}/${r.screen}`));
  const byStatus = STATUSES.map((s) => [s, new Set(rows.filter((r) => r.status.status === s).map((r) => `${r.tab}/${r.screen}`)).size] as const);
  return (
    <AppTheme>
      <Stack direction="row" spacing={3} sx={{ flexWrap: 'wrap', rowGap: 1, mb: 2 }}>
        <Typography variant="body2"><b>{screens.size}</b> screens</Typography>
        <Typography variant="body2"><b>{rows.length}</b> states</Typography>
        <Typography variant="body2"><b>{rows.filter((r) => r.prototypeId).length}</b> with a Prototype jump link</Typography>
        {byStatus.map(([s, n]) => (
          <Stack key={s} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <StatusChip status={s} />
            <Typography variant="body2">{n}</Typography>
          </Stack>
        ))}
      </Stack>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ '& td, & th': { verticalAlign: 'top', fontSize: 13 } }}>
          <TableHead>
            <TableRow>
              {['Tab', 'Screen', 'State', 'Status', 'Data', 'Open'].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r, i) => {
              const firstOfScreen = i === 0 || rows[i - 1].screen !== r.screen || rows[i - 1].tab !== r.tab;
              return (
                <TableRow key={r.storyId} sx={firstOfScreen && i > 0 ? { '& td': { borderTop: 2, borderTopColor: 'divider' } } : undefined}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{firstOfScreen ? r.tab : ''}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{firstOfScreen ? r.screen : ''}</TableCell>
                  <TableCell>{r.state}</TableCell>
                  <TableCell>{firstOfScreen && <StatusChip status={r.status.status} />}</TableCell>
                  <TableCell sx={{ minWidth: 220 }}>
                    {firstOfScreen && (
                      <>
                        <b>{REAL_LABEL[r.status.real]}.</b> {r.status.data}
                      </>
                    )}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <SbLink href={storyHref(r.storyId)}>Story</SbLink>
                    {r.prototypeId && (
                      <>
                        {' · '}
                        <SbLink href={storyHref(r.prototypeId)}>Prototype</SbLink>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Box>
    </AppTheme>
  );
}
