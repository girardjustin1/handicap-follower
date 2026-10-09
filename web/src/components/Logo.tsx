import Box from '@mui/material/Box';

/**
 * The app mark, left of the title on every tab's top bar. A placeholder until the
 * real logo is picked: pass `src` (an imported image) and it replaces the "HF" mark.
 */
export function Logo({ src, size = 28 }: { src?: string; size?: number }) {
  if (src) {
    return <Box component="img" src={src} alt="Handicap Follower" sx={{ width: size, height: size, borderRadius: `${size * 0.28}px`, display: 'block', flexShrink: 0 }} />;
  }
  return (
    <Box
      role="img"
      aria-label="Handicap Follower"
      sx={{
        width: size,
        height: size,
        borderRadius: `${size * 0.28}px`,
        flexShrink: 0,
        bgcolor: 'primary.main',
        color: '#fff',
        display: 'grid',
        placeItems: 'center',
        fontSize: size * 0.42,
        fontWeight: 800,
        letterSpacing: '-0.04em',
        lineHeight: 1,
      }}
    >
      HF
    </Box>
  );
}
