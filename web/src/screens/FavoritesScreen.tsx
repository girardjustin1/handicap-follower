import { useState } from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import CheckRounded from '@mui/icons-material/CheckRounded';
import StarRounded from '@mui/icons-material/StarRounded';
import { BackButton, BigTitle, PageState, Pill, SettingsPage, SettingsRow, StatusLine } from '../components/settings';
import { PersonAvatar } from '../components/social';
import { CapperLink } from '../components/capperLink';
import type { Handicapper } from '../domain/types';
import type { AccountSnapshot, Result } from '../account/types';

/**
 * Favorites: the handicappers you never want to miss. Empty → a big star and
 * "Add favorites"; picking toggles each one straight away (saved per tap).
 */
export function FavoritesScreen({ account, handicappers, initialPicking = false, onBack, onAdd, onRemove, onOpenCapper }: {
  account: AccountSnapshot;
  /** Everyone you can pick from. */
  handicappers: Handicapper[];
  initialPicking?: boolean;
  onBack?: () => void;
  onAdd?: (id: string) => Promise<Result>;
  onRemove?: (id: string) => Promise<Result>;
  /** A favorite's avatar and name open their profile. */
  onOpenCapper?: (id: string) => void;
}) {
  const [picking, setPicking] = useState(initialPicking);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const favs = account.favorites.map((id) => handicappers.find((h) => h.id === id)).filter((h): h is Handicapper => !!h);

  const toggle = async (h: Handicapper) => {
    const on = account.favorites.includes(h.id);
    setBusy(h.id);
    setError(null);
    const r = (await (on ? onRemove?.(h.id) : onAdd?.(h.id))) ?? { ok: true };
    setBusy(null);
    if (!r.ok) setError(r.error);
  };

  if (account.status !== 'ready') {
    return (
      <SettingsPage left={<BackButton onClick={onBack} />}>
        <PageState status={account.status} error={account.error} />
      </SettingsPage>
    );
  }

  if (picking) {
    return (
      <SettingsPage left={<BackButton onClick={() => setPicking(false)} />} title="Add favorites" footer={<Pill fullWidth onClick={() => setPicking(false)}>Done</Pill>}>
        <Typography sx={{ color: 'text.secondary', mt: 0.5, mb: 1.5 }}>Tap a handicapper to pin them. Tap again to unpin.</Typography>
        {handicappers.map((h) => {
          const on = account.favorites.includes(h.id);
          return (
            <SettingsRow
              key={h.id}
              icon={<PersonAvatar person={h} size={44} />}
              label={h.name}
              sub={`@${h.handle}`}
              onClick={busy ? undefined : () => void toggle(h)}
              end={
                busy === h.id ? (
                  <CircularProgress size={22} aria-label={`Saving ${h.name}`} />
                ) : (
                  <Box
                    aria-label={on ? `${h.name} is a favorite` : `${h.name} is not a favorite`}
                    role="img"
                    sx={(t) => ({
                      width: 30, height: 30, borderRadius: 15, display: 'grid', placeItems: 'center',
                      bgcolor: on ? t.palette.tail.main : 'transparent', color: '#fff',
                      border: on ? 'none' : `2px solid ${t.palette.divider}`,
                    })}
                  >
                    {on && <CheckRounded sx={{ fontSize: 20 }} />}
                  </Box>
                )
              }
            />
          );
        })}
        <StatusLine tone="error">{error}</StatusLine>
      </SettingsPage>
    );
  }

  if (!favs.length) {
    return (
      <SettingsPage left={<BackButton onClick={onBack} />} footer={<Pill fullWidth onClick={() => setPicking(true)}>Add favorites</Pill>}>
        <Box sx={{ textAlign: 'center', pt: 8 }}>
          <Box aria-hidden sx={{ width: 96, height: 96, borderRadius: 48, bgcolor: 'tail.main', color: '#fff', display: 'grid', placeItems: 'center', mx: 'auto' }}>
            <StarRounded sx={{ fontSize: 56 }} />
          </Box>
          <BigTitle sx={{ mt: 3 }}>Create a Favorites list</BigTitle>
          <Typography sx={{ color: 'text.secondary', mt: 1.25, fontSize: 16 }}>Pin the handicappers you never want to miss.</Typography>
        </Box>
      </SettingsPage>
    );
  }

  return (
    <SettingsPage left={<BackButton onClick={onBack} />} footer={<Pill fullWidth onClick={() => setPicking(true)}>Add favorites</Pill>}>
      <BigTitle sx={{ mt: 1, mb: 1.5 }}>Favorites</BigTitle>
      {favs.map((h) => (
        <SettingsRow
          key={h.id}
          icon={<CapperLink focusable={false} name={h.name} onOpen={onOpenCapper && (() => onOpenCapper(h.id))}><PersonAvatar person={h} size={44} /></CapperLink>}
          label={<CapperLink inline name={h.name} onOpen={onOpenCapper && (() => onOpenCapper(h.id))}>{h.name}</CapperLink>}
          sub={`@${h.handle}`}
          end={
            <Pill tone="secondary" size="small" busy={busy === h.id} busyLabel={`Removing ${h.name}`} disabled={!!busy} onClick={() => void toggle(h)} aria-label={`Remove ${h.name}`}>
              Remove
            </Pill>
          }
        />
      ))}
      <StatusLine tone="error">{error}</StatusLine>
    </SettingsPage>
  );
}
