/**
 * Sort & filter controls for the Cappers list (design exploration: chips, tabs + sheet,
 * leaderboard). The rules live in domain/capperList.ts.
 */
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import CheckRounded from '@mui/icons-material/CheckRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import SwapVertRounded from '@mui/icons-material/SwapVertRounded';
import TuneRounded from '@mui/icons-material/TuneRounded';
import { SORTS, SPORT_GROUPS, MIN_GRADED, NO_FILTER, activeFilters, type CapperFilter, type CapperSort, type SportGroup } from '../domain/capperList';
import { BottomSheet, SheetBody } from './settings';
import { Segmented } from './chrome';

export const sortLabel = (s: CapperSort) => SORTS.find((x) => x.key === s)!.label;

/** One pill: on = filled. */
export function Chip({ on, onClick, children, icon }: { on: boolean; onClick?: () => void; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-pressed={on}
      sx={(t) => ({
        flexShrink: 0, gap: 0.5, px: 1.5, height: 34, borderRadius: 99, fontSize: 14, fontWeight: 700,
        bgcolor: on ? t.palette.text.primary : 'background.subtle', color: on ? t.palette.background.default : 'text.primary',
        border: 1, borderColor: on ? t.palette.text.primary : 'divider',
      })}
    >
      {icon}{children}
    </ButtonBase>
  );
}

export function SortSheet({ open, value, onChange, onClose }: { open: boolean; value: CapperSort; onChange: (s: CapperSort) => void; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} label="Sort cappers">
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="h6" component="h2">Sort by</Typography>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>Done</Button>
      </Stack>
      <SheetBody>
        <Box role="radiogroup" aria-label="Sort by" sx={{ mx: -2.5 }}>
          {SORTS.map((s) => (
            <ButtonBase key={s.key} role="radio" aria-checked={s.key === value} onClick={() => { onChange(s.key); onClose(); }}
              sx={{ display: 'flex', width: '100%', justifyContent: 'space-between', textAlign: 'left', px: 2.5, py: 1.25 }}>
              <Box>
                <Typography sx={{ fontWeight: 700 }}>{s.label}</Typography>
                <Typography variant="caption" color="text.secondary">{s.hint}</Typography>
              </Box>
              {s.key === value && <CheckRounded sx={{ color: 'primary.main' }} />}
            </ButtonBase>
          ))}
        </Box>
      </SheetBody>
    </BottomSheet>
  );
}

function Toggle({ label, sub, checked, onChange }: { label: string; sub: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', py: 1 }}>
      <Box>
        <Typography sx={{ fontWeight: 700 }}>{label}</Typography>
        <Typography variant="caption" color="text.secondary">{sub}</Typography>
      </Box>
      <Switch checked={checked} onChange={(e) => onChange(e.target.checked)} slotProps={{ input: { 'aria-label': label } }} />
    </Stack>
  );
}

export function FilterSheet({ open, value, onChange, onClose, count }: { open: boolean; value: CapperFilter; onChange: (f: CapperFilter) => void; onClose: () => void; count: number }) {
  const toggleSport = (s: SportGroup) => onChange({ ...value, sports: value.sports.includes(s) ? value.sports.filter((x) => x !== s) : [...value.sports, s] });
  return (
    <BottomSheet open={open} onClose={onClose} label="Filter cappers">
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="h6" component="h2">Filter</Typography>
        <Button onClick={() => onChange(NO_FILTER)} disabled={!activeFilters(value)} sx={{ fontWeight: 700 }}>Clear</Button>
      </Stack>
      <SheetBody>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>Show</Typography>
        <Segmented<CapperFilter['following']> label="Show" value={value.following} onChange={(v) => onChange({ ...value, following: v })} options={[{ key: 'all', label: 'All cappers' }, { key: 'following', label: 'Following' }]} />
        <Typography variant="subtitle2" sx={{ mt: 2.5, mb: 1 }}>Sport</Typography>
        <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
          {SPORT_GROUPS.map((s) => <Chip key={s} on={value.sports.includes(s)} onClick={() => toggleSport(s)}>{s}</Chip>)}
        </Stack>
        <Typography variant="subtitle2" sx={{ mt: 2.5, mb: 1 }}>Picks from</Typography>
        <Segmented<CapperFilter['source']> label="Picks from" value={value.source} onChange={(v) => onChange({ ...value, source: v })} options={[{ key: 'any', label: 'Anywhere' }, { key: 'youtube', label: 'Shows' }, { key: 'x', label: 'X posts' }]} />
        <Box sx={{ mt: 2 }}>
          <Toggle label="🔥 On a streak" sub="3 or more wins in a row right now" checked={value.streakOnly} onChange={(v) => onChange({ ...value, streakOnly: v })} />
          <Toggle label={`${MIN_GRADED}+ graded bets`} sub="Hide cappers with too few results to judge" checked={value.minGraded} onChange={(v) => onChange({ ...value, minGraded: v })} />
        </Box>
      </SheetBody>
      <Button fullWidth variant="contained" size="large" onClick={onClose} sx={{ mt: 1.5, borderRadius: 99, fontWeight: 800 }}>
        {count === 0 ? 'No cappers match' : `Show ${count} capper${count === 1 ? '' : 's'}`}
      </Button>
    </BottomSheet>
  );
}

