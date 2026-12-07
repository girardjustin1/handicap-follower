/**
 * CONCEPT (Storybook only): the Board screen as it stood on Oct 31, before 0.44.0, with the props
 * the two rounds of "Following vs everyone" concepts drove it through. Round 1
 * added `toolbar`, `followedIds`, `groupUnfollowed` and `onFollow`; round 2 dropped
 * `groupUnfollowed` and added `hideFilters` and `status`. Both sets are here so both rounds run.
 * 0.44.0 built the chosen chip row into the real Board and removed these props.
 * The team marks are today's (Matchup takes the sport). A private copy: the app does not import it.
 */
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import type { BetIdea, Game, Handicapper } from '../../domain/types';
import { fmtKickoff, shortName, teamShort } from '../../domain/format';
import { gameKey, gamesOf, ideaTitle } from '../../domain/derive';
import { isParlay, isSameGame, legChip } from '../../domain/parlay';
import { BottomNav, FeedTopBar, PillTabs, Screen, Segmented, type NavKey } from '../../components/chrome';
import { MyBetsSection } from '../../components/myBets';
import { Matchup, ResultBadge, SportTag } from '../../components/bet';
import { GameStatusChip } from '../../components/game';
import type { LiveChip } from '../../live/games';
import { useState, type ReactNode } from 'react';
import { LiveDot, PersonalizeCard } from '../../components/feedItems';
import { CapperLink } from '../../components/capperLink';
import { useRemembered } from '../../components/screenMemory';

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
  /** A bet's capper name opens their profile. */
  onOpenHandicapper?: (h: Handicapper) => void;
  /** Open the game page. Games without one aren't tappable. */
  onOpenGame?: (g: Game) => void;
  hasGame?: (g: Game) => boolean;
  onNavigate?: (k: NavKey) => void;
  /** The clock for Live / Upcoming / Final (defaults to now). */
  now?: number;
  /** Storybook: which status pill starts selected. */
  initialStatus?: GameStatus;
  /** Following nobody: the games view shows the "Find cappers" prompt. */
  followsNone?: boolean;
  onFindCappers?: () => void;
  /** Pull down to refresh (touch). `refreshing` keeps the spinner up while it reloads. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** The engine's live score / final for a game (live/games.ts liveChip). When there is one it also decides Live vs Final. */
  scoreOf?: (g: Game) => LiveChip | null;
  /** A control under the view switch, games view only. */
  toolbar?: ReactNode;
  /** Who you follow. When given, picks from cappers you don't follow are shown plainly, with Follow. */
  followedIds?: string[];
  /** Round 1, design C: under each game, your cappers' picks first, then the rest under "Not following". */
  groupUnfollowed?: boolean;
  /** Round 2: the toolbar replaces the Upcoming / Final and sport pills, and sets the status itself. */
  hideFilters?: boolean;
  status?: GameStatus;
  onFollow?: (h: Handicapper) => void;
}

/** A game that kicked off this long ago (and isn't graded yet) still counts as live. */
const GAME_WINDOW_MS = 4 * 60 * 60 * 1000;

export type GameStatus = 'upcoming' | 'live' | 'final';

