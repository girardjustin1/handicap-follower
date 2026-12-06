/** Small data pictures for the front pages. Plain HTML and CSS, no chart library. */
import Box from '@mui/material/Box';
import { BLUE, INK } from './ui';
import { RELEASES_BY_DAY, REPO } from './facts';

/**
 * Releases per day as bars. One series, so no legend: the title names it. Each bar
 * carries its count as a label, so the picture reads without hover or colour.
 */
export function ReleaseBars() {
  const max = Math.max(...RELEASES_BY_DAY.map(([, c]) => c));
  return (
    <Box component="figure" sx={{ my: 3, mx: 0, p: { xs: 2.5, md: 3.5 }, borderRadius: 3, bgcolor: '#fff', border: '1px solid #E3E6EE' }}>
      <Box sx={{ fontSize: 15, fontWeight: 700, color: '#0E1220' }}>Releases to the live app, per day</Box>
      <Box sx={{ fontSize: 13.5, color: '#69728A' }}>{REPO.releases} releases on {REPO.releaseDays} days, {REPO.firstRelease} to {REPO.lastRelease}. Days with no release are not drawn.</Box>
      <Box role="img" aria-label={`Bar chart of releases per day: ${RELEASES_BY_DAY.map(([d, c]) => `${d}, ${c}`).join('; ')}.`} sx={{ mt: 3, display: 'grid', gridTemplateColumns: `repeat(${RELEASES_BY_DAY.length}, 1fr)`, columnGap: { xs: 0.75, md: 1.5 }, alignItems: 'end', height: 220 }}>
        {RELEASES_BY_DAY.map(([day, count]) => (
          <Box key={day} title={`${day}: ${count} release${count === 1 ? '' : 's'}`} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
            <Box sx={{ mb: 0.5, fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace', fontSize: 13, fontWeight: 700, color: '#0E1220' }}>{count}</Box>
            <Box sx={{ width: '100%', maxWidth: 44, height: `${(count / max) * 80}%`, minHeight: 4, borderRadius: '4px 4px 0 0', bgcolor: count === max ? BLUE : INK }} />
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${RELEASES_BY_DAY.length}, 1fr)`, columnGap: { xs: 0.75, md: 1.5 }, borderTop: '1px solid #E3E6EE', pt: 0.75 }}>
        {RELEASES_BY_DAY.map(([day]) => (
          <Box key={day} sx={{ textAlign: 'center', fontSize: { xs: 10.5, md: 12.5 }, color: '#69728A', whiteSpace: 'nowrap' }}>{day}</Box>
        ))}
      </Box>
      <Box component="figcaption" sx={{ mt: 1.5, fontSize: 13.5, color: '#69728A' }}>
        The blue bar is the busiest day. Source: <code>web/src/app/changelog.ts</code>, one entry per release.
      </Box>
    </Box>
  );
}

/* ---------------------------------------------------------------- System map --- */

interface MapNode {
  name: string;
  what: string;
  outside?: boolean;
}

const LANES: { title: string; note: string; nodes: MapNode[] }[] = [
  {
    title: 'Sources',
    note: 'Where the calls and the prices come from',
    nodes: [
      { name: 'YouTube', what: 'Show captions; Whisper when a show has none', outside: true },
      { name: 'X', what: 'Posts and bet-slip pictures, read-only', outside: true },
      { name: 'TheRundown', what: 'Games, lines at four books, play-by-play, box scores', outside: true },
    ],
  },
  {
    title: 'Engine',
    note: 'The same pipeline code on the Mac and in the cloud',
    nodes: [
      { name: 'Ingest + extract', what: 'Finds new shows and posts; Claude reads each pick' },
      { name: 'Match + load', what: 'Ties each leg to a real game and market' },
      { name: 'Grade + notify', what: 'Scores every pick, then sends alerts' },
    ],
  },
  {
    title: 'Data',
    note: 'Supabase: Postgres with row-level security',
    nodes: [
      { name: 'Postgres', what: 'Picks, legs, price history, games, people, review log' },
      { name: 'Edge Functions + cron', what: 'Live scores every 2 min; X checks four times an hour' },
      { name: 'Realtime', what: 'Pushes new picks, plays and scores to open screens' },
    ],
  },
  {
    title: 'Experience',
    note: 'One React codebase, three ways to run it',
    nodes: [
      { name: 'The app', what: 'roarbet.app, hosted on Vercel, login by Clerk' },
      { name: 'Prototype', what: 'The same app on sample data, no login' },
      { name: 'This Storybook', what: 'The same screens and components, every state' },
    ],
  },
];

/** The system as four lanes, left to right. Dark boxes are services outside ROAR. */
export function SystemMap() {
  return (
    <Box component="figure" sx={{ my: 3, mx: 0 }}>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' } }}>
        {LANES.map((lane, i) => (
          <Box key={lane.title} sx={{ position: 'relative', p: 2, borderRadius: 3, bgcolor: '#fff', border: '1px solid #E3E6EE' }}>
            <Box sx={{ fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace', fontSize: 11.5, fontWeight: 700, color: BLUE }}>{String(i + 1).padStart(2, '0')}</Box>
            <Box sx={{ mt: 0.5, fontSize: 18, fontWeight: 800, letterSpacing: '-0.01em', color: '#0E1220' }}>{lane.title}</Box>
            <Box sx={{ mt: 0.25, mb: 1.5, fontSize: 13, lineHeight: 1.35, color: '#69728A', minHeight: { md: 36 } }}>{lane.note}</Box>
            <Box sx={{ display: 'grid', gap: 1 }}>
              {lane.nodes.map((node) => (
                <Box key={node.name} sx={{ p: 1.5, borderRadius: 2, ...(node.outside ? { bgcolor: INK } : { bgcolor: '#F2F4F8' }) }}>
                  <Box sx={{ fontSize: 14.5, fontWeight: 700, color: node.outside ? '#fff' : '#0E1220' }}>{node.name}</Box>
                  <Box sx={{ mt: 0.25, fontSize: 12.5, lineHeight: 1.35, color: node.outside ? '#C6CCDA' : '#69728A' }}>{node.what}</Box>
                </Box>
              ))}
            </Box>
            {i < LANES.length - 1 && (
              <Box aria-hidden="true" sx={{ display: { xs: 'none', md: 'grid' }, position: 'absolute', zIndex: 1, top: 26, right: -17, width: 22, height: 22, placeItems: 'center', borderRadius: '50%', bgcolor: BLUE, color: '#fff', fontSize: 13, fontWeight: 800 }}>
                →
              </Box>
            )}
          </Box>
        ))}
      </Box>
      <Box component="figcaption" sx={{ mt: 1.25, fontSize: 13.5, color: '#69728A' }}>
        Data moves left to right. Dark boxes are outside services. Claude sits inside the engine’s extract step; Clerk and Vercel sit behind the app.
      </Box>
    </Box>
  );
}
