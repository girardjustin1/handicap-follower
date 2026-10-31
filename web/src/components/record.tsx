import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRounded from '@mui/icons-material/CloseRounded';
import type { RecordBreakdown, RecordSlice } from '../domain/derive';
import type { BetType, Sport } from '../domain/types';
import { BET_TYPE_LABEL } from '../domain/format';
import { srOnly } from './a11y';

/**
 * Where a capper's record comes from, on their Insights tab: won vs lost by league and by
 * bet type. Losses grow left in red, wins grow right in green, from a centre line; bar
 * length is the number of bets, scaled to the biggest count in the section.
 *
 * Tap a row to pick it: it's highlighted, the rest of its section fades, and the other section
 * recounts for that pick alone ("By bet type · NFL"). The bars keep the full record's scale, so
 * they shrink to the pick's share. Tap the row again, or the ✕ chip, to clear.
 */

/** Fewer graded bets than this and a row is faded and marked "small sample". */
const SMALL_SAMPLE = 10;
const BAR = 10;

const recordText = (s: Pick<RecordSlice, 'won' | 'lost' | 'push'>) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ''}`;
const pctText = (s: RecordSlice) => (s.winPct === null ? '—' : `${Math.round(s.winPct * 100)}%`);
const spoken = (label: string, s: RecordSlice) =>
  `${label}: ${s.won} won, ${s.lost} lost${s.push ? `, ${s.push} push` : ''}. ${s.winPct === null ? 'No win rate yet' : `${Math.round(s.winPct * 100)}% wins`}${s.graded < SMALL_SAMPLE ? ', small sample' : ''}.`;

type Row = { key: string; label: string; slice: RecordSlice };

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

function RecordRow({ label, slice, max }: Omit<Row, 'key'> & { max: number }) {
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

/** A picked row: a league ('league', key 'NFL') or a bet type ('type', key 'player_prop'). */
export type RecordPick = { dim: 'league'; key: Sport } | { dim: 'type'; key: BetType } | null;

function Section({ title, rows, max, dim, pick, onPick, onClear, narrowedBy }: {
  title: string;
  rows: Row[];
  /** The full section's scale, kept when the rows are narrowed to the other section's pick. */
  max: number;
  dim: 'league' | 'type';
  pick: RecordPick;
  onPick: (key: string) => void;
  onClear: () => void;
  /** The other section's pick these rows are narrowed to, e.g. "NFL". */
  narrowedBy: string | null;
}) {
  return (
    <Box component="section" aria-label={narrowedBy ? `${title}, ${narrowedBy} only` : title} sx={{ mt: 2.5 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.25, minHeight: 28 }}>
        <Typography variant="subtitle2" component="h3">
          {title}
          {narrowedBy && <Box component="span" sx={{ color: 'text.secondary' }}> · {narrowedBy}</Box>}
        </Typography>
        {narrowedBy && (
          <ButtonBase onClick={onClear} aria-label={`Show all, not just ${narrowedBy}`} sx={{ px: 1.25, py: 0.4, gap: 0.5, borderRadius: 99, bgcolor: 'background.subtle', fontSize: 13, fontWeight: 600 }}>
            {narrowedBy} <CloseRounded sx={{ fontSize: 15 }} />
          </ButtonBase>
        )}
      </Stack>
      {rows.map((r) => {
        const on = pick?.dim === dim && pick.key === r.key;
        return (
          <ButtonBase
            key={r.key}
            aria-pressed={on}
            onClick={() => onPick(r.key)}
            sx={{ display: 'block', width: '100%', boxSizing: 'content-box', textAlign: 'left', borderRadius: 2, mx: -1, px: 1, pt: 0.75, bgcolor: on ? 'background.subtle' : undefined, opacity: pick?.dim === dim && !on ? 0.5 : 1 }}
          >
            <RecordRow label={r.label} slice={r.slice} max={max} />
          </ButtonBase>
        );
      })}
      {narrowedBy && !rows.length && <Typography variant="body2" color="text.secondary">No graded {narrowedBy} bets yet.</Typography>}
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

const scaleOf = (slices: RecordSlice[]) => Math.max(1, ...slices.map((s) => Math.max(s.won, s.lost)));

/**
 * The record by league and by bet type, shown on a profile's Insights tab: losses grow left in
 * red, wins right in green, from the centre line. Only graded bets; pending ones aren't in it yet.
 * Tap a league to see its bet types, or a bet type to see its leagues.
 */
export function RecordCharts({ data, initialPick = null }: { data: RecordBreakdown; initialPick?: RecordPick }) {
  const [pick, setPick] = useState<RecordPick>(initialPick);
  // A pick from an earlier record (another capper, a reload) that this one doesn't have counts as none.
  const live = pick && (pick.dim === 'league' ? data.sports : data.betTypes).some((s) => s.key === pick.key) ? pick : null;
  const toggle = (dim: 'league' | 'type', key: string) =>
    setPick(live?.dim === dim && live.key === key ? null : ({ dim, key } as RecordPick));
  const clear = () => setPick(null);
  const leagues = live?.dim === 'type' ? data.sportsByType[live.key] ?? [] : data.sports;
  const types = live?.dim === 'league' ? data.typesBySport[live.key] ?? [] : data.betTypes;
  return (
    <Box>
      <Legend />
      <Section
        title="By league"
        dim="league"
        rows={leagues.map((s) => ({ key: s.key, label: s.key, slice: s }))}
        max={scaleOf(data.sports)}
        pick={live}
        onPick={(k) => toggle('league', k)}
        onClear={clear}
        narrowedBy={live?.dim === 'type' ? BET_TYPE_LABEL[live.key] : null}
      />
      <Section
        title="By bet type"
        dim="type"
        rows={types.map((s) => ({ key: s.key, label: BET_TYPE_LABEL[s.key], slice: s }))}
        max={scaleOf(data.betTypes)}
        pick={live}
        onPick={(k) => toggle('type', k)}
        onClear={clear}
        narrowedBy={live?.dim === 'league' ? live.key : null}
      />
    </Box>
  );
}

/** Rows with fewer graded bets than this are faded and marked "small sample". */
export const RECORD_SMALL_SAMPLE = SMALL_SAMPLE;
