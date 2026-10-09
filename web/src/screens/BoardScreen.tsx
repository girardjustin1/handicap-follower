import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import type { BetIdea, Game, Handicapper } from '../domain/types';
import { fmtKickoff } from '../domain/format';
import { ideaTitle } from '../domain/derive';
import { BottomNav, FeedTopBar, PillTabs, Screen, type NavKey } from '../components/chrome';
import { Matchup, SportTag } from '../components/bet';
import { useState } from 'react';

interface Props {
  ideas: BetIdea[];
  handicappers: Handicapper[];
  onOpenIdea?: (i: BetIdea) => void;
  onNavigate?: (k: NavKey) => void;
}

/** Every game that has a bet idea on it, soonest first. */
export function BoardScreen({ ideas, handicappers, onOpenIdea, onNavigate }: Props) {
  const [sport, setSport] = useState('all');
  const games = new Map<string, { game: Game; ideas: BetIdea[] }>();
  for (const i of ideas) {
    for (const leg of i.legs) {
      const key = `${leg.game.awayAbbr}@${leg.game.homeAbbr}`;
      const g = games.get(key) ?? { game: leg.game, ideas: [] };
      if (!g.ideas.includes(i)) g.ideas.push(i);
      games.set(key, g);
    }
  }
  const sports = [...new Set([...games.values()].map((g) => g.game.sport))];
  const list = [...games.values()]
    .filter((g) => sport === 'all' || g.game.sport === sport)
    .sort((a, b) => a.game.startsAt.localeCompare(b.game.startsAt));
  const capper = (id: string) => handicappers.find((h) => h.id === id)!;

  return (
    <Screen
      top={<><FeedTopBar title="Board" /><PillTabs value={sport} onChange={setSport} tabs={[{ key: 'all', label: 'All games' }, ...sports.map((s) => ({ key: s, label: s }))]} /></>}
      nav={<BottomNav value="board" onChange={onNavigate} />}
    >
      {list.map(({ game, ideas: gi }) => (
        <Box key={`${game.awayAbbr}@${game.homeAbbr}`} sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1 }}>
            <Matchup away={game.awayAbbr} home={game.homeAbbr} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap>{game.away} @ {game.home}</Typography>
              <Typography variant="caption" color="text.secondary"><SportTag sport={game.sport} /> · {fmtKickoff(game.startsAt)}</Typography>
            </Box>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.main' }}>{gi.length} idea{gi.length > 1 ? 's' : ''}</Typography>
          </Stack>
          <Stack spacing={0.75} sx={{ pl: 7 }}>
            {gi.map((i) => (
              <ButtonBase
                key={i.id}
                onClick={() => onOpenIdea?.(i)}
                sx={(t) => ({ justifyContent: 'space-between', px: 1.25, py: 0.9, borderRadius: 2, bgcolor: alpha(t.palette.primary.main, i.attribution === 'own' ? 0.06 : 0.025), gap: 1 })}
              >
                <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{ideaTitle(i)}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>
                  {i.attribution === 'guest' ? i.guestName : capper(i.handicapperId).name.split(' ')[0]}
                  {i.attribution === 'lean' && ' · lean'}
                  {` · ${i.tails} tails`}
                </Typography>
              </ButtonBase>
            ))}
          </Stack>
        </Box>
      ))}
    </Screen>
  );
}
