/**
 * Concept: Signals — what the shows say besides their picks (injury and starter news, weather,
 * games they pass on, fade spots, public money), each tied to its game with how the line has
 * moved since it was said, and the markets it points at. Research leads, not picks.
 * Storybook only (src/concepts/README.md); data in signalsData.ts is SAMPLE.
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AirRounded from '@mui/icons-material/AirRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import LocalHospitalRounded from '@mui/icons-material/LocalHospitalRounded';
import PeopleAltRounded from '@mui/icons-material/PeopleAltRounded';
import RemoveCircleRounded from '@mui/icons-material/RemoveCircleRounded';
import ShowChartRounded from '@mui/icons-material/ShowChartRounded';
import SwapHorizRounded from '@mui/icons-material/SwapHorizRounded';
import TrendingDownRounded from '@mui/icons-material/TrendingDownRounded';
import type { BetIdea, Handicapper } from '../../domain/types';
import { fmtDay, fmtKickoff } from '../../domain/format';
import { BottomNav, FeedTopBar, ProfileTopBar, Screen } from '../../components/chrome';
import { BetRow, Matchup, SportTag } from '../../components/bet';
import { Chip } from '../../components/capperControls';
import { KIND_LABEL, LEAN_RECORDS, type Signal, type SignalKind } from './signalsData';

const ICON: Record<SignalKind, typeof AirRounded> = {
  injury: LocalHospitalRounded,
  starter: SwapHorizRounded,
  weather: AirRounded,
  avoided: RemoveCircleRounded,
  fade: TrendingDownRounded,
  public: PeopleAltRounded,
};
const TINT: Record<SignalKind, string> = {
  injury: 'fade.main', starter: 'primary.main', weather: 'text.secondary', avoided: 'text.secondary', fade: 'warning.main', public: 'primary.main',
};
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

/** "Line since Kostos said it: BAL +1.5 → +4.5, moved 3 toward CIN" — or "hasn't moved yet". */
function LineSince({ s }: { s: Signal }) {
  if (!s.line) return null;
  const still = s.line.moved === 0;
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1.25, px: 1.25, py: 0.9, borderRadius: 2, bgcolor: 'background.subtle' }}>
      <ShowChartRounded sx={{ fontSize: 18, color: still ? 'primary.main' : 'text.secondary' }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{s.line.from} → {s.line.to}</Typography>
        <Typography variant="caption" sx={{ fontWeight: 700, color: still ? 'primary.main' : 'text.secondary' }}>
          {still ? 'Hasn’t moved yet' : `Moved ${s.line.moved}${s.line.toward ? ` toward ${s.line.toward}` : ''}`}
          <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> since {time(s.saidAt)}</Box>
        </Typography>
      </Box>
    </Stack>
  );
}

export function SignalCard({ s, handicappers, onOpenGame, compact = false }: { s: Signal; handicappers: Handicapper[]; onOpenGame?: () => void; compact?: boolean }) {
  const Icon = ICON[s.kind];
  const names = s.by.map((id) => handicappers.find((h) => h.id === id)?.name ?? id);
  const who = s.kind === 'avoided' ? names.join(', ') : names[0];
  return (
    <Box sx={{ px: 2, py: 1.75, borderBottom: 1, borderColor: 'divider' }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
        <Box sx={{ width: 34, height: 34, borderRadius: 99, display: 'grid', placeItems: 'center', bgcolor: 'background.subtle', color: TINT[s.kind], flexShrink: 0 }}>
          <Icon sx={{ fontSize: 19 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ fontWeight: 700, letterSpacing: 0.3 }}>
            {KIND_LABEL[s.kind].toUpperCase()}
            {!compact && <> · {s.game.awayAbbr} @ {s.game.homeAbbr} · {fmtKickoff(s.game.startsAt)}</>}
          </Typography>
          <Typography variant="subtitle2" sx={{ mt: 0.25, lineHeight: 1.3 }}>{s.headline}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontStyle: 'italic', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            “{s.quote}”
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
            {who} · {s.kind === 'avoided' ? 'no pick on this game' : `said at ${time(s.saidAt)}`}
          </Typography>
          <LineSince s={s} />
          {s.lookAt.length > 0 && (
            <Typography variant="caption" component="div" sx={{ mt: 1 }}>
              <Box component="span" sx={{ color: 'text.secondary', fontWeight: 700 }}>Look at: </Box>
              {s.lookAt.join(' · ')}
            </Typography>
          )}
        </Box>
        {onOpenGame && (
          <ButtonBase aria-label={`Open ${s.game.awayAbbr} @ ${s.game.homeAbbr}`} onClick={onOpenGame} sx={{ borderRadius: 99, p: 0.5, color: 'text.secondary' }}>
            <ChevronRightRounded />
          </ButtonBase>
        )}
      </Stack>
    </Box>
  );
}

type Filter = 'all' | SignalKind;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'starter', label: 'Starters' }, { key: 'injury', label: 'Injuries' },
  { key: 'avoided', label: 'Avoided' }, { key: 'fade', label: 'Fade spots' }, { key: 'public', label: 'Public money' }, { key: 'weather', label: 'Weather' },
];

