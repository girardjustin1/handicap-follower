import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import InputBase from '@mui/material/InputBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import SearchRounded from '@mui/icons-material/SearchRounded';
import CancelRounded from '@mui/icons-material/CancelRounded';
import type { BetIdea, Handicapper, Person } from '../domain/types';
import { ideaHeadline, ideaTitle } from '../domain/derive';
import { fmtKickoff } from '../domain/format';
import { LegMark, Matchup, SportTag } from '../components/bet';
import { PersonAvatar } from '../components/social';
import { Screen } from '../components/chrome';
import { SAMPLES, useAutofill } from '../components/autofill';
import { useRemembered } from '../components/screenMemory';

export type SearchTab = 'cappers' | 'bets' | 'people';

interface Props {
  handicappers: Handicapper[];
  ideas: BetIdea[];
  users: Person[];
  following: string[];
  initialQuery?: string;
  initialTab?: SearchTab;
  onCancel?: () => void;
  onToggleFollow?: (id: string) => void;
  onOpenHandicapper?: (h: Handicapper) => void;
  onOpenIdea?: (i: BetIdea) => void;
}

const matches = (q: string, ...fields: (string | undefined)[]) => {
  const n = q.trim().toLowerCase().replace(/^@/, '');
  return !n || fields.some((f) => f?.toLowerCase().includes(n));
};

function FollowPill({ on, onClick }: { on: boolean; onClick?: () => void }) {
  return (
    <Button
      size="small"
      onClick={onClick}
      sx={(t) => ({
        minWidth: 84, px: 2, fontSize: 13,
        bgcolor: on ? 'background.subtle' : alpha(t.palette.primary.main, 0.1),
        color: on ? 'text.secondary' : 'primary.main',
        '&:hover': { bgcolor: on ? 'background.subtle' : alpha(t.palette.primary.main, 0.16) },
      })}
    >
      {on ? 'Following' : 'Follow'}
    </Button>
  );
}

/** Search: handicappers, bets and people — from the feed's search button. */
export function SearchScreen({ handicappers, ideas, users, following, initialQuery = '', initialTab = 'cappers', onCancel, onToggleFollow, onOpenHandicapper, onOpenIdea }: Props) {
  const [q, setQ] = useRemembered('search.q', initialQuery);
  const [tab, setTab] = useRemembered<SearchTab>('search.tab', initialTab);
  const fill = useAutofill();

  const cappers = handicappers.filter((h) => matches(q, h.name, h.handle, h.tagline));
  const bets = ideas.filter((i) => matches(q, ideaTitle(i), ...i.legs.flatMap((l) => [l.game.away, l.game.home, l.game.awayAbbr, l.game.homeAbbr, l.game.sport]), i.guestName));
  const people = users.filter((u) => u.id !== 'me' && matches(q, u.name, u.handle));
  const capper = (id: string) => handicappers.find((h) => h.id === id);

  const empty = (what: string) => (
    <Box sx={{ px: 3, py: 6, textAlign: 'center' }}>
      <Typography variant="subtitle1">No {what} match “{q}”</Typography>
      <Typography variant="body2" color="text.secondary">Try a name, a handle, or a team.</Typography>
    </Box>
  );

  return (
    <Screen
      memory={tab}
      top={
        <Box sx={{ px: 2, pt: 1, pb: 1.25 }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Stack direction="row" spacing={1} sx={{ flex: 1, alignItems: 'center', px: 1.5, py: 0.75, borderRadius: 99, border: 1, borderColor: 'divider' }}>
              <SearchRounded sx={{ color: 'text.secondary', fontSize: 20 }} />
              <InputBase
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={fill(q, setQ, SAMPLES.search)}
                placeholder="Handicappers, bets, people"
                inputProps={{ 'aria-label': 'Search' }}
                sx={{ flex: 1, fontSize: 15 }}
              />
              {q && (
                <ButtonBase aria-label="Clear search" onClick={() => setQ('')} sx={{ borderRadius: 99, color: 'text.disabled' }}>
                  <CancelRounded sx={{ fontSize: 18 }} />
                </ButtonBase>
              )}
            </Stack>
            <ButtonBase onClick={onCancel} sx={{ fontSize: 15, fontWeight: 500, color: 'text.primary' }}>Cancel</ButtonBase>
          </Stack>
          <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
            {([['cappers', 'Handicappers'], ['bets', 'Bets'], ['people', 'People']] as const).map(([k, label]) => (
              <ButtonBase
                key={k}
                onClick={() => setTab(k)}
                sx={{
                  flex: 1, py: 0.9, borderRadius: 1.5, fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
                  border: 1, borderColor: tab === k ? 'transparent' : 'divider',
                  bgcolor: tab === k ? 'background.subtle' : 'transparent',
                  color: tab === k ? 'text.primary' : 'text.secondary',
                }}
              >
                {label}
              </ButtonBase>
            ))}
          </Stack>
        </Box>
      }
    >
      {tab === 'cappers' && (cappers.length ? cappers.map((h) => (
        <Stack key={h.id} direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
          <ButtonBase onClick={() => onOpenHandicapper?.(h)} sx={{ borderRadius: 99 }}><PersonAvatar person={h} size={48} /></ButtonBase>
          <ButtonBase onClick={() => onOpenHandicapper?.(h)} sx={{ flex: 1, minWidth: 0, display: 'block', textAlign: 'left' }}>
            <Typography variant="subtitle1" noWrap>{h.name}</Typography>
            <Typography variant="body2" color="text.secondary" noWrap>@{h.handle} · {h.tagline}</Typography>
          </ButtonBase>
          <FollowPill on={following.includes(h.id)} onClick={() => onToggleFollow?.(h.id)} />
        </Stack>
      )) : empty('handicappers'))}

      {tab === 'bets' && (bets.length ? bets.map((i) => {
        const leg = i.legs[0];
        const who = i.guestName ?? capper(i.handicapperId)?.name;
        return (
          <ButtonBase key={i.id} onClick={() => onOpenIdea?.(i)} sx={{ width: '100%', textAlign: 'left', gap: 1.5, px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
            {i.legs.length === 1 ? <LegMark leg={leg} /> : <Matchup sport={leg.game.sport} away={leg.game.awayAbbr} home={leg.game.homeAbbr} />}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{ideaHeadline(i)}</Typography>
              <Typography variant="caption" color="text.secondary" component="div" noWrap>
                <SportTag sport={leg.game.sport} /> · {who} · {fmtKickoff(leg.game.startsAt)}
              </Typography>
            </Box>
            <Typography variant="caption" sx={{ color: 'tail.main', fontWeight: 700 }}>{i.tails} tailed</Typography>
          </ButtonBase>
        );
      }) : empty('bets'))}

      {tab === 'people' && (people.length ? people.map((u) => (
        <Stack key={u.id} direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
          <PersonAvatar person={u} size={48} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle1" noWrap>{u.name}</Typography>
            <Typography variant="body2" color="text.secondary" noWrap>@{u.handle}</Typography>
          </Box>
          <FollowPill on={following.includes(u.id)} onClick={() => onToggleFollow?.(u.id)} />
        </Stack>
      )) : empty('people'))}
    </Screen>
  );
}
