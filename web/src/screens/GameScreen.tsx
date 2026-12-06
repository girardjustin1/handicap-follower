import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PlayCircleRounded from '@mui/icons-material/PlayCircleRounded';
import type { BetIdea, Game, Handicapper } from '../domain/types';
import { type GameFeed, legSide, spreadFor, stateAt, trackIdea } from '../domain/game';
import { BOOKS, fmtKickoff, fmtLine, fmtPrice, shortName, teamShort } from '../domain/format';
import { bestLine, ideaTitle } from '../domain/derive';
import { ProfileTopBar, Screen } from '../components/chrome';
import { BetRow, BookButton, Matchup, SportTag } from '../components/bet';
import { HeartButton } from '../components/save';
import { PlayRow, QuarterTable, Scoreboard, SpreadChart, TrackedBet, type ChartPick } from '../components/game';
import { CapperLink } from '../components/capperLink';

interface Props {
  /** The game page's id (route / fixture key), for the ♥. */
  id?: string;
  feed: GameFeed;
  /** Bet ideas with a leg on this game. */
  ideas: BetIdea[];
  handicappers: Handicapper[];
  /** When the idea was said on air (the moment's time). */
  pickedAt?: (idea: BetIdea) => string | undefined;
  /** Show the game as of this play. Omit to show it as fetched. */
  atPlay?: number;
  replay?: { playing: boolean; onToggle: () => void };
  onBack?: () => void;
  onOpenIdea?: (idea: BetIdea) => void;
  onOpenHandicapper?: (h: Handicapper) => void;
  /** Start a replay of a finished game, play by play. */
  onWatchReplay?: () => void;
}

function SectionLabel({ children, sub, right }: { children: React.ReactNode; sub?: string; right?: React.ReactNode }) {
  return (
    <Box sx={{ px: 2, pt: 3, pb: 1 }}>
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Typography variant="subtitle1">{children}</Typography>
        {right}
      </Stack>
      {sub && <Typography variant="body2" color="text.secondary">{sub}</Typography>}
    </Box>
  );
}

const SPREADISH = new Set(['spread', 'teaser']);
const fmtUpdated = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';

