/**
 * "My bets" on the Board (it was its own tab): your tailing record, then the
 * bets you tailed — open or settled — soonest kickoff first.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { BetIdea } from '../domain/types';
import { PillTabs } from './chrome';
import { BetRow } from './bet';

type Tab = 'open' | 'settled';

export function MyBetsSection({ tailed, onOpenIdea }: { tailed: BetIdea[]; onOpenIdea?: (i: BetIdea) => void }) {
  const [tab, setTab] = useState<Tab>('open');
  const byKickoff = (a: BetIdea, b: BetIdea) => a.legs[0].game.startsAt.localeCompare(b.legs[0].game.startsAt);
  const open = tailed.filter((i) => i.result === 'pending').sort(byKickoff);
  const settled = tailed.filter((i) => i.result !== 'pending').sort(byKickoff);
  const won = settled.filter((i) => i.result === 'won').length;
  const lost = settled.filter((i) => i.result === 'lost').length;
  const push = settled.filter((i) => i.result === 'push').length;
  const list = tab === 'open' ? open : settled;

  return (
    <>
      <Box sx={{ px: 2.5, pt: 1, pb: 2 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Tailing record</Typography>
        <Typography variant="mono" component="div" sx={{ fontSize: 40, lineHeight: 1.1 }}>
          {won}-{lost}{push ? `-${push}` : ''}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {open.length} open · {settled.length} settled
        </Typography>
      </Box>
      <PillTabs<Tab> value={tab} onChange={setTab} tabs={[{ key: 'open', label: `Open · ${open.length}` }, { key: 'settled', label: `Settled · ${settled.length}` }]} />
      {list.map((i) => <BetRow key={i.id} idea={i} onOpen={() => onOpenIdea?.(i)} />)}
      {list.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 3 }}>
          {tab === 'open' ? 'Tail a bet idea from the feed and it shows up here.' : 'Nothing settled yet.'}
        </Typography>
      )}
    </>
  );
}
