/**
 * The handicapper roster: every handicapper in the database, drawn with the same parts the app's
 * profile screen uses (banner, photo, name, handle, tagline, bio, sources, record).
 *
 * Text, sources and records come from roster.data.ts (generated from the database). Photos and
 * banners ship with the app and are joined by slug in rosterModel.ts, exactly as live/cappers.ts does it.
 */
import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import { PersonAvatar } from '../../components/social';
import { ROSTER_READ_ON } from './roster.data';
import { ROSTER_BY_DAY, ROSTER_ENTRIES, ROSTER_TOTALS, day, has, num, type RosterEntry } from './rosterModel';
import { BLUE, INK, LINE, MONO, MUTED, StatRow, TEXT } from './ui';

/* ------------------------------------------------------------------- Stats --- */

export function RosterStats() {
  const t = ROSTER_TOTALS;
  return (
    <StatRow
      dark
      stats={[
        { value: t.all, label: 'handicappers', note: `${t.written} with a written profile, ${t.stubs} placeholders` },
        { value: t.photos, label: 'profile photos', note: `and ${t.banners} banners, resized for the web` },
        { value: `${t.youtube} + ${t.x}`, label: 'on YouTube and on X', note: 'some are on both' },
        { value: num(t.picks), label: 'published picks', note: `${num(t.graded)} graded, ${num(t.pending)} not graded yet` },
      ]}
      caption={`Counted from the list below, which was read from the ROAR database on ${t.readOn}. A record counts confirmed picks only, so these totals are smaller than the “picks captured” figure on the Overview.`}
    />
  );
}

export function RosterGrowth() {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 2.5 }}>
      {ROSTER_BY_DAY.map((d) => (
        <Box key={d.day} sx={{ px: 1.75, py: 1, borderRadius: 2.5, bgcolor: '#fff', border: `1px solid ${LINE}`, minWidth: 96 }}>
          <Box sx={{ fontFamily: MONO, fontSize: 22, fontWeight: 700, lineHeight: 1, color: TEXT, fontVariantNumeric: 'tabular-nums' }}>+{d.count}</Box>
          <Box sx={{ mt: 0.75, fontSize: 13, fontWeight: 650, color: MUTED }}>{d.day}</Box>
        </Box>
      ))}
    </Box>
  );
}

/* -------------------------------------------------------------------- Card --- */

const SOURCE_NAME = { youtube: 'YouTube', x: 'X' } as const;

