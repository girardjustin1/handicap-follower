import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { RecordBreakdown, RecordSlice } from '../domain/derive';
import { BET_TYPE_LABEL } from '../domain/format';
import { BottomSheet } from './settings';
import { srOnly } from './a11y';

/**
 * Where a capper's record comes from, from the Record tile on Insights: won vs lost by league
 * and by bet type. Losses grow left in red, wins grow right in green, from a centre line; bar
 * length is the number of bets, scaled to the biggest count in the section.
 */

/** Fewer graded bets than this and a row is faded and marked "small sample". */
const SMALL_SAMPLE = 10;
const BAR = 10;

const recordText = (s: Pick<RecordSlice, 'won' | 'lost' | 'push'>) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ''}`;
const pctText = (s: RecordSlice) => (s.winPct === null ? '—' : `${Math.round(s.winPct * 100)}%`);
const spoken = (label: string, s: RecordSlice) =>
  `${label}: ${s.won} won, ${s.lost} lost${s.push ? `, ${s.push} push` : ''}. ${s.winPct === null ? 'No win rate yet' : `${Math.round(s.winPct * 100)}% wins`}${s.graded < SMALL_SAMPLE ? ', small sample' : ''}.`;

type Row = { label: string; slice: RecordSlice };

/** Rounded only at the data end; the end at the centre line stays square. */
const barSx = (side: 'left' | 'right', width: string, faded: boolean) => ({
  height: BAR,
  width,
  minWidth: width === '0%' ? 0 : 3,
  bgcolor: side === 'left' ? 'fade.main' : 'tail.main',
  borderRadius: side === 'left' ? '4px 0 0 4px' : '0 4px 4px 0',
  opacity: faded ? 0.45 : 1,
  flexShrink: 0,
});

function RecordRow({ label, slice, max }: Row & { max: number }) {
  const faded = slice.graded < SMALL_SAMPLE;
  // Counts sit at each bar's outer end, so the bar gets the cell width minus room for the number.
  const w = (n: number) => (n ? `calc((100% - 30px) * ${n / max})` : '0%');
  const count = (n: number) => <Typography variant="mono" sx={{ fontSize: 12, color: 'text.secondary' }}>{n}</Typography>;
  return (
    <Box sx={{ mb: 1.5 }}>
      <Box sx={srOnly}>{spoken(label, slice)}</Box>
      <Box aria-hidden>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mb: 0.5 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {label}
            {faded && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500, fontSize: 12 }}> · small sample</Box>}
          </Typography>
          <Typography variant="mono" sx={{ fontSize: 13, color: 'text.secondary' }}>{recordText(slice)} · {pctText(slice)}</Typography>
        </Stack>
        <Stack direction="row" sx={{ alignItems: 'center' }}>
          <Stack direction="row" sx={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', gap: 0.75, pr: '2px' }}>
            {count(slice.lost)}
            <Box sx={barSx('left', w(slice.lost), faded)} />
          </Stack>
          {/* The centre line: even. */}
          <Box sx={{ width: 2, height: BAR + 8, bgcolor: 'text.secondary', opacity: 0.5, borderRadius: 1, flexShrink: 0 }} />
          <Stack direction="row" sx={{ flex: 1, alignItems: 'center', gap: 0.75, pl: '2px' }}>
            <Box sx={barSx('right', w(slice.won), faded)} />
            {count(slice.won)}
          </Stack>
        </Stack>
      </Box>
    </Box>
  );
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.slice.won, r.slice.lost)));
  return (
    <Box component="section" aria-label={title} sx={{ mt: 2.5 }}>
      <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>{title}</Typography>
      {rows.map((r) => <RecordRow key={r.label} {...r} max={max} />)}
    </Box>
  );
}

/** Lost ← | → Won, the two colours named once at the top. */
function Legend() {
  const swatch = (c: string) => <Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: c }} />;
  return (
    <Stack direction="row" aria-hidden sx={{ justifyContent: 'space-between', alignItems: 'center', mt: 2, px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'background.subtle' }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>{swatch('fade.main')}<Typography variant="caption" sx={{ fontWeight: 700 }}>← Lost</Typography></Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>centre = even</Typography>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}><Typography variant="caption" sx={{ fontWeight: 700 }}>Won →</Typography>{swatch('tail.main')}</Stack>
    </Stack>
  );
}

export function RecordSheet({ open, onClose, data, name }: { open: boolean; onClose: () => void; data: RecordBreakdown; name: string }) {
  const o = data.overall;
  return (
    <BottomSheet open={open} onClose={onClose} label="Record">
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Typography variant="h6" component="h2">Record</Typography>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>Done</Button>
      </Stack>
      <Box sx={{ maxHeight: '64vh', overflowY: 'auto', mx: -2.5, px: 2.5 }}>
        <Typography variant="mono" component="p" sx={{ fontSize: 34, lineHeight: '40px', fontWeight: 700 }}>{recordText(o)}</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {pctText(o)} wins · {o.graded} graded {o.graded === 1 ? 'bet' : 'bets'}{o.push ? ` · ${o.push} push` : ''}
        </Typography>
        <Legend />
        <Section title="By league" rows={data.sports.map((s) => ({ label: s.key, slice: s }))} />
        <Section title="By bet type" rows={data.betTypes.map((s) => ({ label: BET_TYPE_LABEL[s.key], slice: s }))} />
        <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 2 }}>
          {name}'s own graded bets. Pushes don't count toward win %; pending bets aren't in the record yet. Rows under {SMALL_SAMPLE} bets are faded — too few to read much into.
        </Typography>
      </Box>
    </BottomSheet>
  );
}
