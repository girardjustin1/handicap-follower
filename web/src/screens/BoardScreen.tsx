import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import CheckRounded from '@mui/icons-material/CheckRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import StarRounded from '@mui/icons-material/StarRounded';
import type { BetIdea, Game, Handicapper } from '../domain/types';
import { fmtKickoff, shortName, teamShort } from '../domain/format';
import { gameKey, gamesOf, ideaTitle } from '../domain/derive';
import { isParlay, isSameGame, legChip } from '../domain/parlay';
import { kindOf, type OpenKind } from '../domain/capperList';
import { BottomNav, FeedTopBar, Screen, Segmented, type NavKey } from '../components/chrome';
import { BetTypeSheet, Chip, betTypeLabel } from '../components/capperControls';
import { BottomSheet, SheetBody } from '../components/settings';
import { MyBetsSection } from '../components/myBets';
import { Matchup, ResultBadge, SportTag } from '../components/bet';
import { GameStatusChip } from '../components/game';
import type { LiveChip } from '../live/games';
import { useState } from 'react';
import { LiveDot, PersonalizeCard } from '../components/feedItems';
import { CapperLink } from '../components/capperLink';
import { useRemembered } from '../components/screenMemory';

export type BoardView = 'games' | 'mine';
export type BoardSheet = 'status' | 'types' | null;

interface Props {
  /** Every capper's bets; the ★ Following chip narrows them to `following`. */
  ideas: BetIdea[];
  /** Who you follow. Without it (older stories) every bet counts as yours. */
  following?: string[];
  /** + Follow on a bet from someone you don't follow (shown when Following is off). */
  onFollow?: (h: Handicapper) => void;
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
  /** Storybook: which status starts selected, whether Following starts on, bet types, an open sheet. */
  initialStatus?: GameStatus;
  initialFollowingOnly?: boolean;
  initialTypes?: OpenKind[];
  initialSports?: string[];
  initialSheet?: BoardSheet;
  /** Following nobody: the games view shows the "Find cappers" prompt above everyone's bets. */
  followsNone?: boolean;
  onFindCappers?: () => void;
  /** Pull down to refresh (touch). `refreshing` keeps the spinner up while it reloads. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** The engine's live score / final for a game (live/games.ts liveChip). When there is one it also decides Live vs Final. */
  scoreOf?: (g: Game) => LiveChip | null;
}

/** A game that kicked off this long ago (and isn't graded yet) still counts as live. */
const GAME_WINDOW_MS = 4 * 60 * 60 * 1000;

export type GameStatus = 'upcoming' | 'live' | 'final';
const STATUS_LABEL: Record<GameStatus, string> = { live: 'Live', upcoming: 'Upcoming', final: 'Final' };
const STATUS_HINT: Record<GameStatus, string> = { live: 'Being played now', upcoming: 'Not started yet: you can still bet these', final: 'Finished, with results' };

/** Who made a bet, for Following: a guest's bet is the guest's. */
const ownerOf = (i: BetIdea) => (i.attribution === 'guest' && i.guestId ? i.guestId : i.handicapperId);

/**
 * Every game that has a bet idea on it, soonest first — or, under "My bets", the bets you tailed.
 * Filtered the way the Cappers list is (owner, 2026-10-31): one chip row — Status ▾, ★ Following
 * (off = everyone's bets), Bet type ▾, sports — with sheets for the first and third.
 */
