import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import RemoveCircleRounded from '@mui/icons-material/RemoveCircleRounded';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import TrendingUpRounded from '@mui/icons-material/TrendingUpRounded';
import HourglassTopRounded from '@mui/icons-material/HourglassTopRounded';
import PauseRounded from '@mui/icons-material/PauseRounded';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import type { BetIdea, Handicapper, Leg } from '../domain/types';
import type { GameFeed, GameState, Play, Track, TrackStatus } from '../domain/game';
import { lineAt, periodLabel, periodName, quarterLabel } from '../domain/game';
import { BET_TYPE_LABEL, fmtKickoff, fmtLine, fmtPrice, shortName, teamShort } from '../domain/format';
import { ideaTitle } from '../domain/derive';
import { LiveDot } from './feedItems';
import { PersonAvatar } from './social';
import { CapperLink } from './capperLink';
import { MONO } from '../theme/theme';
import { srOnly } from './a11y';
import { TeamCircle } from './teamCircle';

const ET = 'America/New_York';
const fmtWhen = (t: number) => new Date(t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: ET });

// ---- scoreboard -------------------------------------------------------------------

/** A team on the scoreboard: its logo with sports art (the Storybook and the prototype), else its abbreviation. */
function TeamMark({ sport, abbr, dark, size = 44 }: { sport?: string; abbr: string; dark: boolean; size?: number }) {
  return <TeamCircle sport={sport} abbr={abbr} size={size} hue={dark ? '#0E1220' : '#5B6478'} />;
}

