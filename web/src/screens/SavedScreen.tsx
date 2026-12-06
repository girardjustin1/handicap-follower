import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import FavoriteRounded from '@mui/icons-material/FavoriteRounded';
import YouTube from '@mui/icons-material/YouTube';
import XIcon from '@mui/icons-material/X';
import type { BetIdea, Game, Handicapper, Moment } from '../domain/types';
import { stateAt, type GameFeed } from '../domain/game';
import { fmtKickoff, fmtTimestamp, teamShort } from '../domain/format';
import { ideaHeadline } from '../domain/derive';
import { PillTabs, Screen } from '../components/chrome';
import { BetRow, DiscordMark, Matchup } from '../components/bet';
import { Byline, PersonAvatar } from '../components/social';
import { CapperLink } from '../components/capperLink';
import { BackButton, BigTitle } from '../components/settings';
import type { SaveKind } from '../components/save';
import { useRemembered } from '../components/screenMemory';

/** One saved thing. `savedAt` (ISO) orders the list, newest first. */
export interface SavedEntry {
  kind: SaveKind;
  id: string;
  savedAt?: string;
}

export type SavedFilter = 'all' | SaveKind;

const FILTERS: { key: SavedFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'idea', label: 'Bets' },
  { key: 'moment', label: 'Moments' },
  { key: 'game', label: 'Games' },
  { key: 'capper', label: 'Handicappers' },
];
const NONE_YET: Record<SaveKind, string> = {
  idea: 'No bets saved yet. Tap ♥ on a bet idea.',
  moment: 'No moments saved yet. Tap ♥ under a moment from the show.',
  game: 'No games saved yet. Tap ♥ at the top of a game.',
  capper: 'No handicappers saved yet. Tap ♥ on a profile.',
};

interface Props {
  /** Everything saved, any order (the screen sorts newest first). */
  items: SavedEntry[];
  ideas: BetIdea[];
  moments: Moment[];
  handicappers: Handicapper[];
  /** Game pages by id. */
  games: Record<string, GameFeed>;
  /** Real games without a score page, by game key (live data): teams and kickoff only. */
  realGames?: Record<string, Game>;
  /** One grey line under the title: where these saves live ("Saved to your account…"). */
  note?: string;
  now: number;
  initialFilter?: SavedFilter;
  /** Show the "Removed" bar for this item, as if it was just unhearted. */
  initialRemoved?: SavedEntry;
  onBack?: () => void;
  onOpen?: (e: SavedEntry) => void;
  /** Unheart from the list. */
  onUnsave?: (e: SavedEntry) => void;
  /** Undo an unheart. */
  onRestore?: (e: SavedEntry) => void;
}

/**
 * Saved: everything you've hearted — bets, show moments, games and
 * handicappers — newest first, one tap back to it.
 */