/** A: one row of chips — Sort ▾ first, then quick filters. */
export function ChipBar({ sort, filter, onSort, onFilter }: { sort: CapperSort; filter: CapperFilter; onSort: () => void; onFilter: (f: CapperFilter) => void }) {
  const sportChip = (s: SportGroup) => <Chip key={s} on={filter.sports.includes(s)} onClick={() => onFilter({ ...filter, sports: filter.sports.includes(s) ? filter.sports.filter((x) => x !== s) : [...filter.sports, s] })}>{s}</Chip>;
  return (
    <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      <Chip on={false} onClick={onSort} icon={<SwapVertRounded sx={{ fontSize: 18 }} />}>{sortLabel(sort)}<KeyboardArrowDownRounded sx={{ fontSize: 18, ml: -0.25 }} /></Chip>
      <Chip on={filter.following === 'following'} onClick={() => onFilter({ ...filter, following: filter.following === 'following' ? 'all' : 'following' })}>Following</Chip>
      <Chip on={filter.streakOnly} onClick={() => onFilter({ ...filter, streakOnly: !filter.streakOnly })}>🔥 On a streak</Chip>
      {SPORT_GROUPS.map(sportChip)}
    </Stack>
  );
}

/** B: All / Following / 🔥 Hot, then "Sort: X ▾" and Filter (n) under it. */
export function TabsBar({ sort, filter, count, onSort, onFilters, onFilter }: { sort: CapperSort; filter: CapperFilter; count: number; onSort: () => void; onFilters: () => void; onFilter: (f: CapperFilter) => void }) {
  const tab: 'all' | 'following' | 'hot' = filter.streakOnly ? 'hot' : filter.following;
  const extra = activeFilters({ ...filter, following: 'all', streakOnly: false });
  return (
    <Box sx={{ px: 2, pb: 1 }}>
      <Segmented<typeof tab> label="Show" value={tab} onChange={(v) => onFilter({ ...filter, following: v === 'following' ? 'following' : 'all', streakOnly: v === 'hot' })}
        options={[{ key: 'all', label: 'All' }, { key: 'following', label: 'Following' }, { key: 'hot', label: '🔥 Hot' }]} />
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 1 }}>
        <Typography variant="caption" color="text.secondary">{count} capper{count === 1 ? '' : 's'}</Typography>
        <Stack direction="row" spacing={0.5}>
          <Button size="small" onClick={onSort} startIcon={<SwapVertRounded />} endIcon={<KeyboardArrowDownRounded />} sx={{ fontWeight: 700 }}>{sortLabel(sort)}</Button>
          <Button size="small" onClick={onFilters} startIcon={<TuneRounded />} sx={{ fontWeight: 700 }}>
            Filter{extra ? <Box component="span" sx={(t) => ({ ml: 0.75, px: 0.75, borderRadius: 99, fontSize: 12, bgcolor: t.palette.primary.main, color: '#fff' })}>{extra}</Box> : null}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

/** C: a leaderboard — sorts as big tabs, sports as a chip row, a filter button for the rest. */
export const BOARD_SORTS: CapperSort[] = ['hot', 'last10', 'winPct', 'active'];
export function BoardBar({ sort, filter, onSort, onFilter, onFilters }: { sort: CapperSort; filter: CapperFilter; onSort: (s: CapperSort) => void; onFilter: (f: CapperFilter) => void; onFilters: () => void }) {
  const extra = activeFilters({ ...filter, sports: [] });
  return (
    <Box>
      <Stack direction="row" spacing={2.25} role="tablist" aria-label="Rank by" sx={{ px: 2.5, pb: 1, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
        {BOARD_SORTS.map((s) => (
          <ButtonBase key={s} role="tab" aria-selected={s === sort} onClick={() => onSort(s)} sx={{ flexShrink: 0, py: 0.5, borderBottom: 3, borderColor: s === sort ? 'primary.main' : 'transparent' }}>
            <Typography sx={{ fontWeight: 800, fontSize: 17, color: s === sort ? 'text.primary' : 'text.secondary' }}>{s === 'hot' ? '🔥 Streak' : sortLabel(s)}</Typography>
          </ButtonBase>
        ))}
      </Stack>
      <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
        <Chip on={!!extra} onClick={onFilters} icon={<TuneRounded sx={{ fontSize: 18 }} />}>{extra ? `Filters · ${extra}` : 'Filters'}</Chip>
        <Chip on={!filter.sports.length} onClick={() => onFilter({ ...filter, sports: [] })}>All sports</Chip>
        {SPORT_GROUPS.map((s) => <Chip key={s} on={filter.sports.includes(s)} onClick={() => onFilter({ ...filter, sports: filter.sports.includes(s) ? filter.sports.filter((x) => x !== s) : [...filter.sports, s] })}>{s}</Chip>)}
      </Stack>
    </Box>
  );
}

/** C's rank number beside the avatar: gold, silver, bronze for the top three. */
export function Rank({ n }: { n: number }) {
  const medal = ['#E0A100', '#9AA3AF', '#B46A3C'][n - 1];
  return (
    <Box aria-hidden sx={(t) => ({ width: 26, flexShrink: 0, textAlign: 'center', fontWeight: 900, fontSize: 15, fontVariantNumeric: 'tabular-nums',
      color: medal ?? t.palette.text.secondary, ...(medal ? { bgcolor: alpha(medal, 0.14), borderRadius: 99, py: 0.25 } : {}) })}>{n}</Box>
  );
}
