import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import PauseRounded from '@mui/icons-material/PauseRounded';
import StopRounded from '@mui/icons-material/StopRounded';
import RestartAltRounded from '@mui/icons-material/RestartAltRounded';
import { fmtTimestamp } from '../domain/format';
import { REPLAY, type Action, type State } from './store';
import type { Route } from './router';
import { SCREENS } from './manifest';

interface Props {
  state: State;
  dispatch: (a: Action) => void;
  go: (r: Route) => void;
  signedIn: boolean;
  /** Follows and the handicapper list come from Supabase (real Clerk session). */
  liveData?: boolean;
  onSignOut: () => void;
}

/** Local Storybook in dev; the copy published next to the prototype when hosted. */
const STORYBOOK_URL = import.meta.env.DEV ? 'http://localhost:6006' : `${import.meta.env.BASE_URL}storybook/`;

/** Tester-only controls, shown next to the phone on a laptop. */
export function ControlPanel({ state, dispatch, go, signedIn, liveData = false, onSignOut }: Props) {
  const live = state.live;
  const m = live ? REPLAY[live.index] : null;
  return (
    <Box sx={{ width: 300, flexShrink: 0, display: { xs: 'none', md: 'block' }, bgcolor: '#fff', borderRadius: 4, p: 2.5, boxShadow: '0 10px 30px rgba(14,18,32,0.08)', alignSelf: 'center' }}>
      <Typography variant="overline" color="text.secondary">Prototype controls</Typography>

      {!liveData && (<>
      <Typography variant="subtitle2" sx={{ mt: 1 }}>Live replay · Oct 8 show</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Replays the episode's {REPLAY.length} betting moments as if they were airing now. Each named bet fires an alert.
      </Typography>
      {live && m && m.source.kind === 'youtube' && (
        <Box sx={{ mb: 1.5 }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
            <Typography variant="caption" sx={{ fontWeight: 700 }}>Moment {live.index + 1} of {REPLAY.length}</Typography>
            <Typography variant="caption" color="text.secondary">{fmtTimestamp(m.source.t)} into the show</Typography>
          </Stack>
          <LinearProgress variant="determinate" value={((live.index + 1) / REPLAY.length) * 100} sx={{ height: 6, borderRadius: 3 }} />
        </Box>
      )}
      <Stack direction="row" spacing={1}>
        {!live ? (
          <Button variant="contained" startIcon={<PlayArrowRounded />} onClick={() => { dispatch({ type: 'liveStart' }); go({ name: 'tab', tab: 'feed' }); }}>
            Go live
          </Button>
        ) : (
          <>
            <Button variant="contained" startIcon={live.playing ? <PauseRounded /> : <PlayArrowRounded />} onClick={() => dispatch({ type: 'liveToggle' })}>
              {live.playing ? 'Pause' : 'Resume'}
            </Button>
            <Button variant="outlined" onClick={() => dispatch({ type: 'liveTick' })}>Next</Button>
            <Button color="inherit" startIcon={<StopRounded />} onClick={() => dispatch({ type: 'liveStop' })}>End</Button>
          </>
        )}
      </Stack>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={live?.speedMs ?? 4000}
        onChange={(_, v) => v && dispatch({ type: 'speed', ms: v })}
        disabled={!live}
        sx={{ mt: 1.5 }}
      >
        <ToggleButton value={8000}>Slow</ToggleButton>
        <ToggleButton value={4000}>Normal</ToggleButton>
        <ToggleButton value={1500}>Fast</ToggleButton>
      </ToggleButtonGroup>

      <Divider sx={{ my: 2.5 }} />
      </>)}
      <Typography variant="subtitle2" sx={{ mb: 1 }}>Jump to</Typography>
      <Stack spacing={0.5}>
        {SCREENS.map((j) => (
          <Button key={j.id} size="small" color="inherit" onClick={() => go(j.route)} sx={{ justifyContent: 'flex-start', borderRadius: 2 }}>
            {j.label}
          </Button>
        ))}
      </Stack>

      <Button size="small" color="inherit" onClick={() => { if (signedIn) onSignOut(); go({ name: 'auth', step: 'welcome' }); }} sx={{ justifyContent: 'flex-start', borderRadius: 2, mt: 0.5 }}>
        {signedIn ? 'Sign out · see the login flow' : 'Login flow'}
      </Button>
      <Button size="small" href={STORYBOOK_URL} target="_blank" sx={{ mt: 1, borderRadius: 2 }}>
        Open Storybook ↗
      </Button>

      <Divider sx={{ my: 2.5 }} />
      {!liveData && (
        <Button size="small" color="inherit" startIcon={<RestartAltRounded />} onClick={() => { dispatch({ type: 'reset' }); go({ name: 'tab', tab: 'feed' }); }}>
          Reset votes, follows & comments
        </Button>
      )}
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
        {liveData
          ? 'Live data: every confirmed bet, its TheRundown prices and grade, and your votes, takes, comments and reactions are real Supabase rows. The live replay is demo-only.'
          : "Real: Nick's quotes, timestamps and bets from the Oct 8 episode. Sample: prices, other users, votes, comments. Nothing is saved."}
      </Typography>
    </Box>
  );
}