function SourceLink({ kind, label, url }: { kind: 'youtube' | 'x'; label: string; url: string }) {
  return (
    <Box
      component="a"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} on ${SOURCE_NAME[kind]} (opens in a new tab)`}
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.75, minHeight: 32, px: 1.25, borderRadius: 99,
        bgcolor: '#F2F4F8', color: TEXT, fontSize: 13.5, fontWeight: 650, textDecoration: 'none', maxWidth: '100%',
        '&:hover': { bgcolor: '#E6E9F1' },
        '&:focus-visible': { outline: `2px solid ${BLUE}`, outlineOffset: 2 },
      }}
    >
      {kind === 'youtube' ? <YouTube sx={{ fontSize: 18, color: '#FF0033' }} /> : <XIcon sx={{ fontSize: 15 }} />}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</Box>
    </Box>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <Box>
      <Box sx={{ fontFamily: MONO, fontVariantNumeric: 'tabular-nums', fontSize: 17, fontWeight: 700, lineHeight: 1.1, color: TEXT, whiteSpace: 'nowrap' }}>{value}</Box>
      <Box sx={{ mt: 0.5, fontSize: 12.5, color: MUTED }}>{label}</Box>
    </Box>
  );
}

export function RosterCard({ entry: e }: { entry: RosterEntry }) {
  const h = e.person;
  const graded = e.won + e.lost + e.push;
  // The same banner the profile screen draws: the image, or a gradient of the handicapper's colour.
  const banner = h.bannerUrl
    ? `center / cover no-repeat url("${h.bannerUrl}")`
    : `linear-gradient(135deg, ${h.hue} 0%, ${alpha(h.hue, 0.55)} 55%, #0E1220 100%)`;
  const heard = [
    e.episodes > 0 && `${num(e.episodes)} ${e.episodes === 1 ? 'show' : 'shows'} read`,
    e.appearances > 0 && `${num(e.appearances)} show ${e.appearances === 1 ? 'clip' : 'clips'}`,
    `Added ${day(e.addedOn)}`,
  ].filter(Boolean).join(' · ');
  return (
    <Box component="article" aria-label={h.name} sx={{ display: 'flex', flexDirection: 'column', bgcolor: '#fff', border: `1px solid ${LINE}`, borderRadius: 4, overflow: 'hidden', minWidth: 0 }}>
      <Box sx={{ position: 'relative', height: 92, background: banner }}>
        {e.stub && (
          <Box sx={{ position: 'absolute', left: 12, top: 12, px: 1, py: 0.25, borderRadius: 99, bgcolor: 'rgba(9,11,18,0.55)', color: '#fff', fontSize: 12, fontWeight: 700 }}>Placeholder</Box>
        )}
        <Box sx={{ position: 'absolute', right: 16, bottom: -28, borderRadius: 99, border: '4px solid #fff', lineHeight: 0 }}>
          <PersonAvatar person={h} size={64} />
        </Box>
      </Box>

      <Box sx={{ px: 2.25, pt: 1.75, pb: 2.25, display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <Box sx={{ pr: 10 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Box component="h3" sx={{ m: 0, fontSize: 18, lineHeight: 1.25, fontWeight: 800, letterSpacing: '-0.01em', color: TEXT, overflowWrap: 'anywhere' }}>{h.name}</Box>
            {h.verified && <VerifiedRounded role="img" aria-label="Verified" sx={{ fontSize: 18, color: BLUE, flexShrink: 0 }} />}
          </Box>
          <Box sx={{ fontSize: 14, color: MUTED, overflowWrap: 'anywhere' }}>{e.realHandle ? `@${h.handle}` : 'Handle to come'}</Box>
        </Box>

        <Box sx={{ mt: 1.25, fontSize: 14.5, fontWeight: 650, color: TEXT, lineHeight: 1.4 }}>{h.tagline}</Box>
        {h.bio && <Box sx={{ mt: 0.75, fontSize: 14, lineHeight: 1.5, color: '#3B4459', overflowWrap: 'anywhere' }}>{h.bio}</Box>}

        {h.sources.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
            {h.sources.map((s) => <SourceLink key={s.url} {...s} />)}
          </Box>
        )}

        <Box sx={{ flex: 1 }} />
        <Box sx={{ mt: 2, pt: 1.75, borderTop: `1px solid ${LINE}`, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
          <Fact value={graded > 0 ? `${e.won}–${e.lost}–${e.push}` : '—'} label={graded > 0 ? 'won–lost–push' : 'nothing graded yet'} />
          <Fact value={num(e.picks)} label={e.pending > 0 ? `picks · ${num(e.pending)} not graded yet` : e.picks === 1 ? 'pick' : 'picks'} />
        </Box>
        <Box sx={{ mt: 1.5, fontSize: 12.5, lineHeight: 1.5, color: MUTED }}>
          {e.sports.length > 0 && <Box sx={{ fontWeight: 700, color: '#3B4459', letterSpacing: '0.02em' }}>{e.sports.join(' · ')}</Box>}
          <Box>{heard}</Box>
        </Box>
      </Box>
    </Box>
  );
}

/* -------------------------------------------------------------------- Grid --- */

type Show = 'all' | 'written' | 'stub' | 'youtube' | 'x';
type Order = 'added' | 'picks' | 'name';

const SHOWS: { key: Show; label: string; test: (e: RosterEntry) => boolean }[] = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'written', label: 'Written profile', test: (e) => !e.stub },
  { key: 'stub', label: 'Placeholder', test: (e) => e.stub },
  { key: 'youtube', label: 'On YouTube', test: (e) => has(e, 'youtube') },
  { key: 'x', label: 'On X', test: (e) => has(e, 'x') },
];
const ORDERS: { key: Order; label: string }[] = [
  { key: 'added', label: 'Order added' },
  { key: 'picks', label: 'Most picks' },
  { key: 'name', label: 'A to Z' },
];

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={on}
      onClick={onClick}
      sx={{
        font: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer', minHeight: 36, px: 1.75, borderRadius: 99,
        border: `1px solid ${on ? INK : LINE}`, bgcolor: on ? INK : '#fff', color: on ? '#fff' : '#3B4459',
        '&:hover': { borderColor: on ? INK : '#B9C0D0' },
        '&:focus-visible': { outline: `2px solid ${BLUE}`, outlineOffset: 2 },
      }}
    >
      {children}
    </Box>
  );
}

export function RosterGrid() {
  const [show, setShow] = useState<Show>('all');
  const [order, setOrder] = useState<Order>('added');
  const list = useMemo(() => {
    const rows = ROSTER_ENTRIES.filter(SHOWS.find((s) => s.key === show)!.test);
    if (order === 'picks') return [...rows].sort((a, b) => b.picks - a.picks || a.name.localeCompare(b.name));
    if (order === 'name') return [...rows].sort((a, b) => a.name.localeCompare(b.name));
    return rows;
  }, [show, order]);

  return (
    <Box sx={{ my: 3 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 2 }}>
        <Box role="group" aria-label="Show" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {SHOWS.map((s) => (
            <Toggle key={s.key} on={show === s.key} onClick={() => setShow(s.key)}>
              {s.label} <Box component="span" sx={{ opacity: 0.6, fontFamily: MONO, fontWeight: 600 }}>{ROSTER_ENTRIES.filter(s.test).length}</Box>
            </Toggle>
          ))}
        </Box>
        <Box role="group" aria-label="Sort" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {ORDERS.map((o) => <Toggle key={o.key} on={order === o.key} onClick={() => setOrder(o.key)}>{o.label}</Toggle>)}
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
        {list.map((e) => <RosterCard key={e.slug} entry={e} />)}
      </Box>
      <Box aria-live="polite" sx={{ mt: 1.5, fontSize: 13.5, color: MUTED }}>
        Showing {list.length} of {ROSTER_ENTRIES.length}. Read from the ROAR database on {ROSTER_READ_ON}.
      </Box>
    </Box>
  );
}