/** One game: the score as it happens, every followed bet tracked against it, and how the line moved. */
export function GameScreen({ id, feed, ideas, handicappers, pickedAt, atPlay, replay, onBack, onOpenIdea, onOpenHandicapper, onWatchReplay }: Props) {
  const [allPlays, setAllPlays] = useState(false);
  const g = stateAt(feed, atPlay);
  const capper = (i: BetIdea) => handicappers.find((h) => h.id === (i.guestId ?? i.handicapperId)) ?? handicappers.find((h) => h.id === i.handicapperId)!;

  // Chart the side the handicappers are on.
  const spreadIdeas = ideas.filter((i) => SPREADISH.has(i.betType));
  const legs = spreadIdeas.flatMap((i) => trackIdea(i, feed, g).map((x) => ({ idea: i, leg: x.leg })));
  const side = (legs.map((x) => legSide(x.leg)).find(Boolean) ?? 'home') as 'away' | 'home';
  const team = side === 'home' ? feed.home : feed.away;
  const spread = spreadFor(feed, side);
  const kickoff = Date.parse(feed.starts_at);
  const end = g.phase === 'pre' ? Math.min(Date.parse(feed.fetched_at), kickoff) : kickoff;
  const seen = new Set<string>();
  const picks: ChartPick[] = [];
  for (const { idea } of legs) {
    const at = pickedAt?.(idea);
    if (!at || seen.has(idea.momentId)) continue;
    seen.add(idea.momentId);
    picks.push({ t: Date.parse(at), who: shortName(capper(idea).name), label: ideaTitle(idea) });
  }
  const close = spread.points.at(-1);
  const open = spread.points[0];

  // Pre-game: the lead bet, one tap from the slip. A spread on the charted side
  // shows DraftKings' real line now; anything else falls back to sample prices.
  const lead = ideas.find((i) => i.attribution === 'own' && i.legs.length === 1) ?? ideas[0];
  const leadLeg = lead?.legs[0];
  const realLine = lead?.betType === 'spread' && leadLeg && legSide(leadLeg) === side && close ? close : null;
  const dk = lead?.lines.find((l) => l.book === 'draftkings');
  const best = realLine ? dk : lead && bestLine(lead);
  const recent = [...g.plays].reverse();
  const shown = g.phase === 'live' ? recent.slice(0, 8) : allPlays ? recent : recent.filter((p) => p.scoring);

  return (
    <Screen
      top={
        <ProfileTopBar
          subtitle={`${feed.away.abbr} @ ${feed.home.abbr}`}
          onBack={onBack}
          actions={id ? <HeartButton kind="game" id={id} label={`${feed.away.abbr} @ ${feed.home.abbr}`} variant="round" /> : undefined}
        />
      }
      nav={
        g.phase === 'pre' && lead && best ? (
          <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0, alignItems: 'center', px: 2, pt: 1.25, pb: 3, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {realLine && leadLeg ? (
                <>
                  <Typography variant="caption" color="text.secondary" component="div" noWrap>DraftKings now</Typography>
                  <Typography variant="subtitle2" noWrap>
                    {teamShort(team.name)} {fmtLine(realLine.line)}
                    {realLine.price !== null && ` ${fmtPrice(realLine.price)}`}
                    <Box component="span" sx={{ fontWeight: 500, color: 'text.secondary' }}> · said {fmtLine(leadLeg.statedLine)}</Box>
                  </Typography>
                </>
              ) : (
                <>
                  <Typography variant="caption" color="text.secondary" component="div">Best line · {BOOKS[best.book].name}{lead.linesAreSample ? ' (sample)' : ''}</Typography>
                  <Typography variant="subtitle2" noWrap>
                    {ideaTitle(lead)} <Box component="span" sx={{ fontWeight: 500, color: 'text.secondary' }}>{fmtPrice(best.price)}</Box>
                  </Typography>
                </>
              )}
            </Box>
            <BookButton line={best} selection={ideaTitle(lead)} />
          </Stack>
        ) : undefined
      }
    >
      <Scoreboard feed={feed} g={g} replay={replay} />
      {g.phase === 'final' && onWatchReplay && feed.plays.length > 0 && (
        <Box sx={{ px: 2, pb: 1 }}>
          <ButtonBase onClick={onWatchReplay} sx={{ width: '100%', gap: 1, py: 1.25, borderRadius: 99, bgcolor: 'background.subtle', fontWeight: 700, fontSize: 14 }}>
            <PlayCircleRounded sx={{ color: 'primary.main' }} /> Watch it play by play
          </ButtonBase>
        </Box>
      )}

      <SectionLabel
        sub={g.phase === 'final' ? 'Here’s how the calls finished.' : undefined}
        right={<Typography variant="caption" color="text.secondary">{ideas.length} from the shows</Typography>}
      >
        {g.phase === 'final' ? 'Final whistle.' : g.phase === 'live' ? 'Bets, live' : 'Bets on this game'}
      </SectionLabel>
      {ideas.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2 }}>No one you follow has a bet on this game yet.</Typography>
      ) : (
        ideas.map((i) => <TrackedBet key={i.id} idea={i} author={capper(i)} legs={trackIdea(i, feed, g)} mine={i.myVote === 'tail'} onOpen={() => onOpenIdea?.(i)} onOpenAuthor={onOpenHandicapper && (() => onOpenHandicapper(capper(i)))} />)
      )}

      {g.phase !== 'pre' && (
        <>
          {/* Outside football the engine keeps the score, not the play-by-play: no empty list. */}
          {feed.plays.length > 0 && <SectionLabel
            right={
              g.phase === 'final' && (
                <ButtonBase onClick={() => setAllPlays(!allPlays)} sx={{ color: 'primary.main', fontWeight: 700, fontSize: 13 }}>
                  {allPlays ? 'Scoring plays' : `All ${g.plays.length} plays`}
                </ButtonBase>
              )
            }
          >
            {g.phase === 'live' ? 'Play by play' : allPlays ? 'Every play' : 'Scoring plays'}
          </SectionLabel>}
          {shown.map((p, idx) => <PlayRow key={p.seq} play={p} fresh={g.phase === 'live' && idx === 0} />)}
          <SectionLabel>{feed.sport === 'MLB' ? 'Score by inning' : feed.sport === 'NHL' ? 'Score by period' : 'Score by quarter'}</SectionLabel>
          <QuarterTable feed={feed} g={g} />
        </>
      )}

      {/* A live game polled by the engine may have no saved line history: no empty chart then. */}
      {(!feed.live || spread.points.length > 0) && (
        <>
          <SectionLabel>{teamShort(team.name)} spread</SectionLabel>
          {close && open && (
            <Box sx={{ px: 2, pb: 0.5 }}>
              <Typography variant="mono" component="div" sx={{ fontSize: 28, lineHeight: 1.1 }}>
                {fmtLine(close.line)}
                {close.price !== null && <Box component="span" sx={{ fontSize: 15, color: 'text.secondary', ml: 1 }}>{fmtPrice(close.price)}</Box>}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {g.phase === 'pre' ? 'Now' : 'At kickoff'} at DraftKings · opened {fmtLine(open.line)} · moved {spread.points.length - 1} times
              </Typography>
            </Box>
          )}
          <SpreadChart points={spread.points} end={end} endLabel={g.phase === 'pre' ? 'Now' : 'Closed at'} picks={picks} team={team.name} book="DraftKings" />
        </>
      )}

      <SectionLabel>Game info</SectionLabel>
      <Stack spacing={0.75} sx={{ px: 2 }}>
        {[
          ['Kickoff', fmtKickoff(feed.starts_at)],
          ['Where', feed.venue],
          ['TV', feed.broadcast],
        ].map(([k, v]) => v && (
          <Stack key={k} direction="row" sx={{ justifyContent: 'space-between' }}>
            <Typography variant="body2" color="text.secondary">{k}</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{v}</Typography>
          </Stack>
        ))}
      </Stack>
      <Typography variant="caption" color="text.disabled" component="div" sx={{ px: 2, pt: 2, pb: 3 }}>
        Score, plays and line history: {feed.source}{feed.live ? `, updated ${fmtUpdated(feed.live.updatedAt)}` : ''}.{ideas.some((i) => i.linesAreSample) ? ' Book prices and tail counts are sample data.' : ' Book prices: TheRundown, as the engine last saved them.'}
      </Typography>
    </Screen>
  );
}

