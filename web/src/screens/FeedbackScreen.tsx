import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { BackButton, BigTitle, PageState, Pill, SettingsPage } from '../components/settings';
import { fmtAgo } from '../domain/format';
import type { FeedbackApi, FeedbackEntry } from '../live/feedback';

type Load = { status: 'loading' } | { status: 'denied' } | { status: 'error'; error: string } | { status: 'ready'; items: FeedbackEntry[] };

/**
 * Owner only: every feedback note friends sent from the app, newest first, with who
 * sent it, the screen they were on and the build. Anyone else gets "Not available"
 * (the database wouldn't hand them the rows anyway: RLS on is_admin()).
 */
export function FeedbackScreen({ api, now, onBack, onOpenRoute }: {
  /** Null while signed out (shows Not available). */
  api: FeedbackApi | null;
  now: number;
  onBack?: () => void;
  /** Open the screen a note was sent from ("#/idea/…"). */
  onOpenRoute?: (hash: string) => void;
}) {
  const [load, setLoad] = useState<{ for: FeedbackApi | null; gen: number; state: Load } | null>(null);
  const [gen, setGen] = useState(0);

  useEffect(() => {
    if (!api) return;
    let live = true;
    api.list().then(
      (items) => live && setLoad({ for: api, gen, state: { status: 'ready', items } }),
      (e: { code?: string; message?: string }) =>
        live && setLoad({ for: api, gen, state: e.code === '42501' ? { status: 'denied' } : { status: 'error', error: e.message || 'Couldn’t load feedback.' } }),
    );
    return () => {
      live = false;
    };
  }, [api, gen]);

  const st: Load = !api ? { status: 'denied' } : load && load.for === api && load.gen === gen ? load.state : { status: 'loading' };
  const back = <BackButton onClick={onBack} />;

  if (st.status === 'loading') {
    return (
      <SettingsPage left={back} title="Feedback">
        <PageState status="loading" />
      </SettingsPage>
    );
  }
  if (st.status === 'denied') {
    return (
      <SettingsPage left={back}>
        <BigTitle sx={{ mt: 1 }}>Not available</BigTitle>
        <Typography sx={{ color: 'text.secondary', mt: 1.5, fontSize: 17, lineHeight: 1.45 }}>
          This page is only for the people who run ROAR. Your own feedback still reaches them.
        </Typography>
        <Pill tone="secondary" sx={{ mt: 3 }} onClick={onBack}>Back</Pill>
      </SettingsPage>
    );
  }
  if (st.status === 'error') {
    return (
      <SettingsPage left={back} title="Feedback">
        <PageState status="error" error={st.error} onRetry={() => setGen((g) => g + 1)} />
      </SettingsPage>
    );
  }

  const items = st.items;
  return (
    <SettingsPage left={back}>
      <BigTitle sx={{ mt: 1 }}>Feedback</BigTitle>
      <Typography sx={{ color: 'text.secondary', mt: 1, mb: 2 }}>
        {items.length ? `${items.length} note${items.length === 1 ? '' : 's'} from friends, newest first. Only admins see this.` : 'Nothing yet. Notes from the Feedback button land here.'}
      </Typography>
      <Stack component="ul" spacing={1.25} sx={{ listStyle: 'none', p: 0, m: 0, pb: 4 }}>
        {items.map((f) => (
          <Box component="li" key={f.id} sx={{ p: 1.75, borderRadius: 3, bgcolor: 'background.subtle' }}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
              <Box aria-label={f.mood ? `Feeling ${f.mood}` : 'No face picked'} role="img" sx={{ fontSize: 26, lineHeight: 1, width: 30, flexShrink: 0, textAlign: 'center' }}>
                {f.mood ?? '·'}
              </Box>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
                  {f.from ? `${f.from.name} · @${f.from.handle}` : 'A former member'}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  {fmtAgo(f.createdAt, now)} · {f.appVersion || 'unknown build'}
                </Typography>
                {f.text ? (
                  <Typography variant="body2" sx={{ mt: 0.75, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.text}</Typography>
                ) : (
                  <Typography variant="body2" sx={{ mt: 0.75, color: 'text.secondary', fontStyle: 'italic' }}>Just the face, no note.</Typography>
                )}
                <Box
                  component={onOpenRoute && f.route ? 'button' : 'span'}
                  onClick={onOpenRoute && f.route ? () => onOpenRoute(f.route) : undefined}
                  sx={{ mt: 0.75, display: 'inline-block', p: 0, border: 0, bgcolor: 'transparent', font: 'inherit', fontSize: 13, fontWeight: 700, color: onOpenRoute && f.route ? 'primary.main' : 'text.secondary', cursor: onOpenRoute && f.route ? 'pointer' : 'default', textAlign: 'left' }}
                >
                  On {f.screen}
                </Box>
              </Box>
            </Stack>
          </Box>
        ))}
      </Stack>
    </SettingsPage>
  );
}