export function BoardScreen({ ideas, following, onFollow, tailed = [], view: viewProp = 'games', onViewChange, handicappers, onOpenIdea, onOpenHandicapper, onOpenGame, hasGame = () => false, onNavigate, now, onRefresh, refreshing, initialStatus, initialFollowingOnly, initialTypes = [], initialSports = [], initialSheet = null, scoreOf, followsNone = false, onFindCappers }: Props) {
  // Until you pick one: Live while anything is being played, else Upcoming (Live isn't offered then).
  const [picked, setStatus] = useRemembered<GameStatus | null>('board.status', initialStatus ?? null);
  // Following on by default; someone who follows nobody starts on everyone's bets.
  const [followingOnly, setFollowingOnly] = useRemembered<boolean>('board.following', initialFollowingOnly ?? !followsNone);
  const [types, setTypes] = useRemembered<OpenKind[]>('board.types', initialTypes);
  const [sports, setSports] = useRemembered<string[]>('board.sports', initialSports);
  const [sheet, setSheet] = useState<BoardSheet>(initialSheet);
  const [ownView, setOwnView] = useState<BoardView>(viewProp);
  const view = onViewChange ? viewProp : ownView;
  const setView = onViewChange ?? setOwnView;
  const mine = (i: BetIdea) => !following || following.includes(ownerOf(i));
  const narrowed = ideas.filter((i) => (!followingOnly || mine(i)) && (!types.length || types.includes(kindOf(i.betType))));
  const games = gamesOf(narrowed);
  // Sport chips come from every bet, so a sport doesn't vanish while another filter is on.
  const allSports = [...new Set([...gamesOf(ideas).values()].map((g) => g.game.sport))];
  const all = [...games.values()].filter((g) => !sports.length || sports.includes(g.game.sport));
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
  const status: GameStatus = picked && (picked !== 'live' || hasLive) ? picked : hasLive ? 'live' : 'upcoming';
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
  const down = <KeyboardArrowDownRounded sx={{ fontSize: 18, ml: -0.25 }} />;
  const filtersOn = types.length > 0 || sports.length > 0;

  return (
    <Screen
      memory={`${view}:${status}`}
      onRefresh={onRefresh}
      refreshing={refreshing}
      top={
        <>
          <FeedTopBar title="Board" />
          <Segmented<BoardView> label="Board view" value={view} onChange={setView} options={[{ key: 'games', label: 'All games' }, { key: 'mine', label: 'My bets' }]} />
          {view === 'games' && (
            <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
              <Chip on={false} onClick={() => setSheet('status')} icon={<ScheduleRounded sx={{ fontSize: 18 }} />}>{STATUS_LABEL[status]} · {list.length}{down}</Chip>
              {following && <Chip on={followingOnly} onClick={() => setFollowingOnly(!followingOnly)} icon={<StarRounded sx={{ fontSize: 18 }} />}>Following</Chip>}
              <Chip on={types.length > 0} onClick={() => setSheet('types')}>{betTypeLabel(types)}{down}</Chip>
              {allSports.map((s) => <Chip key={s} on={sports.includes(s)} onClick={() => setSports(sports.includes(s) ? sports.filter((x) => x !== s) : [...sports, s])}>{s}</Chip>)}
            </Stack>
          )}
        </>
      }
      nav={<BottomNav value="board" onChange={onNavigate} />}
    >
      {view === 'mine' && <MyBetsSection tailed={tailed} onOpenIdea={onOpenIdea} />}
      {view === 'games' && followsNone && <Box sx={{ pt: 1 }}><PersonalizeCard onStart={onFindCappers} /></Box>}
      {view === 'games' && list.length === 0 && (
        <Box sx={{ px: 2.5, py: 3 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {followingOnly && following?.length && ideas.some((i) => !mine(i)) ? `${EMPTY[status]} Turn off Following to see everyone's.` : EMPTY[status]}
          </Typography>
          {filtersOn && <Button onClick={() => { setTypes([]); setSports([]); }} sx={{ mt: 1, fontWeight: 700, px: 0 }}>Clear filters</Button>}
        </Box>
      )}
      {view === 'games' && list.map((entry) => {
        const { game } = entry;
        const gi = entry.ideas;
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
            {gi.map((i) => {
              const yours = mine(i);
              const owner = handicappers.find((h) => h.id === ownerOf(i));
              return (
              <Box key={i.id}>
              <ButtonBase
                component="div"
                onClick={() => onOpenIdea?.(i)}
                sx={(t) => ({ display: 'flex', width: '100%', justifyContent: 'space-between', minWidth: 0, maxWidth: '100%', px: 1.25, py: 0.9, borderRadius: 2, gap: 1,
                  bgcolor: yours ? alpha(t.palette.primary.main, i.attribution === 'own' ? 0.06 : 0.025) : 'transparent',
                  border: yours ? 0 : 1, borderColor: 'divider' })}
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
                  {!yours && owner && onFollow && (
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
      <BottomSheet open={sheet === 'status'} onClose={() => setSheet(null)} label="Games">
        <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
          <Typography variant="h6" component="h2">Games</Typography>
          <Button onClick={() => setSheet(null)} sx={{ fontWeight: 700 }}>Done</Button>
        </Stack>
        <SheetBody>
          <Box role="radiogroup" aria-label="Games" sx={{ mx: -2.5 }}>
            {(['live', 'upcoming', 'final'] as GameStatus[]).filter((k) => k !== 'live' || hasLive).map((k) => (
              <ButtonBase key={k} role="radio" aria-checked={k === status} onClick={() => { setStatus(k); setSheet(null); }}
                sx={{ display: 'flex', width: '100%', justifyContent: 'space-between', textAlign: 'left', px: 2.5, py: 1.25 }}>
                <Box>
                  <Typography sx={{ fontWeight: 700 }}>{STATUS_LABEL[k]} · {byStatus[k].length}</Typography>
                  <Typography variant="caption" color="text.secondary">{STATUS_HINT[k]}</Typography>
                </Box>
                {k === status && <CheckRounded sx={{ color: 'primary.main' }} />}
              </ButtonBase>
            ))}
          </Box>
        </SheetBody>
      </BottomSheet>
      <BetTypeSheet open={sheet === 'types'} value={types} onChange={setTypes} onClose={() => setSheet(null)} title="Bet type" blurb="Show only these kinds of bets on the Board. Pick as many as you like." />
    </Screen>
  );
}
