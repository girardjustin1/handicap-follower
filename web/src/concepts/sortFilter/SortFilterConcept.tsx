/**
 * CONCEPT (Storybook only): sorting and filtering the Cappers list. This is the Cappers screen as
 * it stood on Oct 20 (commit 8aebf03), when it carried a `listStyle` exploration prop. A ('chips')
 * shipped in 0.30.0 (commit fb7af98) and B and C were removed. The rows use today's streak pieces
 * (components/streak.tsx). A private copy: the app does not import it.
 */
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import type { Handicapper, PickLike } from '../../domain/types';
import { fmtCount } from '../../domain/format';
import { insights } from '../../domain/derive';
import { BottomNav, FeedTopBar, Screen, type NavKey } from '../../components/chrome';
import { srOnly } from '../../components/a11y';
import { streakOf } from '../../domain/streak';
import { FlameAvatar, StreakStream } from '../../components/streak';
import { useState } from 'react';
import { NO_FILTER, capperRows, filterCappers, sortCappers, type CapperFilter, type CapperSort } from '../../domain/capperList';
import { BoardBar, ChipBar, FilterSheet, Rank, SortSheet, TabsBar } from './sortFilterParts';

export type ListStyle = 'chips' | 'tabs' | 'board';

interface Props {
  handicappers: Handicapper[];
  ideas: PickLike[];
  following: string[];
  onToggleFollow?: (h: Handicapper) => void;
  onOpen?: (h: Handicapper) => void;
  onNavigate?: (k: NavKey) => void;
  /** How the list sorts and filters: A 'chips', B 'tabs' (+ a filter sheet), C 'board' (a leaderboard). */
  listStyle?: ListStyle;
  now?: number;
  initialSort?: CapperSort;
  initialFilter?: CapperFilter;
  initialSheet?: 'sort' | 'filter';
}

type Rec = { won: number; lost: number; push: number };
/** Won-lost-push, the same record as the capper's profile (own picks; leans and guest picks left out). */
const recordText = (r: Rec) => `${r.won}-${r.lost}${r.push ? `-${r.push}` : ''}`;
/** Win rate leaves pushes out, as on the profile; null with nothing won or lost. */
const winPct = (r: Rec) => (r.won + r.lost ? Math.round((r.won / (r.won + r.lost)) * 100) : null);
const spoken = (r: Rec) => `Record ${r.won} won, ${r.lost} lost${r.push ? `, ${r.push} push` : ''}${winPct(r) === null ? '' : `, ${winPct(r)}% won`}`;

export function SortFilterConcept({ handicappers, ideas, following, onToggleFollow, onOpen, onNavigate, listStyle, now = Date.now(), initialSort = 'hot', initialFilter = NO_FILTER, initialSheet }: Props) {
  const [sort, setSort] = useState<CapperSort>(initialSort);
  const [filter, setFilter] = useState<CapperFilter>(initialFilter);
  const [sheet, setSheet] = useState<'sort' | 'filter' | null>(initialSheet ?? null);
  const rows = listStyle ? sortCappers(filterCappers(capperRows(handicappers, ideas, now), filter, following), sort) : null;
  const shown = rows ? rows.map((r) => r.h) : handicappers;
  return (
    <Screen top={<FeedTopBar title="Cappers" />} nav={<BottomNav value="cappers" onChange={onNavigate} />}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, pb: 1 }}>
        Follow a handicapper and every bet they name — on air or on X — lands in your feed with the lines attached.
      </Typography>
      {listStyle === 'chips' && <ChipBar sort={sort} filter={filter} onSort={() => setSheet('sort')} onFilter={setFilter} />}
      {listStyle === 'tabs' && <TabsBar sort={sort} filter={filter} count={shown.length} onSort={() => setSheet('sort')} onFilters={() => setSheet('filter')} onFilter={setFilter} />}
      {listStyle === 'board' && <BoardBar sort={sort} filter={filter} onSort={setSort} onFilter={setFilter} onFilters={() => setSheet('filter')} />}
      {listStyle && !shown.length && (
        <Typography color="text.secondary" sx={{ px: 2.5, py: 4, textAlign: 'center' }}>No cappers match these filters.</Typography>
      )}
      {shown.map((h, idx) => {
        const s = insights(ideas, h.id);
        const st = streakOf(ideas, h.id);
        const graded = s.won + s.lost + s.push;
        const pct = winPct(s);
        const on = following.includes(h.id);
        return (
          <Box key={h.id} sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
              {listStyle === 'board' && <Rank n={idx + 1} />}
              <ButtonBase onClick={() => onOpen?.(h)} sx={{ borderRadius: 99, overflow: 'visible' }}><FlameAvatar person={h} size={52} hot={st.hot} /></ButtonBase>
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
          </Box>
        );
      })}
      {listStyle && <SortSheet open={sheet === 'sort'} value={sort} onChange={setSort} onClose={() => setSheet(null)} />}
      {listStyle && <FilterSheet open={sheet === 'filter'} value={filter} onChange={setFilter} onClose={() => setSheet(null)} count={shown.length} />}
    </Screen>
  );
}
