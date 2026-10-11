import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { raceSide, type Race } from '../domain/race';
import { srOnly } from './a11y';

/**
 * The bet tracker under a bet: its number over game time against the line, with the
 * tail's side of the line tinted green and the fade's red. Live, it ends at "now"; final,
 * it shows the whole game. See domain/race.ts.
 */

const at = (q: number, clock: string) => (q > 4 ? `OT ${clock}` : clock === '0:00' ? (q === 2 ? 'Halftime' : `End of Q${q}`) : `Q${q} ${clock}`);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function BetTracker({ race: r }: { race: Race }) {
  const t = useTheme();
  const c = { tail: t.palette.tail.main, fade: t.palette.fade.main, blue: t.palette.primary.main, ink: t.palette.text.primary, muted: t.palette.text.secondary, line: t.palette.divider, paper: t.palette.background.default };
  const side = raceSide(r);
  const phase = r.phase;
  const tone = r.track.status === 'won' ? c.tail : r.track.status === 'lost' ? c.fade : c.ink;
  const stroke = r.track.status === 'won' || r.track.status === 'ahead' ? c.tail : r.track.status === 'lost' || (r.track.status === 'behind' && phase === 'final') ? c.fade : c.blue;

  // Chart geometry: a 320×132 box that scales to the card's width.
  const W = 320, H = 132, padL = 8, padR = 8, padT = 10, padB = 18;
  const vs = r.points.map((p) => p.v);
  const hi = Math.max(r.line, ...vs, r.signed ? 7 : r.line * 1.25);
  const lo = Math.min(0, r.line, ...vs, r.signed ? -7 : 0);
  const span = hi - lo || 1;
  const top = hi + span * 0.15, bottom = lo - (r.signed ? span * 0.15 : 0);
  const x = (m: number) => padL + (m / r.length) * (W - padL - padR);
  const y = (n: number) => padT + ((top - n) / (top - bottom)) * (H - padT - padB);
  let d = `M${x(0)},${y(r.points[0].v)}`;
  let prev = r.points[0].v;
  for (const p of r.points.slice(1)) { d += ` L${x(p.t)},${y(prev)} L${x(p.t)},${y(p.v)}`; prev = p.v; }
  d += ` L${x(r.elapsed)},${y(prev)}`;
  const ly = y(r.line);
  const tailTop = r.tailWins === 'above';
  const ot = r.length > 60;
  const firstOver = r.cleared ? r.points.find((p) => p.v > r.line) : undefined;

  const valueText = r.signed ? signed(r.value) : String(r.value);
  const subParts = [
    phase === 'live' && r.now ? at(r.now.q, r.now.clock) : phase === 'final' ? 'Final' : null,
    r.pace !== null ? `on pace for ${r.pace}` : null,
    phase === 'pre' ? `Needs ${r.lineLabel.toLowerCase()}. Tracks live from kickoff` : side.text,
  ].filter(Boolean);
  const headline = r.cleared && r.track.status === 'won' && phase !== 'final' ? `Hit · cleared ${at(r.cleared.q, r.cleared.clock)}` : phase === 'pre' ? 'Not started' : r.track.label;

  return (
    <Box component="section" aria-label="Bet tracker" sx={{ mt: 1.5, p: 1.75, borderRadius: 3, border: 1, borderColor: 'divider' }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            {phase === 'live' && <Box sx={{ width: 8, height: 8, borderRadius: 4, bgcolor: 'fade.main', animation: 'roarPulse 1.6s ease-in-out infinite', '@keyframes roarPulse': { '50%': { opacity: 0.3 } } }} />}
            <Typography variant="overline" sx={{ color: 'text.secondary', lineHeight: 1.4 }}>{phase === 'live' ? 'Live' : phase === 'final' ? 'Final' : 'Tracker'} · {r.title}</Typography>
          </Stack>
          <Typography sx={{ fontWeight: 800, fontSize: 18, color: tone, lineHeight: 1.3 }}>{headline}</Typography>
        </Box>
        <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
          <Typography variant="mono" component="div" sx={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>{valueText}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{r.lineLabel}</Typography>
        </Box>
      </Stack>
      <Box component="svg" viewBox={`0 0 ${W} ${H}`} sx={{ width: '100%', height: 'auto', display: 'block', mt: 1 }} aria-hidden>
        {/* The tail's side of the line green, the fade's red. */}
        <rect x={padL} y={tailTop ? padT : ly} width={W - padL - padR} height={tailTop ? ly - padT : H - padB - ly} fill={alpha(c.tail, 0.08)} />
        <rect x={padL} y={tailTop ? ly : padT} width={W - padL - padR} height={tailTop ? H - padB - ly : ly - padT} fill={alpha(c.fade, 0.06)} />
        <text x={W - padR - 4} y={tailTop ? padT + 12 : H - padB - 5} textAnchor="end" fontSize="10" fontWeight="700" fill={c.tail} stroke={c.paper} strokeWidth="3" paintOrder="stroke">TAIL WINS</text>
        <text x={W - padR - 4} y={tailTop ? H - padB - 5 : padT + 12} textAnchor="end" fontSize="10" fontWeight="700" fill={c.fade} stroke={c.paper} strokeWidth="3" paintOrder="stroke">FADE WINS</text>
        {[1, 2, 3, ...(ot ? [4] : [])].map((q) => <line key={q} x1={x(q * 15)} x2={x(q * 15)} y1={padT} y2={H - padB} stroke={c.line} strokeWidth="1" />)}
        {[1, 2, 3, 4].map((q) => <text key={q} x={x((q - 0.5) * 15)} y={H - 4} textAnchor="middle" fontSize="10" fill={c.muted}>Q{q}</text>)}
        {ot && <text x={x((60 + r.length) / 2)} y={H - 4} textAnchor="middle" fontSize="10" fill={c.muted}>OT</text>}
        {r.signed && r.line !== 0 && <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} stroke={c.line} strokeWidth="1" />}
        <line x1={padL} x2={W - padR} y1={ly} y2={ly} stroke={c.ink} strokeWidth="1.5" strokeDasharray="4 3" />
        <text x={padL + 4} y={tailTop ? ly - 4 : ly + 12} fontSize="10" fontWeight="700" fill={c.ink} stroke={c.paper} strokeWidth="3" paintOrder="stroke">{r.signed ? (r.line === 0 ? 'tie' : `${signed(r.line)} to cover`) : r.lineLabel.replace(/^(Over|Under) /, '')}</text>
        {phase !== 'pre' && <path d={d} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
        {phase !== 'pre' && r.points.filter((p) => p.td).map((p, k) => <circle key={k} cx={x(p.t)} cy={y(p.v)} r="4" fill={c.paper} stroke={stroke} strokeWidth="2" />)}
        {firstOver && <circle cx={x(firstOver.t)} cy={y(firstOver.v)} r="5" fill={c.tail} stroke={c.paper} strokeWidth="2" />}
        {phase === 'live' && <circle cx={x(r.elapsed)} cy={y(prev)} r="4.5" fill={stroke} stroke={c.paper} strokeWidth="2" />}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {subParts.join(' · ')}{phase !== 'pre' && r.points.some((p) => p.td) ? ' · ○ touchdown' : ''}
      </Typography>
      <Box sx={srOnly}>{`${r.title}: ${valueText}, ${r.lineLabel}. ${headline}. ${subParts.join('. ')}.`}</Box>
    </Box>
  );
}