/** The hero: both teams, the score, and where the game is right now. */
export function Scoreboard({ feed, g, replay }: { feed: GameFeed; g: GameState; replay?: { playing: boolean; onToggle: () => void } }) {
  const pre = g.phase === 'pre';
  const winner = g.phase === 'final' ? (g.score.away > g.score.home ? 'away' : g.score.home > g.score.away ? 'home' : null) : null;
  const score = (side: 'away' | 'home') => (
    <Typography variant="mono" sx={{ fontSize: 40, lineHeight: 1, fontWeight: 700, color: winner && winner !== side ? 'text.secondary' : 'text.primary' }}>
      {g.score[side]}
    </Typography>
  );
  return (
    <Box sx={{ px: 2, pt: 1, pb: 2 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Stack sx={{ alignItems: 'center', width: 64 }} spacing={0.5}>
          <TeamMark sport={feed.sport} abbr={feed.away.abbr} dark />
          <Typography variant="caption" color="text.secondary" noWrap>{teamShort(feed.away.name)}</Typography>
        </Stack>
        {!pre && score('away')}
        <Stack sx={{ alignItems: 'center', flex: 1, minWidth: 0 }} spacing={0.25}>
          {g.phase === 'live' && (
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              <LiveDot />
              <Typography variant="caption" sx={{ fontWeight: 800, color: 'fade.main', letterSpacing: '0.06em' }}>LIVE</Typography>
            </Stack>
          )}
          <Typography variant="subtitle1" sx={{ lineHeight: 1.2 }}>
            {pre ? fmtKickoff(feed.starts_at) : g.phase === 'final' ? 'Final' : [g.quarter ? periodName(feed.sport, g.quarter) : 'Live', g.clock].filter(Boolean).join(' · ')}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {pre ? feed.broadcast ?? '' : g.phase === 'live' ? g.last?.situation ?? '' : feed.broadcast ?? ''}
          </Typography>
        </Stack>
        {!pre && score('home')}
        <Stack sx={{ alignItems: 'center', width: 64 }} spacing={0.5}>
          <TeamMark sport={feed.sport} abbr={feed.home.abbr} dark={false} />
          <Typography variant="caption" color="text.secondary" noWrap>{teamShort(feed.home.name)}</Typography>
        </Stack>
      </Stack>
      {g.phase === 'live' && g.last && (
        <Box sx={{ mt: 1.5, px: 1.5, py: 1, borderRadius: 2, bgcolor: 'background.subtle' }}>
          <Typography variant="body2" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {g.last.team && <b>{g.last.team} · </b>}
            {g.last.text}
          </Typography>
        </Box>
      )}
      {replay && (
        <Stack direction="row" sx={{ justifyContent: 'center', mt: 1 }}>
          <ButtonBase onClick={replay.onToggle} sx={{ gap: 0.5, px: 1.25, py: 0.5, borderRadius: 99, fontSize: 12, fontWeight: 700, color: 'text.secondary', border: 1, borderColor: 'divider' }}>
            {replay.playing ? <PauseRounded sx={{ fontSize: 16 }} /> : <PlayArrowRounded sx={{ fontSize: 16 }} />}
            {replay.playing ? 'Replaying the real game' : 'Paused'} · play {g.plays.length} of {feed.plays.length}
          </ButtonBase>
        </Stack>
      )}
    </Box>
  );
}

// ---- line chart -----------------------------------------------------------------

export interface ChartPick {
  t: number;
  who: string;
  label: string;
}

const W = 358;
const H = 150;
const PAD = { l: 34, r: 12, t: 18, b: 22 };

/**
 * One side's spread over the week before kickoff, as a step line (lines move in
 * jumps). Dashed line = where it opened. Dots = when a handicapper named the bet.
 * Tap or drag to read any moment.
 */
export function SpreadChart({ points, end, endLabel, picks, team, book }: {
  points: { t: number; line: number; price: number | null }[];
  /** Right edge: kickoff, or now for a game that hasn't started. */
  end: number;
  endLabel: string;
  picks: ChartPick[];
  team: string;
  book: string;
}) {
  const th = useTheme();
  const [scrub, setScrub] = useState<number | null>(null);
  if (!points.length) {
    return <Typography variant="body2" color="text.secondary" sx={{ px: 2 }}>No line history yet.</Typography>;
  }
  const t0 = points[0].t;
  const t1 = Math.max(end, points.at(-1)!.t);
  const lines = points.map((p) => p.line);
  const lo = Math.floor(Math.min(...lines) - 0.5);
  const hi = Math.ceil(Math.max(...lines) + 0.5);
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + ((hi - v) / (hi - lo || 1)) * (H - PAD.t - PAD.b);

  let d = `M${x(points[0].t)},${y(points[0].line)}`;
  for (const p of points.slice(1)) d += ` H${x(p.t)} V${y(p.line)}`;
  d += ` H${x(t1)}`;

  const yTicks: number[] = [];
  const step = hi - lo > 4 ? 2 : 1;
  for (let v = lo; v <= hi; v += step) yTicks.push(v);

  // A label at each midnight ET between the ends.
  const xTicks: { t: number; label: string }[] = [];
  const day = (t: number) => new Date(t).toLocaleDateString('en-US', { weekday: 'short', timeZone: ET });
  for (let t = t0 + 3600_000; t < t1; t += 3600_000) {
    if (day(t) !== day(t - 3600_000)) xTicks.push({ t, label: day(t) });
  }

  const open = points[0];
  const close = points.at(-1)!;
  const at = scrub === null ? null : lineAt(points, scrub);
  const summary = `${team} spread at ${book}: opened ${fmtLine(open.line)} ${day(open.t)}, moved ${points.length - 1} times, ${endLabel.toLowerCase()} ${fmtLine(close.line)}.${picks.map((p) => ` ${p.who} named ${p.label} ${fmtWhen(p.t)}, when it was ${fmtLine(lineAt(points, p.t)?.line ?? null)}.`).join('')}`;

  const pick = (clientX: number, el: SVGRectElement) => {
    const r = el.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * (W - PAD.l - PAD.r);
    setScrub(Math.min(t1, Math.max(t0, t0 + (px / (W - PAD.l - PAD.r)) * (t1 - t0))));
  };
  const ink = th.palette.text.secondary;
  const surface = th.palette.background.default;

  return (
    <Box sx={{ position: 'relative', px: 2 }}>
      <Box sx={{ height: 22 }}>
        {at && (
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {fmtWhen(scrub!)} · <Box component="span" sx={{ fontFamily: MONO }}>{fmtLine(at.line)}{at.price !== null && ` (${fmtPrice(at.price)})`}</Box>
          </Typography>
        )}
      </Box>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={summary} style={{ display: 'block', touchAction: 'pan-y' }}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={th.palette.divider} strokeWidth={1} />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" fontSize={10.5} fill={ink} fontFamily={th.typography.fontFamily}>{fmtLine(v)}</text>
          </g>
        ))}
        {xTicks.map((tk) => (
          <text key={tk.t} x={x(tk.t)} y={H - 6} textAnchor="middle" fontSize={10.5} fill={ink} fontFamily={th.typography.fontFamily}>{tk.label}</text>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(open.line)} y2={y(open.line)} stroke={ink} strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
        <path d={d} fill="none" stroke={th.palette.primary.main} strokeWidth={2} strokeLinejoin="round" />
        {picks.map((p) => {
          const v = lineAt(points, p.t)?.line;
          if (v === undefined) return null;
          return (
            <g key={`${p.who}-${p.t}`}>
              <circle cx={x(p.t)} cy={y(v)} r={5} fill={th.palette.primary.main} stroke={surface} strokeWidth={2} />
              <text x={x(p.t)} y={y(v) - 10} textAnchor="middle" fontSize={10.5} fontWeight={700} fill={th.palette.text.primary} fontFamily={th.typography.fontFamily}>{p.who}</text>
            </g>
          );
        })}
        {at && (
          <>
            <line x1={x(scrub!)} x2={x(scrub!)} y1={PAD.t - 6} y2={H - PAD.b} stroke={ink} strokeWidth={1} />
            <circle cx={x(scrub!)} cy={y(at.line)} r={4} fill={th.palette.primary.main} stroke={surface} strokeWidth={2} />
          </>
        )}
        <rect
          x={PAD.l}
          y={0}
          width={W - PAD.l - PAD.r}
          height={H}
          fill="transparent"
          onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setScrub(null)}
        />
      </svg>
      <Stack direction="row" spacing={2} sx={{ pl: `${(PAD.l / W) * 100}%`, mt: 0.5, color: 'text.secondary' }} aria-hidden>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <Box sx={{ width: 16, borderTop: '1.5px dashed', borderColor: 'text.secondary' }} />
          <Typography variant="caption">Opened {fmtLine(open.line)}</Typography>
        </Stack>
        {picks.length > 0 && (
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box sx={{ width: 10, height: 10, borderRadius: 5, bgcolor: 'primary.main' }} />
            <Typography variant="caption">Said on air</Typography>
          </Stack>
        )}
      </Stack>
      <Box component="p" sx={srOnly}>{summary}</Box>
    </Box>
  );
}