export function SavedScreen({ items, ideas, moments, handicappers, games, realGames = {}, note, now, initialFilter = 'all', initialRemoved, onBack, onOpen, onUnsave, onRestore }: Props) {
  const [filter, setFilter] = useRemembered<SavedFilter>('saved.filter', initialFilter);
  const [removed, setRemoved] = useState<{ entry: SavedEntry; title: string } | null>(null);
  const capper = (id: string) => handicappers.find((h) => h.id === id);

  /** Resolve an entry to what it shows; entries whose content is gone are skipped. */
  const view = (e: SavedEntry): { title: string; node: ReactNode } | null => {
    switch (e.kind) {
      case 'idea': {
        const i = ideas.find((x) => x.id === e.id);
        return i ? { title: ideaHeadline(i), node: <BetRow idea={i} onOpen={() => onOpen?.(e)} /> } : null;
      }
      case 'moment': {
        const m = moments.find((x) => x.id === e.id);
        const h = m && capper(m.handicapperId);
        if (!m || !h) return null;
        return {
          title: `${h.name.split(' ')[0]}’s moment`,
          node: (
            <Row onOpen={() => onOpen?.(e)} icon={<CapperLink name={h.name} onOpen={onOpen && (() => onOpen({ kind: 'capper', id: h.id }))}><PersonAvatar person={h} size={40} /></CapperLink>}>
              <Byline person={h} postedAt={m.postedAt} now={now} onOpen={onOpen && (() => onOpen({ kind: 'capper', id: h.id }))} />
              <Typography variant="body2" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.text}</Typography>
              <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mt: 0.25, color: 'text.secondary' }}>
                {m.source.kind === 'youtube' ? <YouTube sx={{ fontSize: 15, color: '#FF0033' }} /> : m.source.kind === 'x' ? <XIcon sx={{ fontSize: 12 }} /> : <DiscordMark sx={{ fontSize: 13, color: '#5865F2' }} />}
                <Typography variant="caption">
                  {m.source.kind === 'youtube' ? `From the show · ${fmtTimestamp(m.source.t)}` : m.source.kind === 'x' ? 'Posted on X' : m.source.channel ? `Posted in #${m.source.channel}` : 'Posted in Discord'}
                  {m.ideaIds.length > 0 && ` · ${m.ideaIds.length} bet${m.ideaIds.length > 1 ? 's' : ''}`}
                </Typography>
              </Stack>
            </Row>
          ),
        };
      }
      case 'game': {
        const g = games[e.id];
        const rg = !g ? realGames[e.id] : undefined;
        if (rg) {
          const started = Date.parse(rg.startsAt) <= now;
          return {
            title: `${rg.awayAbbr} @ ${rg.homeAbbr}`,
            node: (
              <Row onOpen={() => onOpen?.(e)} icon={<Matchup sport={rg.sport} away={rg.awayAbbr} home={rg.homeAbbr} />}>
                <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{teamShort(rg.away, rg.sport)} @ {teamShort(rg.home, rg.sport)}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap component="div">{rg.sport} · {started ? 'Started ' : ''}{fmtKickoff(rg.startsAt)}</Typography>
              </Row>
            ),
          };
        }
        if (!g) return null;
        const st = stateAt(g);
        const score = st.phase === 'final' ? `Final ${st.score.away}–${st.score.home}` : st.phase === 'live' ? `Live ${st.score.away}–${st.score.home}` : fmtKickoff(g.starts_at);
        return {
          title: `${g.away.abbr} @ ${g.home.abbr}`,
          node: (
            <Row onOpen={() => onOpen?.(e)} icon={<Matchup sport={g.sport} away={g.away.abbr} home={g.home.abbr} />}>
              <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{teamShort(g.away.name)} @ {teamShort(g.home.name)}</Typography>
              <Typography variant="caption" color="text.secondary" noWrap component="div">{g.sport.toUpperCase()} · {score}</Typography>
            </Row>
          ),
        };
      }
      case 'capper': {
        const h = capper(e.id);
        if (!h) return null;
        return {
          title: h.name,
          node: (
            <Row onOpen={() => onOpen?.(e)} icon={<PersonAvatar person={h} size={40} />}>
              <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{h.name}</Typography>
              <Typography variant="caption" color="text.secondary" noWrap component="div">@{h.handle} · {h.tagline}</Typography>
            </Row>
          ),
        };
      }
    }
  };

  const sorted = [...items].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  const all = sorted.map((e) => ({ e, v: view(e) })).filter((x): x is { e: SavedEntry; v: NonNullable<ReturnType<typeof view>> } => !!x.v);
  const shown = filter === 'all' ? all : all.filter((x) => x.e.kind === filter);
  const shownRemoved = removed ?? (initialRemoved ? { entry: initialRemoved, title: view(initialRemoved)?.title ?? 'It' } : null);

  const unsave = (e: SavedEntry, title: string) => {
    onUnsave?.(e);
    setRemoved({ entry: e, title });
  };

  return (
    <Screen
      memory={filter}
      top={
        <>
          <Box sx={{ px: 1.5, pt: 1, pb: 0.5 }}>
            <BackButton onClick={onBack} />
          </Box>
          <BigTitle sx={{ px: 2.5, pt: 0.5, pb: note ? 0.5 : 1.5 }}>Saved</BigTitle>
          {note && <Typography variant="caption" color="text.secondary" component="p" sx={{ px: 2.5, pb: 1.5, m: 0 }}>{note}</Typography>}
          {all.length > 0 && <PillTabs<SavedFilter> dense value={filter} onChange={setFilter} tabs={FILTERS} />}
        </>
      }
      nav={
        shownRemoved && (
          <Stack direction="row" role="status" sx={{ flexShrink: 0, alignItems: 'center', gap: 1, px: 2.5, py: 1.5, pb: 3, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
            <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
              Removed <b>{shownRemoved.title}</b> from Saved
            </Typography>
            <ButtonBase
              onClick={() => {
                onRestore?.(shownRemoved.entry);
                setRemoved(null);
              }}
              sx={{ color: 'primary.main', fontWeight: 700, fontSize: 14, px: 1, py: 0.5, borderRadius: 1 }}
            >
              Undo
            </ButtonBase>
          </Stack>
        )
      }
    >
      {all.length === 0 ? (
        <Box sx={{ textAlign: 'center', px: 3, pt: 8 }}>
          <Box aria-hidden sx={{ width: 96, height: 96, borderRadius: 48, bgcolor: 'fade.main', color: '#fff', display: 'grid', placeItems: 'center', mx: 'auto' }}>
            <FavoriteRounded sx={{ fontSize: 52 }} />
          </Box>
          <BigTitle sx={{ mt: 3 }}>Nothing saved yet</BigTitle>
          <Typography sx={{ color: 'text.secondary', mt: 1.25, fontSize: 16 }}>Tap ♥ on a bet, a moment, a game or a handicapper to keep it here.</Typography>
        </Box>
      ) : shown.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 3 }}>{NONE_YET[filter as SaveKind]}</Typography>
      ) : (
        shown.map(({ e, v }) => (
          <Stack key={`${e.kind}-${e.id}`} direction="row" sx={{ alignItems: 'center', borderBottom: 1, borderColor: 'divider', pr: 1 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>{v.node}</Box>
            <IconButton aria-label={`Remove ${v.title} from Saved`} size="small" onClick={() => unsave(e, v.title)} sx={{ color: 'fade.main' }}>
              <FavoriteRounded fontSize="small" />
            </IconButton>
          </Stack>
        ))
      )}
    </Screen>
  );
}

/** A tappable saved row: icon · two lines. */
function Row({ icon, children, onOpen }: { icon: ReactNode; children: ReactNode; onOpen?: () => void }) {
  return (
    <ButtonBase component="div" onClick={onOpen} sx={{ width: '100%', textAlign: 'left', alignItems: 'center', justifyContent: 'flex-start', px: 2.5, py: 1.5, gap: 1.5 }}>
      {icon}
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </ButtonBase>
  );
}
