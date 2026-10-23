import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import type { Handicapper, PickLike } from '../domain/types';
import { fmtCount, fmtDay, fmtKickoff } from '../domain/format';
import { BottomNav, FeedTopBar, Screen, type NavKey } from '../components/chrome';
import { srOnly } from '../components/a11y';
import { FlameAvatar, StreakStream } from '../components/streak';
import { useState } from 'react';
import { NO_FILTER, OPEN_KINDS, capperRows, filterCappers, openOf, sortCappers, type CapperFilter, type CapperSort } from '../domain/capperList';
import { BetTypeSheet, ChipBar, SortSheet } from '../components/capperControls';
import { useRemembered } from '../components/screenMemory';

interface Props {
  handicappers: Handicapper[];
  /** Every published pick (capper_results in the app), for records, streaks and sorting. */
  ideas: PickLike[];
  following: string[];
  onToggleFollow?: (h: Handicapper) => void;
  onOpen?: (h: Handicapper) => void;
  onNavigate?: (k: NavKey) => void;
  /** The clock, for "Most active" (stories pass a fixed one). */
  now?: number;
  initialSort?: CapperSort;
  initialFilter?: CapperFilter;
  /** Storybook: open the Sort sheet. */
  initialSortOpen?: boolean;
  /** Stories: open with the Bet type sheet showing. */
  initialBetTypeOpen?: boolean;
}

type Rec = { won: number; lost: number; push: number };
/** Won-lost-push, the same record as the capper's profile (own picks; leans and guest picks left out). */
const recordText = (r: Rec) => `${r.won}-${r.lost}${r.push ? `-${r.push}` : ''}`;
/** Win rate leaves pushes out, as on the profile; null with nothing won or lost. */
const winPct = (r: Rec) => (r.won + r.lost ? Math.round((r.won / (r.won + r.lost)) * 100) : null);
/** "today 7:30 PM", else "Sun 1:00 PM" (US Eastern). */
const fmtNext = (iso: string, now: number) =>
  fmtDay(iso, now) === 'Today' ? `today ${fmtKickoff(iso).replace(/^\w+,?\s*/, '')}` : fmtKickoff(iso);
const spoken = (r: Rec) => `Record ${r.won} won, ${r.lost} lost${r.push ? `, ${r.push} push` : ''}${winPct(r) === null ? '' : `, ${winPct(r)}% won`}`;

export function CappersScreen({ handicappers, ideas, following, onToggleFollow, onOpen, onNavigate, now = Date.now(), initialSort = 'hot', initialFilter = NO_FILTER, initialSortOpen = false, initialBetTypeOpen = false }: Props) {
  // Back from a profile returns to the same sort and filters (screenMemory).
  const [sort, setSort] = useRemembered<CapperSort>('cappers.sort', initialSort);
  const [filter, setFilter] = useRemembered<CapperFilter>('cappers.filter', initialFilter);
  const [sortOpen, setSortOpen] = useState(initialSortOpen);
  const [typesOpen, setTypesOpen] = useState(initialBetTypeOpen);
  const shown = sortCappers(filterCappers(capperRows(handicappers, ideas, now), filter, following), sort);
  return (
    <Screen top={<FeedTopBar title="Cappers" />} nav={<BottomNav value="cappers" onChange={onNavigate} />}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, pb: 1 }}>
        Follow a handicapper and every bet they name — on air or on X — lands in your feed with the lines attached.
      </Typography>
      <ChipBar sort={sort} filter={filter} onSort={() => setSortOpen(true)} onBetTypes={() => setTypesOpen(true)} onFilter={setFilter} />
      {!shown.length && (
        <Box sx={{ px: 2.5, py: 4, textAlign: 'center' }}>
          <Typography color="text.secondary">No cappers match these filters.</Typography>
          <Button onClick={() => setFilter(NO_FILTER)} sx={{ mt: 1, fontWeight: 700 }}>Clear filters</Button>
        </Box>
      )}
      {shown.map((row) => {
        const { h, stats: s, streak: st } = row;
        // Under a Bet type filter only those kinds count: "1 open parlay · next starts …".
        const { count: open, next: nextStart, kinds } = openOf(row, filter.betTypes);
        const noun = kinds.length === 1 ? OPEN_KINDS.find((k) => k.key === kinds[0])! : null;
        const graded = s.won + s.lost + s.push;
        const pct = winPct(s);
        const on = following.includes(h.id);
        return (
          <Box key={h.id} sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ borderRadius: 99, overflow: 'visible' }}><FlameAvatar person={h} size={52} hot={st.hot} cold={st.cold} /></ButtonBase>
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left' }}>
                <Typography variant="subtitle1" noWrap>{h.name}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap component="div">@{h.handle} · {fmtCount(h.followers)} followers</Typography>
              </ButtonBase>
              <Button size="small" variant={on ? 'outlined' : 'contained'} onClick={() => onToggleFollow?.(h)} sx={{ minWidth: 92 }}>
                {on ? 'Following' : 'Follow'}
              </Button>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1.25, pl: 8.5, color: 'text.secondary' }}>
              {h.sources.map((src) => (src.kind === 'youtube' ? <YouTube key={src.label} sx={{ fontSize: 16, color: '#FF0033' }} /> : <XIcon key={src.label} sx={{ fontSize: 13 }} />))}
              <Typography variant="caption">
                {/* The record leads the line once anything is graded: "18-25-1 (42%) · 44 bets · mostly NFL". */}
                {graded > 0 && (
                  <>
                    <Box component="span" sx={srOnly}>{spoken(s)}. </Box>
                    <Box component="span" aria-hidden sx={(t) => ({ ...t.typography.mono, fontWeight: 800, color: 'text.primary' })}>{recordText(s)}</Box>
                    <span aria-hidden>{pct !== null && ` (${pct}%)`}</span>{' · '}
                  </>
                )}
                {s.total} {s.total === 1 ? 'bet' : 'bets'}{graded > 0 ? '' : ' named'}
                {s.sports.length > 0 && ` · mostly ${s.sports[0].key}`}
                {s.betTypes.length > 0 && !graded && ` · ${s.betTypes.length} ${s.betTypes.length === 1 ? 'bet type' : 'bet types'}`}
              </Typography>
            </Stack>
            {/* The last 10: hit rate, one dash per result (newest on the right), and the run. */}
            <StreakStream s={st} />
            {/* Bets they've named that you can still make: tap through to them on the profile. */}
            {open > 0 && nextStart && (
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ mt: 1, width: '100%', justifyContent: 'flex-start', gap: 0.75, px: 1.5, py: 0.9, borderRadius: 3, border: 1, borderColor: 'divider', color: 'primary.main' }}>
                <ScheduleRounded sx={{ fontSize: 18 }} />
                <Typography variant="caption" sx={{ fontWeight: 700, flex: 1, textAlign: 'left' }}>
                  {open} open {filter.betTypes?.length && noun ? (open === 1 ? noun.one : noun.many) : open === 1 ? 'bet' : 'bets'}
                  <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}> · next starts {fmtNext(nextStart, now)}</Box>
                </Typography>
                <ChevronRightRounded sx={{ fontSize: 18, color: 'text.secondary' }} />
              </ButtonBase>
            )}
          </Box>
        );
      })}
      <SortSheet open={sortOpen} value={sort} onChange={setSort} onClose={() => setSortOpen(false)} />
      <BetTypeSheet open={typesOpen} value={filter.betTypes} onChange={(betTypes) => setFilter({ ...filter, betTypes, openOnly: betTypes.length ? true : filter.openOnly })} onClose={() => setTypesOpen(false)} />
    </Screen>
  );
}
