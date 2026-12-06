import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';
import { teamLogo, useSportsArt, type ArtPlayer } from '../sports/art';

/**
 * A team in a circle. With sports art (the Storybook and the prototype) it is the team's logo
 * on white; without it (the real app, or a team the set doesn't have) it is the abbreviation
 * on `hue`, exactly as before.
 */
export function TeamCircle({ sport, abbr, size, hue, textScale = 0.28, sx }: { sport?: string; abbr: string; size: number; hue: string; textScale?: number; sx?: SxProps<Theme> }) {
  const logo = teamLogo(useSportsArt(), sport, abbr);
  const base = { width: size, height: size, borderRadius: size, display: 'grid', placeItems: 'center', flexShrink: 0, boxSizing: 'border-box' } as const;
  if (logo) {
    return (
      <Box sx={[base, { bgcolor: '#fff', boxShadow: 'inset 0 0 0 1px rgba(14,18,32,0.08)', overflow: 'hidden' }, ...(Array.isArray(sx) ? sx : [sx])]}>
        <Box component="img" src={logo.url} alt={abbr} title={logo.name} draggable={false} sx={{ width: '72%', height: '72%', objectFit: 'contain', display: 'block' }} />
      </Box>
    );
  }
  return (
    <Box sx={[base, { bgcolor: hue, color: '#fff', fontSize: size * textScale, fontWeight: 800 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {abbr}
    </Box>
  );
}

/** A player's headshot in a circle. Only ever drawn when the art resolved one (see playerHeadshot). */
export function PlayerCircle({ player, size, sx }: { player: ArtPlayer; size: number; sx?: SxProps<Theme> }) {
  return (
    <Box sx={[{ width: size, height: size, borderRadius: size, flexShrink: 0, boxSizing: 'border-box', overflow: 'hidden', bgcolor: '#E9ECF3' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <Box component="img" src={player.url} alt={player.name} title={player.name} draggable={false} sx={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 12%', display: 'block' }} />
    </Box>
  );
}

/** A team inside a line of text: a small logo before the abbreviation when there is one, else just the abbreviation. */
export function TeamInline({ sport, abbr }: { sport?: string; abbr: string }) {
  const logo = teamLogo(useSportsArt(), sport, abbr);
  if (!logo) return <>{abbr}</>;
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: '3px', verticalAlign: 'bottom' }}>
      <Box component="img" src={logo.url} alt="" draggable={false} sx={{ width: 14, height: 14, objectFit: 'contain' }} />
      {abbr}
    </Box>
  );
}