/** The research list: every signal from the shows, newest first, grouped by day. */
export function SignalsScreen({ signals, handicappers, now, initialFilter = 'all', onOpenGame }: { signals: Signal[]; handicappers: Handicapper[]; now: number; initialFilter?: Filter; onOpenGame?: (s: Signal) => void }) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const shown = [...signals].filter((s) => filter === 'all' || s.kind === filter).sort((a, b) => b.saidAt.localeCompare(a.saidAt));
  const days = [...new Set(shown.map((s) => fmtDay(s.saidAt, now)))];
  return (
    <Screen top={<FeedTopBar title="Signals" />} nav={<BottomNav value="board" />}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, pb: 1 }}>
        What the shows said besides their picks: news, games they passed on, and spots to fade — with how the line has moved since.
      </Typography>
      <Stack direction="row" spacing={1} sx={{ px: 2, pb: 1.5, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {FILTERS.map((f) => <Chip key={f.key} on={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</Chip>)}
      </Stack>
      {days.map((d) => (
        <Box key={d}>
          <Typography variant="overline" color="text.secondary" sx={{ display: 'block', px: 2, pt: 1 }}>{d}</Typography>
          {shown.filter((s) => fmtDay(s.saidAt, now) === d).map((s) => <SignalCard key={s.id} s={s} handicappers={handicappers} onOpenGame={onOpenGame ? () => onOpenGame(s) : undefined} />)}
        </Box>
      ))}
      {!shown.length && <Typography color="text.secondary" sx={{ px: 2.5, py: 4, textAlign: 'center' }}>No signals of this kind yet.</Typography>}
    </Screen>
  );
}

/** A game page with its signals above the bets. */
export function GameSignalsScreen({ game, signals, ideas, handicappers }: { game: Signal['game']; signals: Signal[]; ideas: BetIdea[]; handicappers: Handicapper[] }) {
  return (
    <Screen top={<ProfileTopBar subtitle={`${game.awayAbbr} @ ${game.homeAbbr}`} />}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2, pt: 1.5 }}>
        <Matchup sport={game.sport} away={game.awayAbbr} home={game.homeAbbr} size={44} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ lineHeight: 1.25 }}>{game.away}</Typography>
          <Typography variant="subtitle1" sx={{ lineHeight: 1.25 }}>@ {game.home}</Typography>
          <Typography variant="caption" color="text.secondary" component="div"><SportTag sport={game.sport} /> · {fmtKickoff(game.startsAt)}</Typography>
        </Box>
      </Stack>
      <Box sx={{ px: 2, pt: 3, pb: 0.5 }}>
        <Typography variant="subtitle1">Signals</Typography>
        <Typography variant="body2" color="text.secondary">From the shows, not picks. The line is the spread since it was said.</Typography>
      </Box>
      {signals.map((s) => <SignalCard key={s.id} s={s} handicappers={handicappers} compact />)}
      <Box sx={{ px: 2, pt: 3, pb: 1 }}><Typography variant="subtitle1">Bets on this game</Typography></Box>
      {ideas.length ? ideas.map((i) => <BetRow key={i.id} idea={i} />) : <Typography variant="body2" color="text.secondary" sx={{ px: 2 }}>The game’s bets, as on today’s game page.</Typography>}
      <Box sx={{ height: 24 }} />
    </Screen>
  );
}

/** On a profile: the leans' record next to the picks', so you can tell whose leans are worth a look. */
export function LeanRecordCard({ h }: { h: Handicapper }) {
  const r = LEAN_RECORDS[h.id];
  if (!r) return null;
  const pct = ([w, l]: [number, number]) => Math.round((w / (w + l)) * 100);
  const row = (label: string, [w, l]: [number, number], note: string) => (
    <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', py: 0.75 }}>
      <Box>
        <Typography sx={{ fontWeight: 700 }}>{label}</Typography>
        <Typography variant="caption" color="text.secondary">{note}</Typography>
      </Box>
      <Typography sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
        {w}-{l} <Box component="span" sx={{ color: pct([w, l]) >= 50 ? 'tail.main' : 'fade.main' }}>({pct([w, l])}%)</Box>
      </Typography>
    </Stack>
  );
  return (
    <Box sx={{ mx: 2, my: 1.5, px: 2, py: 1, borderRadius: 3, bgcolor: 'background.subtle' }}>
      {row('Picks', r.picks, 'What they bet')}
      <Box sx={{ borderTop: 1, borderColor: 'divider' }} />
      {row('Leans', r.leans, '“I like it, but I’m not betting it”')}
    </Box>
  );
}

/** A profile header with the lean card, as it would sit above the Insights charts. */
export function ProfileLeansScreen({ h }: { h: Handicapper }) {
  return (
    <Screen top={<ProfileTopBar person={h} />}>
      <Typography variant="h6" sx={{ px: 2.5, pt: 1 }}>{h.name}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5 }}>Record · picks and leans</Typography>
      <LeanRecordCard h={h} />
      <Typography variant="body2" color="text.secondary" sx={{ px: 2.5 }}>
        Leans are graded like picks but never count in the record. A capper whose leans beat their picks is worth listening to closely.
      </Typography>
    </Screen>
  );
}
