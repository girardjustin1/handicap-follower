import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import VerifiedRounded from '@mui/icons-material/VerifiedRounded';
import type { BetIdea, Handicapper } from '../domain/types';
import { insights } from '../domain/derive';
import { PersonAvatar } from '../components/social';
import { Page, Pill, TextLink, Title } from '../components/authKit';
import { srOnly } from '../components/a11y';

/** Last sign-up step: pick who to follow. Follows are saved as you tap (live in the app, local in the demo). */
export function OnboardFollowScreen({ handicappers, ideas, following, onToggle, onDone }: {
  handicappers: Handicapper[];
  ideas: BetIdea[];
  following: string[];
  onToggle?: (id: string) => void;
  onDone?: () => void;
}) {
  const count = handicappers.filter((h) => following.includes(h.id)).length;
  return (
    <Page
      footer={
        <>
          <Typography variant="body2" role="status" sx={{ color: 'text.secondary', textAlign: 'center', mb: 1.5 }}>
            {count ? `Following ${count}. You can change this anytime.` : 'Pick at least one to continue.'}
          </Typography>
          <Pill fullWidth disabled={count === 0} onClick={onDone}>Continue</Pill>
        </>
      }
    >
      <Title sx={{ mt: 1 }}>Who do you want to follow?</Title>
      <Typography sx={{ color: 'text.secondary', mt: 1.25, mb: 2 }}>
        Every bet they name, on air or on X, lands in your feed with the line attached.
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
        {handicappers.map((h) => {
          const on = following.includes(h.id);
          const s = insights(ideas, h.id);
          return (
            <Stack component="li" key={h.id} direction="row" spacing={1.75} sx={{ alignItems: 'center', py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
              <PersonAvatar person={h} size={48} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 16 }} noWrap>{h.name}</Typography>
                  {h.verified && <VerifiedRounded sx={{ fontSize: 16, color: 'primary.main' }} />}
                </Stack>
                <Typography variant="body2" sx={{ color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  @{h.handle} · {h.tagline}{s.total ? ` · ${s.total} bet${s.total === 1 ? '' : 's'}` : ''}
                </Typography>
              </Box>
              <Pill
                tone={on ? 'secondary' : 'primary'}
                aria-pressed={on}
                onClick={() => onToggle?.(h.id)}
                startIcon={on ? <CheckRounded /> : undefined}
                sx={{ height: 38, fontSize: 14, px: 1.5, width: 112, flexShrink: 0, '& .MuiButton-startIcon': { mr: 0.5 } }}
              >
                {on ? 'Following' : 'Follow'}
                <Box component="span" sx={srOnly}> {h.name}</Box>
              </Pill>
            </Stack>
          );
        })}
      </Box>
    </Page>
  );
}

/** "You're all set!" — a beat between sign-up and the feed. */
export function SuccessScreen({ title, subtitle = 'Taking you to your feed…', onReplay }: {
  title: string;
  subtitle?: string;
  /** Concept's clickable flow only: a tester control to start the flow over. */
  onReplay?: () => void;
}) {
  return (
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', px: 3, textAlign: 'center', position: 'relative' }}>
      <Box role="status" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Box sx={{ width: 84, height: 84, borderRadius: 42, border: 4, borderColor: 'tail.main', color: 'tail.main', display: 'grid', placeItems: 'center' }}>
          <CheckRounded sx={{ fontSize: 50 }} />
        </Box>
        <Title sx={{ mt: 3 }}>{title}</Title>
        {subtitle && <Typography sx={{ color: 'text.secondary', mt: 1 }}>{subtitle}</Typography>}
      </Box>
      {onReplay && (
        <Box sx={{ position: 'absolute', bottom: 'calc(32px + env(safe-area-inset-bottom))' }}>
          <TextLink onClick={onReplay}>Prototype: replay this flow</TextLink>
        </Box>
      )}
    </Box>
  );
}
