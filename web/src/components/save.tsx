/**
 * Saved = bookmarks. Anything with a ♥ (a bet idea, a show moment, a game, a
 * handicapper) can be saved, and the ♥ in the top bar opens the Saved page.
 *
 * App provides SaveContext: handicappers are your Favorites (Account & settings,
 * Supabase in the real app); bets, moments and games live in the prototype store
 * on this device until real bets are live. Without a provider (Storybook) a heart
 * still toggles, locally, so every story stays clickable with no network.
 */
import { createContext, useContext, useState } from 'react';
import IconButton from '@mui/material/IconButton';
import type { SxProps, Theme } from '@mui/material/styles';
import FavoriteBorderRounded from '@mui/icons-material/FavoriteBorderRounded';
import FavoriteRounded from '@mui/icons-material/FavoriteRounded';

export type SaveKind = 'idea' | 'moment' | 'game' | 'capper';

export interface SaveApi {
  isSaved: (kind: SaveKind, id: string) => boolean;
  toggle: (kind: SaveKind, id: string) => void;
}

export const SaveContext = createContext<SaveApi | null>(null);

/** Is this saved, and a toggle. Falls back to local state outside the app (Storybook). */
export function useSaved(kind: SaveKind, id: string, initial = false) {
  const api = useContext(SaveContext);
  const [local, setLocal] = useState(initial);
  if (api) return { saved: api.isSaved(kind, id), toggle: () => api.toggle(kind, id) };
  return { saved: local, toggle: () => setLocal((v) => !v) };
}

/**
 * The ♥ toggle. `round`: a 40px grey round button (top bars). `plain`: a small
 * bare icon (cards, rows). `image`: white on a dark scrim (over a banner).
 * The label stays "Save <what>"; aria-pressed says whether it's saved.
 */
export function HeartButton({ kind, id, label, variant = 'plain', initial, sx }: {
  kind: SaveKind;
  id: string;
  /** What it saves, for screen readers: "Ravens +3.5". */
  label: string;
  variant?: 'round' | 'plain' | 'image';
  /** Starting state when there's no provider (stories). */
  initial?: boolean;
  sx?: SxProps<Theme>;
}) {
  const { saved, toggle } = useSaved(kind, id, initial);
  const Icon = saved ? FavoriteRounded : FavoriteBorderRounded;
  const base: SxProps<Theme> =
    variant === 'image'
      ? { color: saved ? '#FF5A6E' : '#fff', bgcolor: 'rgba(0,0,0,0.25) !important' }
      : variant === 'round'
        ? { color: saved ? 'fade.main' : 'text.primary' }
        : { color: saved ? 'fade.main' : 'text.secondary' };
  return (
    <IconButton
      aria-label={`Save ${label}`}
      aria-pressed={saved}
      size={variant === 'plain' ? 'small' : 'medium'}
      onClick={(e) => {
        e.stopPropagation();
        toggle();
      }}
      sx={[base, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      <Icon fontSize={variant === 'plain' ? 'small' : 'medium'} />
    </IconButton>
  );
}