// ---- bets on the game -------------------------------------------------------------

const STATUS: Record<TrackStatus, { text: string; color: string; Icon: typeof CheckCircleRounded }> = {
  pending: { text: 'Not started', color: 'text.secondary', Icon: ScheduleRounded },
  ahead: { text: 'On track', color: 'tail.main', Icon: TrendingUpRounded },
  behind: { text: 'Needs more', color: 'pending.main', Icon: HourglassTopRounded },
  won: { text: 'Won', color: 'tail.main', Icon: CheckCircleRounded },
  lost: { text: 'Lost', color: 'fade.main', Icon: CancelRounded },
  push: { text: 'Push', color: 'text.secondary', Icon: RemoveCircleRounded },
};

export function StatusBadge({ status }: { status: TrackStatus }) {
  const s = STATUS[status];
  return (
    <Stack direction="row" spacing={0.4} sx={{ alignItems: 'center', color: s.color, flexShrink: 0 }}>
      <s.Icon sx={{ fontSize: 16 }} />
      <Typography variant="caption" sx={{ fontWeight: 800 }}>{s.text}</Typography>
    </Stack>
  );
}

/** Progress toward a yardage line. The tick is the line; the bar runs past it. */
/**
 * Progress toward a prop's line: the bar ends at the line, so the fill is how far there you are
 * (12 of 40 rec yds fills 30%). Past the line the bar grows to the value and the line stays marked
 * where it was. The numbers sit beside it: "12 / 40".
 */
