import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import { fn } from 'storybook/test';
import { BetTypeSheet, Chip, ChipBar, SortSheet } from './capperControls';
import { NO_FILTER, type CapperFilter, type CapperSort } from '../domain/capperList';
import { Label, componentMeta, pad } from './componentMeta';

/**
 * Filter chips and their sheets from `capperControls.tsx`, on their own. The Cappers list and
 * the Board use them: see Screens › Cappers › Cappers and Screens › Board › Board.
 */
export default { title: 'Components/Filter chips', ...componentMeta } satisfies Meta;
type Story = StoryObj;

/** A sheet pins to the bottom of the screen it covers, so its stories get a screen-sized box. */
const screen = (node: ReactNode) => <Box sx={{ position: 'relative', height: 560, overflow: 'hidden', my: -1, borderRadius: 3 }}>{node}</Box>;

export const Chips: Story = {
  name: 'Chip · off and on',
  render: () => (
    <>
      <Label first>Off</Label>
      {pad(<Stack direction="row" spacing={1}><Chip on={false} onClick={fn()}>Following</Chip><Chip on={false} onClick={fn()}>NFL</Chip></Stack>)}
      <Label>On</Label>
      {pad(<Stack direction="row" spacing={1}><Chip on onClick={fn()}>Following</Chip><Chip on onClick={fn()}>NFL</Chip></Stack>)}
    </>
  ),
};

/** The Cappers row, working: tap a chip, or open a sheet from Sort ▾ or Bet type ▾. */
export const Row: Story = {
  name: 'Chip row · Cappers (interactive)',
  render: function Render() {
    const [sort, setSort] = useState<CapperSort>('hot');
    const [filter, setFilter] = useState<CapperFilter>(NO_FILTER);
    const [sheet, setSheet] = useState<'sort' | 'types' | null>(null);
    return screen(
      <>
        <Box sx={{ pt: 2 }}>
          <ChipBar sort={sort} filter={filter} onSort={() => setSheet('sort')} onBetTypes={() => setSheet('types')} onFilter={setFilter} />
        </Box>
        <SortSheet open={sheet === 'sort'} value={sort} onChange={setSort} onClose={() => setSheet(null)} />
        <BetTypeSheet open={sheet === 'types'} value={filter.betTypes} onChange={(betTypes) => setFilter({ ...filter, betTypes, openOnly: betTypes.length ? true : filter.openOnly })} onClose={() => setSheet(null)} />
      </>,
    );
  },
};

/** Filters on: Open bets with two bet types ("Props +1"), On a streak, and one sport. */
export const RowFiltered: Story = {
  name: 'Chip row · filters on',
  render: () => (
    <Box sx={{ pt: 1 }}>
      <ChipBar sort="last10" filter={{ ...NO_FILTER, openOnly: true, betTypes: ['props', 'parlays'], streakOnly: true, sports: ['NFL'] }} onSort={fn()} onBetTypes={fn()} onFilter={fn()} />
    </Box>
  ),
};

/** One choice: tapping a row picks it and closes the sheet. */
export const Sort: Story = {
  name: 'Sort sheet (one choice)',
  render: () => screen(<SortSheet open value="hot" onChange={fn()} onClose={fn()} />),
};

/** Several choices: the sheet stays open until Done. "Any bet type" clears them. */
export const BetTypes: Story = {
  name: 'Bet type sheet (several choices)',
  render: () => screen(<BetTypeSheet open value={['props', 'parlays']} onChange={fn()} onClose={fn()} />),
};