/** Replays a game's real plays, one every `ms`, so the screen can be watched "live". */
export function useReplay(total: number, start = 0, ms = 1500) {
  const [at, setAt] = useState(start);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setAt((i) => Math.min(i + 1, total - 1)), ms);
    return () => clearInterval(id);
  }, [playing, total, ms]);
  const done = at >= total - 1;
  return { at, playing: playing && !done, toggle: () => setPlaying((p) => !p) };
}

/** The Game screen on a replay clock. */
export function LiveGameScreen({ start = 0, ms, ...props }: Omit<Props, 'atPlay' | 'replay'> & { start?: number; ms?: number }) {
  const r = useReplay(props.feed.plays.length, start, ms);
  return <GameScreen {...props} atPlay={r.at} replay={{ playing: r.playing, onToggle: r.toggle }} />;
}

/**
 * A real game we have no saved TheRundown feed for: who's playing, when, and every
 * bet on it with its grade. No score, plays or line chart — we don't have them, so
 * nothing is drawn (TheRundown is only called server-side).
 */
export function GameInfoScreen({ id, game, ideas, handicappers, now, onBack, onOpenIdea, onOpenHandicapper }: {
  /** The game's key (domain/derive gameKey): what the ♥ saves. No heart without it. */
  id?: string;
  game: Game;
  /** The clock, to tell pre-game from started. */
  now: number;
  ideas: BetIdea[];
  handicappers: Handicapper[];
  onBack?: () => void;
  onOpenIdea?: (idea: BetIdea) => void;
  onOpenHandicapper?: (h: Handicapper) => void;
}) {
  const started = Date.parse(game.startsAt) <= now;
  const graded = ideas.filter((i) => i.result !== 'pending').length;
  const who = (i: BetIdea) => (i.attribution === 'guest' ? i.guestName : handicappers.find((h) => h.id === i.handicapperId)?.name);
  // The profile behind that name: a guest we follow, else the show's capper (an unknown guest has none).
  const whose = (i: BetIdea) => handicappers.find((h) => h.id === (i.attribution === 'guest' ? i.guestId : i.handicapperId));
  return (
    <Screen
      top={
        <ProfileTopBar
          subtitle={`${game.awayAbbr} @ ${game.homeAbbr}`}
          onBack={onBack}
          actions={id ? <HeartButton kind="game" id={id} label={`${game.awayAbbr} @ ${game.homeAbbr}`} variant="round" /> : undefined}
        />
      }
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2, pt: 1.5 }}>
        <Matchup sport={game.sport} away={game.awayAbbr} home={game.homeAbbr} size={44} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ lineHeight: 1.25 }}>{game.away}</Typography>
          <Typography variant="subtitle1" sx={{ lineHeight: 1.25 }}>@ {game.home}</Typography>
          <Typography variant="caption" color="text.secondary" component="div"><SportTag sport={game.sport} /> · {fmtKickoff(game.startsAt)}</Typography>
        </Box>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5 }}>
        {started ? 'No live score for this game here yet.' : 'Pre-game.'} Scores and play-by-play show for games we track; the bets below are graded as results come in.
      </Typography>

      <SectionLabel sub={graded ? `${graded} of ${ideas.length} graded.` : undefined} right={<Typography variant="caption" color="text.secondary">{ideas.length} from the shows</Typography>}>
        Bets on this game
      </SectionLabel>
      {ideas.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2 }}>No one you follow has a bet on this game yet.</Typography>
      ) : (
        ideas.map((i) => (
          <Box key={i.id} sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <BetRow idea={i} onOpen={() => onOpenIdea?.(i)} />
            {who(i) && <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 2.5, mt: -1, pb: 1 }}><CapperLink inline name={who(i)!} onOpen={onOpenHandicapper && whose(i) ? () => onOpenHandicapper(whose(i)!) : undefined}>{who(i)}</CapperLink>{i.attribution === 'lean' ? ' · lean' : ''}</Typography>}
          </Box>
        ))
      )}
      <Box sx={{ height: 24 }} />
    </Screen>
  );
}