export function PropMeter({ value, target, status }: { value: number; target: number; status: TrackStatus }) {
  const v = Math.max(0, value);
  const max = Math.max(target, v) || 1;
  const fill = status === 'won' ? 'tail.main' : status === 'lost' ? 'fade.main' : 'primary.main';
  const lineAt = (target / max) * 100;
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mt: 1 }}>
      <Box sx={{ position: 'relative', flex: 1, height: 8, borderRadius: 4, bgcolor: 'background.subtle' }} aria-hidden>
        <Box sx={{ position: 'absolute', inset: 0, right: 'auto', width: `${(v / max) * 100}%`, borderRadius: 4, bgcolor: fill, transition: 'width 400ms ease' }} />
        {/* The line: the bar's end, or where it was once the value passed it. */}
        <Box sx={{ position: 'absolute', top: -4, bottom: -4, left: `calc(${lineAt}% - ${lineAt >= 100 ? 2 : 1}px)`, width: 2, borderRadius: 1, bgcolor: 'text.primary' }} />
      </Box>
      <Typography variant="mono" sx={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', minWidth: 56, textAlign: 'right' }}>
        {value}<Box component="span" sx={{ color: 'text.secondary', fontWeight: 500 }}> / {target}</Box>
      </Typography>
    </Stack>
  );
}

export function TrackedBet({ idea, author, legs, mine, onOpen, onOpenAuthor }: {
  idea: BetIdea;
  author: Handicapper;
  legs: { leg: Leg; track: Track | null }[];
  mine?: boolean;
  onOpen?: () => void;
  /** Their avatar and name open the capper's profile (the rest of the row opens the bet). */
  onOpenAuthor?: () => void;
}) {
  const multi = idea.legs.length > 1;
  return (
    <>
      {legs.map(({ leg, track }) => (
        <ButtonBase key={leg.selection} component="div" onClick={onOpen} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
            <CapperLink name={author.name} onOpen={onOpenAuthor}><PersonAvatar person={author} size={32} /></CapperLink>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{multi ? leg.selection : ideaTitle(idea)}</Typography>
                {track && <StatusBadge status={track.status} />}
              </Stack>
              <Typography variant="caption" color="text.secondary" component="div" noWrap>
                <CapperLink inline name={author.name} onOpen={onOpenAuthor}>{shortName(author.name)}</CapperLink>
                {idea.attribution === 'lean' ? ' · lean' : idea.attribution === 'guest' ? ` · guest pick` : ''}
                {multi ? ` · ${idea.teaserPoints ? `${idea.teaserPoints}-pt ` : ''}${BET_TYPE_LABEL[idea.betType].toLowerCase()} leg` : ` · ${BET_TYPE_LABEL[idea.betType]}`}
                {mine && <Box component="span" sx={{ color: 'primary.main', fontWeight: 700 }}> · You tailed</Box>}
              </Typography>
              {track && track.status !== 'pending' && (
                <Typography variant="body2" sx={{ mt: 0.5 }}>{track.label}</Typography>
              )}
              {track?.meter && track.status !== 'pending' && <PropMeter value={track.meter.value} target={track.meter.target} status={track.status} />}
            </Box>
          </Stack>
        </ButtonBase>
      ))}
    </>
  );
}

// ---- box score + plays ----------------------------------------------------------------

