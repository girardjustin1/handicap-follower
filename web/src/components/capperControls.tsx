/**
 * Sort & filter for the Cappers list: a row of chips (Sort ▾, Open bets, Bet type ▾, 🔥 On a streak,
 * 🧊 Cold streak, Following, sports), the Sort sheet and the Bet type sheet. The rules live in domain/capperList.ts.
 */
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import SwapVertRounded from '@mui/icons-material/SwapVertRounded';
import { OPEN_KINDS, SORTS, SPORT_GROUPS, type CapperFilter, type CapperSort, type OpenKind, type SportGroup } from '../domain/capperList';
import { BottomSheet, SheetBody } from './settings';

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

/** "Bet type", "Props", "Props +1". */
export function betTypeLabel(kinds: OpenKind[] = []) {
  if (!kinds.length) return 'Bet type';
  const first = OPEN_KINDS.find((k) => kinds.includes(k.key))!.label;
  return kinds.length === 1 ? first : `${first} +${kinds.length - 1}`;
}

/** Which kinds of open bet count: several can be on. Choosing any turns Open bets on. */
export function BetTypeSheet({ open, value = [], onChange, onClose, title = 'Open bet type', blurb = 'Show cappers with an open bet of these kinds. Pick as many as you like.' }: { open: boolean; value?: OpenKind[]; onChange: (kinds: OpenKind[]) => void; onClose: () => void; title?: string; blurb?: string }) {
  const toggle = (k: OpenKind) => onChange(value.includes(k) ? value.filter((x) => x !== k) : OPEN_KINDS.map((x) => x.key).filter((x) => x === k || value.includes(x)));
  return (
    <BottomSheet open={open} onClose={onClose} label="Open bet types">
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 0.5 }}>
        <Typography variant="h6" component="h2">{title}</Typography>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>Done</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{blurb}</Typography>
      <SheetBody>
        <Box role="group" aria-label="Open bet types" sx={{ mx: -2.5 }}>
          {OPEN_KINDS.map((k) => {
            const on = value.includes(k.key);
            return (
              <ButtonBase key={k.key} role="checkbox" aria-checked={on} onClick={() => toggle(k.key)}
                sx={{ display: 'flex', width: '100%', justifyContent: 'space-between', textAlign: 'left', px: 2.5, py: 1.25 }}>
                <Box>
                  <Typography sx={{ fontWeight: 700 }}>{k.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{k.hint}</Typography>
                </Box>
                {on && <CheckRounded sx={{ color: 'primary.main' }} />}
              </ButtonBase>
            );
          })}
        </Box>
        {value.length > 0 && <Button onClick={() => onChange([])} sx={{ mt: 1, fontWeight: 700 }}>Any bet type</Button>}
      </SheetBody>
    </BottomSheet>
  );
}

/** One row of chips: Sort ▾ first, then quick filters. Scrolls sideways. */
export function ChipBar({ sort, filter, onSort, onBetTypes, onFilter }: { sort: CapperSort; filter: CapperFilter; onSort: () => void; onBetTypes?: () => void; onFilter: (f: CapperFilter) => void }) {
  const sportChip = (s: SportGroup) => <Chip key={s} on={filter.sports.includes(s)} onClick={() => onFilter({ ...filter, sports: filter.sports.includes(s) ? filter.sports.filter((x) => x !== s) : [...filter.sports, s] })}>{s}</Chip>;
  return (
    <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      <Chip on={false} onClick={onSort} icon={<SwapVertRounded sx={{ fontSize: 18 }} />}>{sortLabel(sort)}<KeyboardArrowDownRounded sx={{ fontSize: 18, ml: -0.25 }} /></Chip>
      <Chip on={!!filter.openOnly} onClick={() => onFilter({ ...filter, openOnly: !filter.openOnly, betTypes: filter.openOnly ? [] : filter.betTypes })} icon={<ScheduleRounded sx={{ fontSize: 18 }} />}>Open bets</Chip>
      {onBetTypes && <Chip on={!!filter.betTypes?.length} onClick={onBetTypes}>{betTypeLabel(filter.betTypes)}<KeyboardArrowDownRounded sx={{ fontSize: 18, ml: -0.25 }} /></Chip>}
      <Chip on={filter.streakOnly} onClick={() => onFilter({ ...filter, streakOnly: !filter.streakOnly, coldOnly: false })}>🔥 On a streak</Chip>
      <Chip on={!!filter.coldOnly} onClick={() => onFilter({ ...filter, coldOnly: !filter.coldOnly, streakOnly: false })}>🧊 Cold streak</Chip>
      <Chip on={filter.following === 'following'} onClick={() => onFilter({ ...filter, following: filter.following === 'following' ? 'all' : 'following' })}>Following</Chip>
      {SPORT_GROUPS.map(sportChip)}
    </Stack>
  );
}

