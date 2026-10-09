import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import type { BetIdea, Game, Handicapper } from '../domain/types';
import { fmtKickoff, shortName, teamShort } from '../domain/format';
import { gameKey, gamesOf, ideaTitle } from '../domain/derive';
import { BottomNav, FeedTopBar, PillTabs, Screen, Segmented, type NavKey } from '../components/chrome';
import { MyBetsSection } from '../components/myBets';
import { Matchup, ResultBadge, SportTag } from '../components/bet';
import { GameStatusChip } from '../components/game';
import type { LiveChip } from '../live/games';
import { useState } from 'react';

export type BoardView = 'games' | 'mine';

interface Props {
  ideas: BetIdea[];
  /** Bets you tailed, for "My bets". */
  tailed?: BetIdea[];
  /** "All games" or "My bets". Uncontrolled (stories) when `onViewChange` is omitted. */
  view?: BoardView;
  onViewChange?: (v: BoardView) => void;
  handicappers: Handicapper[];
  onOpenIdea?: (i: BetIdea) => void;
  /** Open the game page. Games without one aren't tappable. */
  onOpenGame?: (g: Game) => void;
  hasGame?: (g: Game) => boolean;
  onNavigate?: (k: NavKey) => void;
  /** Splits upcoming games (soonest first) from earlier ones (latest first). Omit: one list, soonest first. */
  now?: number;
  /** The live score / final for a game (live/games.ts liveChip), when the engine has one. */
  statusOf?: (g: Game) => LiveChip | null;
}

/** A game that kicked off this long ago counts as earlier, not upcoming. */
const GAME_WINDOW_MS = 4 * 60 * 60 * 1000;

/** Every game that has a bet idea on it, soonest first — or, under "My bets", the bets you tailed. */
export function BoardScreen({ ideas, tailed = [], view: viewProp = 'games', onViewChange, handicappers, onOpenIdea, onOpenGame, hasGame = () => false, onNavigate, now, statusOf }: Props) {
  const [sport, setSport] = useState('all');
  const [ownView, setOwnView] = useState<BoardView>(viewProp);
  const view = onViewChange ? viewProp : ownView;
  const setView = onViewChange ?? setOwnView;
  const games = gamesOf(ideas);
  const sports = [...new Set([...games.values()].map((g) => g.game.sport))];
  const all = [...games.values()].filter((g) => sport === 'all' || g.game.sport === sport);
  const t = (g: { game: Game }) => Date.parse(g.game.startsAt);
  const upcoming = (now === undefined ? all : all.filter((g) => t(g) >= now - GAME_WINDOW_MS)).sort((a, b) => t(a) - t(b));
  const earlier = now === undefined ? [] : all.filter((g) => t(g) < now - GAME_WINDOW_MS).sort((a, b) => t(b) - t(a));
  const list = [...upcoming, ...earlier];
  const firstEarlier = earlier[0];
  const capper = (id: string) => handicappers.find((h) => h.id === id)!;

  return (
    <Screen
      top={
        <>
          <FeedTopBar title="Board" />
          <Segmented<BoardView> label="Board view" value={view} onChange={setView} options={[{ key: 'games', label: 'All games' }, { key: 'mine', label: 'My bets' }]} />
          {view === 'games' && <PillTabs value={sport} onChange={setSport} tabs={[{ key: 'all', label: 'All sports' }, ...sports.map((s) => ({ key: s, label: s }))]} />}
        </>
      }
      nav={<BottomNav value="board" onChange={onNavigate} />}
    >
      {view === 'mine' && <MyBetsSection tailed={tailed} onOpenIdea={onOpenIdea} />}
      {view === 'games' && list.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 3 }}>No games with bet ideas yet.</Typography>
      )}
      {view === 'games' && list.map((entry) => {
        const { game, ideas: gi } = entry;
        const chip = statusOf?.(game) ?? null;
        return (
        <Box key={gameKey(game)}>
        {entry === firstEarlier && (
          <Typography variant="overline" color="text.secondary" component="div" sx={{ px: 2, pt: 2.5, pb: 0.5 }}>Earlier games</Typography>
        )}
        <Box sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
          <ButtonBase
            disabled={!onOpenGame || !hasGame(game)}
            onClick={() => onOpenGame?.(game)}
            sx={{ display: 'flex', width: '100%', textAlign: 'left', gap: 1.5, alignItems: 'center', mb: 1, borderRadius: 2 }}
          >
            <Matchup away={game.awayAbbr} home={game.homeAbbr} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap>{teamShort(game.away, game.sport)} @ {teamShort(game.home, game.sport)}</Typography>
              <Typography variant="caption" color="text.secondary"><SportTag sport={game.sport} /> · {fmtKickoff(game.startsAt)}</Typography>
              {chip && <Box sx={{ mt: 0.25 }}><GameStatusChip chip={chip} /></Box>}
            </Box>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.main' }}>{gi.length} idea{gi.length > 1 ? 's' : ''}</Typography>
            {hasGame(game) && <ChevronRightRounded sx={{ color: 'text.secondary', ml: -0.75 }} />}
          </ButtonBase>
          <Stack spacing={0.75} sx={{ pl: 7 }}>
            {gi.map((i) => (
              <ButtonBase
                key={i.id}
                onClick={() => onOpenIdea?.(i)}
                sx={(t) => ({ justifyContent: 'space-between', px: 1.25, py: 0.9, borderRadius: 2, bgcolor: alpha(t.palette.primary.main, i.attribution === 'own' ? 0.06 : 0.025), gap: 1 })}
              >
                <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{ideaTitle(i)}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>
                  {i.result !== 'pending' && <><ResultBadge result={i.result} size="sm" />{' '}</>}
                  {i.attribution === 'guest' ? i.guestName : shortName(capper(i.handicapperId)?.name ?? '')}
                  {i.attribution === 'lean' && ' · lean'}
                  {` · ${i.tails} tails`}
                </Typography>
              </ButtonBase>
            ))}
          </Stack>
        </Box>
        </Box>
        );
      })}
    </Screen>
  );
}