export function QuarterTable({ feed, g }: { feed: GameFeed; g: GameState }) {
  const regulation = feed.sport === 'MLB' ? 9 : feed.sport === 'NHL' ? 3 : 4;
  const cols = Math.max(regulation, g.byPeriod.away.length, g.byPeriod.home.length);
  // Baseball's nine-plus innings need narrower cells to fit a phone.
  const cell = { width: cols > 6 ? 24 : 34, textAlign: 'center' as const };
  const row = (abbr: string, pts: number[], total: number) => (
    <Stack direction="row" sx={{ alignItems: 'center', py: 0.75 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, flex: 1 }}>{abbr}</Typography>
      {Array.from({ length: cols }, (_, i) => (
        <Typography key={i} variant="mono" sx={{ ...cell, fontSize: 14, color: pts[i] === undefined ? 'text.disabled' : 'text.primary' }}>{pts[i] ?? '–'}</Typography>
      ))}
      <Typography variant="mono" sx={{ ...cell, fontSize: 14, fontWeight: 800 }}>{total}</Typography>
    </Stack>
  );
  return (
    <Box sx={{ px: 2 }}>
      <Stack direction="row" sx={{ borderBottom: 1, borderColor: 'divider', pb: 0.5 }}>
        <Box sx={{ flex: 1 }} />
        {Array.from({ length: cols }, (_, i) => (
          <Typography key={i} variant="caption" color="text.secondary" sx={cell}>{periodLabel(feed.sport, i + 1)}</Typography>
        ))}
        <Typography variant="caption" color="text.secondary" sx={cell}>T</Typography>
      </Stack>
      {row(feed.away.abbr, g.byPeriod.away, g.score.away)}
      {row(feed.home.abbr, g.byPeriod.home, g.score.home)}
    </Box>
  );
}

const SCORE_TAG: Record<string, string> = { rushing_touchdown: 'TD', passing_touchdown: 'TD', field_goal_good: 'FG', safety: 'SAF' };

export function PlayRow({ play, fresh }: { play: Play; fresh?: boolean }) {
  const th = useTheme();
  const tag = play.scoring ? SCORE_TAG[play.type] ?? 'PTS' : null;
  return (
    <Stack
      direction="row"
      spacing={1.25}
      sx={{
        px: 2,
        py: 1.1,
        borderBottom: 1,
        borderColor: 'divider',
        alignItems: 'flex-start',
        bgcolor: tag ? alpha(th.palette.primary.main, 0.04) : 'transparent',
        ...(fresh && { animation: 'playIn 600ms ease', '@keyframes playIn': { from: { backgroundColor: alpha(th.palette.primary.main, 0.16) } } }),
      }}
    >
      <Box sx={{ width: 44, flexShrink: 0 }}>
        <Typography variant="mono" component="div" sx={{ fontSize: 12 }}>{quarterLabel(play.q)}</Typography>
        <Typography variant="mono" component="div" sx={{ fontSize: 12, color: 'text.secondary' }}>{play.clock}</Typography>
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: tag ? 700 : 400 }}>
          {play.team && <Box component="span" sx={{ fontWeight: 800 }}>{play.team} · </Box>}
          {play.text}
        </Typography>
      </Box>
      {tag && (
        <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
          <Box sx={{ display: 'inline-block', px: 0.75, borderRadius: 1, bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 11, fontWeight: 800 }}>{tag}</Box>
          <Typography variant="mono" component="div" sx={{ fontSize: 12, mt: 0.25 }}>{play.score[0]}–{play.score[1]}</Typography>
        </Box>
      )}
    </Stack>
  );
}

// ---- live status on the Board ------------------------------------------------------

/** "● Q3 7:12 · FSU 14–10 LOU" while a game is on, "Final · FSU 24–17 LOU" after (live/games.ts liveChip). */
export function GameStatusChip({ chip }: { chip: { kind: 'live' | 'final'; label: string; score: string } }) {
  const live = chip.kind === 'live';
  return (
    <Stack direction="row" spacing={0.75} component="span" sx={{ display: 'inline-flex', alignItems: 'center', minWidth: 0 }}>
      {live && <LiveDot />}
      <Typography component="span" variant="caption" noWrap sx={{ fontWeight: 800, color: live ? 'fade.main' : 'text.secondary', letterSpacing: live ? '0.02em' : 0 }}>
        {chip.label}
      </Typography>
      <Typography component="span" variant="caption" noWrap sx={{ fontWeight: 700, fontFamily: MONO, color: 'text.primary' }}>{chip.score}</Typography>
    </Stack>
  );
}