/** Every game that has a bet idea on it, soonest first — or, under "My bets", the bets you tailed. */
export function ConceptBoardScreen({ ideas, tailed = [], view: viewProp = 'games', onViewChange, handicappers, onOpenIdea, onOpenHandicapper, onOpenGame, hasGame = () => false, onNavigate, now, onRefresh, refreshing, initialStatus, scoreOf, followsNone = false, onFindCappers, toolbar, followedIds, groupUnfollowed = false, onFollow, hideFilters = false, status: statusProp }: Props) {
  const [sport, setSport] = useState('all');
  // Until you pick one: Live while anything is being played, else Upcoming (Live isn't shown then).
  const [picked, setStatus] = useRemembered<GameStatus | null>('board.status', initialStatus ?? null);
  const [ownView, setOwnView] = useState<BoardView>(viewProp);
  const view = onViewChange ? viewProp : ownView;
  const setView = onViewChange ?? setOwnView;
  const games = gamesOf(ideas);
  const sports = [...new Set([...games.values()].map((g) => g.game.sport))];
  const all = [...games.values()].filter((g) => sport === 'all' || g.game.sport === sport);
  const t = (g: { game: Game }) => Date.parse(g.game.startsAt);
  const clock = now ?? Date.now();
  // The engine's score row, when it has one, says live or final. Otherwise — Upcoming: not
  // kicked off. Live: kicked off, still ungraded, within the game window. Final: the rest.
  const statusOf = (g: { game: Game; ideas: BetIdea[] }): GameStatus => {
    const chip = scoreOf?.(g.game);
    if (chip) return chip.kind;
    return t(g) > clock ? 'upcoming' : t(g) + GAME_WINDOW_MS > clock && g.ideas.some((i) => i.result === 'pending') ? 'live' : 'final';
  };
  const byStatus: Record<GameStatus, typeof all> = { upcoming: [], live: [], final: [] };
  for (const g of all) byStatus[statusOf(g)].push(g);
  byStatus.upcoming.sort((a, b) => t(a) - t(b));
  byStatus.live.sort((a, b) => t(a) - t(b));
  byStatus.final.sort((a, b) => t(b) - t(a));
  // Live is only offered while a game is in progress; a pick of it falls back once they're all over.
  const hasLive = byStatus.live.length > 0;
  const status: GameStatus = statusProp ?? (picked && (picked !== 'live' || hasLive) ? picked : hasLive ? 'live' : 'upcoming');
  const list = byStatus[status];
  const EMPTY: Record<GameStatus, string> = {
    upcoming: 'No upcoming games with calls yet.',
    live: 'Nothing on right now. Games show up here from kickoff to the final whistle.',
    final: 'No finished games yet.',
  };
  const capper = (id: string) => handicappers.find((h) => h.id === id)!;
  // Who made the call, as a link to their profile (a guest we don't follow is just their name).
  const nameLink = (i: BetIdea) => {
    const name = i.attribution === 'guest' ? i.guestName ?? '' : shortName(capper(i.handicapperId)?.name ?? '');
    const h = handicappers.find((x) => x.id === (i.attribution === 'guest' ? i.guestId : i.handicapperId));
    return <CapperLink inline name={h?.name ?? name} onOpen={onOpenHandicapper && h ? () => onOpenHandicapper(h) : undefined}>{name}</CapperLink>;
  };

  return (
    <Screen
      memory={`${view}:${status}`}
      onRefresh={onRefresh}
      refreshing={refreshing}
      top={
        <>
          <FeedTopBar title="Board" />
          <Segmented<BoardView> label="Board view" value={view} onChange={setView} options={[{ key: 'games', label: 'All games' }, { key: 'mine', label: 'My bets' }]} />
          {view === 'games' && toolbar}
          {view === 'games' && !hideFilters && (
            <PillTabs<GameStatus>
              value={status}
              onChange={setStatus}
              tabs={[
                ...(hasLive ? [{ key: 'live' as const, label: 'Live', badge: byStatus.live.length }] : []),
                { key: 'upcoming', label: `Upcoming · ${byStatus.upcoming.length}` },
                { key: 'final', label: `Final · ${byStatus.final.length}` },
              ]}
            />
          )}
          {view === 'games' && !hideFilters && <PillTabs value={sport} onChange={setSport} tabs={[{ key: 'all', label: 'All sports' }, ...sports.map((s) => ({ key: s, label: s }))]} />}
        </>
      }
      nav={<BottomNav value="board" onChange={onNavigate} />}
    >
      {view === 'mine' && <MyBetsSection tailed={tailed} onOpenIdea={onOpenIdea} />}
      {view === 'games' && followsNone && <Box sx={{ pt: 1 }}><PersonalizeCard onStart={onFindCappers} /></Box>}
      {view === 'games' && !followsNone && list.length === 0 && (
        <Typography variant="body2" sx={{ px: 2.5, py: 3, color: 'text.secondary' }}>{EMPTY[status]}</Typography>
      )}
      {view === 'games' && list.map((entry) => {
        const { game } = entry;
        // Who made a pick, for Following vs everyone: a guest pick is its guest's.
        const ownerOf = (i: BetIdea) => (i.attribution === 'guest' && i.guestId ? i.guestId : i.handicapperId);
        const followed = (i: BetIdea) => !followedIds || followedIds.includes(ownerOf(i));
        const gi = groupUnfollowed ? [...entry.ideas].sort((a, b) => Number(followed(b)) - Number(followed(a))) : entry.ideas;
        const firstOther = groupUnfollowed ? gi.findIndex((i) => !followed(i)) : -1;
        const chip = scoreOf?.(game) ?? null;
        return (
        <Box key={gameKey(game)}>
        <Box sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
          <ButtonBase
            disabled={!onOpenGame || !hasGame(game)}
            onClick={() => onOpenGame?.(game)}
            sx={{ display: 'flex', width: '100%', textAlign: 'left', gap: 1.5, alignItems: 'center', mb: 1, borderRadius: 2 }}
          >
            <Matchup sport={game.sport} away={game.awayAbbr} home={game.homeAbbr} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap>{teamShort(game.away, game.sport)} @ {teamShort(game.home, game.sport)}</Typography>
              <Typography variant="caption" component="div" noWrap sx={{ color: 'text.secondary', display: 'flex', alignItems: 'center', gap: 0.5, whiteSpace: 'nowrap' }}>
                {status === 'live' && !chip && (
                  <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'fade.main', fontWeight: 800, flexShrink: 0 }}><LiveDot /> LIVE</Box>
                )}
                {status === 'live' && !chip && '·'}
                <SportTag sport={game.sport} /> · {fmtKickoff(game.startsAt)}
              </Typography>
              {/* The live score (period, clock) or the final, from the engine's games row. */}
              {chip && <Box sx={{ mt: 0.25 }}><GameStatusChip chip={chip} /></Box>}
            </Box>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.main' }}>{gi.length} idea{gi.length > 1 ? 's' : ''}</Typography>
            {hasGame(game) && <ChevronRightRounded sx={{ color: 'text.secondary', ml: -0.75 }} />}
          </ButtonBase>
          <Stack spacing={0.75} sx={{ pl: 7 }}>
            {gi.map((i, k) => {
              const mine = followed(i);
              const owner = handicappers.find((h) => h.id === ownerOf(i));
              return (
              <Box key={i.id}>
              {k === firstOther && (
                <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 700, mt: k ? 0.5 : 0, mb: 0.5 }}>Not following</Typography>
              )}
              <ButtonBase
                component="div"
                onClick={() => onOpenIdea?.(i)}
                sx={(t) => ({ display: 'flex', width: '100%', justifyContent: 'space-between', minWidth: 0, maxWidth: '100%', px: 1.25, py: 0.9, borderRadius: 2, gap: 1,
                  bgcolor: mine ? alpha(t.palette.primary.main, i.attribution === 'own' ? 0.06 : 0.025) : 'transparent',
                  border: mine ? 0 : 1, borderColor: 'divider' })}
              >
                <Typography variant="body2" sx={{ fontWeight: 700, minWidth: 0 }} noWrap>
                  {/* A parlay under a game: just its leg(s) on this game, in short; "Parlay" says the rest. */}
                  {isParlay(i) ? i.legs.filter((l) => gameKey(l.game) === gameKey(game)).map((l) => legChip(l.selection)).join(' + ') : ideaTitle(i)}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>
                  {i.result !== 'pending' && <><ResultBadge result={i.result} size="sm" />{' '}</>}
                  {isParlay(i) && `${isSameGame(i.legs) ? 'SGP' : 'Parlay'} · `}
                  {nameLink(i)}
                  {i.attribution === 'lean' && ' · lean'}
                  {` · ${i.tails} tails`}
                  {!mine && owner && onFollow && (
                    <Box component="span" role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onFollow(owner); }}
                      sx={{ ml: 0.75, color: 'primary.main', fontWeight: 800, cursor: 'pointer' }}>+ Follow</Box>
                  )}
                </Typography>
              </ButtonBase>
              </Box>
              );
            })}
          </Stack>
        </Box>
        </Box>
        );
      })}
    </Screen>
  );
}
