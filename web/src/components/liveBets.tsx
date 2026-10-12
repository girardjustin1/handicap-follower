import { useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import type { TrackStatus } from '../domain/game';
import type { BetOutcome, LiveBet, LiveGameInfo, LiveLeg } from '../domain/liveBets';
import { raceSide, type Race } from '../domain/race';
import { ideaTitle } from '../domain/derive';
import { fmtPrice } from '../domain/format';
import { PersonAvatar } from './social';
import { BottomSheet, SheetBody } from './settings';
import { BetTracker } from './betTracker';
import { srOnly } from './a11y';

/**
 * The Feed's Live tab (design A): every bet whose game is being played right now, one row each,
 * all the same height — who, the bet, the game, and a mini bet tracker. A parlay row shows its leg
 * in play and "3-leg parlay" on the name line. Tapping a row slides up a preview: the full tracker
 * for a bet, every leg for a parlay — then "Open the bet". Rows come from domain/liveBets.ts.
 */

const statusOf = (l: LiveLeg): TrackStatus => l.race?.track.status ?? l.status ?? 'pending';
const settled = (s: TrackStatus) => s === 'won' || s === 'lost' || s === 'push';
const isTd = (l: LiveLeg) => !!l.race && /TD/.test(l.race.lineLabel);

/** Short, for a row: "28 to go", "Up 7 · covering", "Down 14", "Hit". */
function labelOf(l: LiveLeg) {
  const r = l.race;
  // "New York Yankees lead by 2" → "Yankees lead by 2": the row has room for one line.
  if (!r) return (l.label ?? (statusOf(l) === 'pending' ? 'Not started' : '')).replace(/^(.+?)\s(lead|trail|won|lost|tied)\b/, (_, team: string, v: string) => `${team.split(' ').at(-1)} ${v}`);
  if (r.track.status === 'won' && r.cleared) return 'Hit';
  if (r.signed) {
    const m = r.value === 0 ? 'Tied' : `${r.value > 0 ? 'Up' : 'Down'} ${Math.abs(r.value)}`;
    return r.line === 0 ? m : `${m} · ${r.track.status === 'ahead' || r.track.status === 'won' ? 'covering' : 'not covering'}`;
  }
  return r.track.label;
}

type Side = { who: 'tail' | 'fade' | null; text: string };
function legSide(l: LiveLeg): Side {
  if (l.race) return raceSide(l.race);
  const s = statusOf(l);
  return s === 'won' ? { who: 'tail', text: 'Tail wins' } : s === 'lost' ? { who: 'fade', text: 'Fade wins' } : s === 'ahead' ? { who: 'tail', text: 'Tail ahead' } : s === 'behind' ? { who: 'fade', text: 'Fade ahead' } : { who: null, text: '' };
}

/** A parlay is won only if every leg is: any lost leg loses it, any leg behind has the fade ahead. */
function betSide(b: LiveBet): Side {
  if (b.legs.length === 1) return legSide(b.legs[0]);
  const ss = b.legs.map(statusOf);
  if (ss.includes('lost')) return { who: 'fade', text: 'Fade wins' };
  if (ss.every((s) => s === 'won' || s === 'push')) return { who: 'tail', text: 'Tail wins' };
  if (ss.includes('behind')) return { who: 'fade', text: 'Fade ahead' };
  return { who: 'tail', text: 'Tail ahead' };
}

/**
 * The parlay leg to show on its row: the one in play that's closest to deciding it — a
 * leg behind before one ahead, the smallest gap first — else the next to start, else the last.
 */
function featured(b: LiveBet): number {
  const live = b.legs.map((l, k) => ({ l, k })).filter(({ l }) => !settled(statusOf(l)) && statusOf(l) !== 'pending');
  const gap = (l: LiveLeg) => (l.race && !isTd(l) ? Math.abs(l.race.value - l.race.line) : 1e4);
  const pick = live.sort((a, b2) => Number(statusOf(b2.l) === 'behind') - Number(statusOf(a.l) === 'behind') || gap(a.l) - gap(b2.l))[0];
  if (pick) return pick.k;
  const next = b.legs.findIndex((l) => statusOf(l) === 'pending');
  return next >= 0 ? next : b.legs.length - 1;
}

function legTally(b: LiveBet) {
  const ss = b.legs.map(statusOf);
  const n = (f: (s: TrackStatus) => boolean) => ss.filter(f).length;
  const won = n((s) => s === 'won');
  if (ss.includes('lost')) return `A leg lost · ${won} of ${ss.length} hit`;
  return [`${won} of ${ss.length} hit`, n((s) => s === 'ahead' || s === 'behind') && `${n((s) => s === 'ahead' || s === 'behind')} live`, n((s) => s === 'pending') && `${n((s) => s === 'pending')} to play`].filter(Boolean).join(' · ');
}

function useColors() {
  const t = useTheme();
  return { tail: t.palette.tail.main, fade: t.palette.fade.main, blue: t.palette.primary.main, ink: t.palette.text.primary, line: t.palette.divider, paper: t.palette.background.default, muted: t.palette.text.secondary };
}
const toneOf = (s: TrackStatus, c: ReturnType<typeof useColors>) => (s === 'won' || s === 'ahead' ? c.tail : s === 'lost' ? c.fade : s === 'behind' ? c.ink : c.muted);

/** The bet tracker, small: the tail's side tinted, the line, and where it is now. */
export function MiniRace({ race: r, height = 40 }: { race: Race; height?: number }) {
  const c = useColors();
  const W = 120, H = height, pad = 3;
  const vs = r.points.map((p) => p.v);
  const hi = Math.max(r.line, ...vs, r.signed ? 7 : r.line * 1.2);
  const lo = Math.min(0, r.line, ...vs, r.signed ? -7 : 0);
  const top = hi + (hi - lo) * 0.1, bottom = lo - (r.signed ? (hi - lo) * 0.1 : 0);
  const x = (m: number) => pad + (m / r.length) * (W - 2 * pad);
  const y = (n: number) => pad + ((top - n) / (top - bottom || 1)) * (H - 2 * pad);
  let d = `M${x(0)},${y(r.points[0].v)}`;
  let prev = r.points[0].v;
  for (const p of r.points.slice(1)) { d += ` L${x(p.t)},${y(prev)} L${x(p.t)},${y(p.v)}`; prev = p.v; }
  d += ` L${x(r.elapsed)},${y(prev)}`;
  const ly = y(r.line);
  const s = r.track.status;
  const stroke = s === 'won' || s === 'ahead' ? c.tail : s === 'lost' ? c.fade : c.blue;
  const above = r.tailWins === 'above';
  return (
    <Box component="svg" viewBox={`0 0 ${W} ${H}`} sx={{ width: '100%', height, display: 'block' }} aria-hidden>
      <rect x={pad} y={above ? pad : ly} width={W - 2 * pad} height={above ? ly - pad : H - pad - ly} fill={alpha(c.tail, 0.1)} rx="2" />
      <rect x={pad} y={above ? ly : pad} width={W - 2 * pad} height={above ? H - pad - ly : ly - pad} fill={alpha(c.fade, 0.07)} rx="2" />
      <line x1={pad} x2={W - pad} y1={ly} y2={ly} stroke={c.ink} strokeWidth="1" strokeDasharray="3 2" opacity="0.7" />
      {r.phase !== 'pre' && <path d={d} fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />}
      {r.phase === 'live' && <circle cx={x(r.elapsed)} cy={y(prev)} r="3" fill={stroke} stroke={c.paper} strokeWidth="1.5" />}
    </Box>
  );
}

function Chip({ side }: { side: Side }) {
  if (!side.text) return null;
  return (
    <Box component="span" sx={(t) => ({ px: 0.9, py: 0.15, borderRadius: 99, fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap', color: side.who === 'tail' ? 'tail.main' : side.who === 'fade' ? 'fade.main' : 'text.secondary', bgcolor: side.who === 'tail' ? alpha(t.palette.tail.main, 0.12) : side.who === 'fade' ? alpha(t.palette.fade.main, 0.1) : 'background.subtle' })}>
      {side.text}
    </Box>
  );
}

/** "PARLAY · LEG 2 OF 3" — so a parlay row never reads like a single bet. */
function ParlayTag({ text }: { text: string }) {
  return (
    <Box component="span" sx={(t) => ({ display: 'inline-block', px: 0.75, borderRadius: 1, fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6, lineHeight: '18px', whiteSpace: 'nowrap', flexShrink: 0, color: 'primary.main', bgcolor: alpha(t.palette.primary.main, 0.1), textTransform: 'uppercase' })}>{text}</Box>
  );
}

/** Every row the same height: three lines of text beside the mini tracker. */
const ROW_HEIGHT = 92;

/** WON / LOST / PUSH, once every game in the bet is over. */
function OutcomeBadge({ outcome }: { outcome: BetOutcome }) {
  const tone = outcome === 'won' ? 'tail.main' : outcome === 'lost' ? 'fade.main' : 'text.secondary';
  return (
    <Box component="span" sx={(t) => ({ display: 'inline-block', px: 0.75, mr: 0.75, borderRadius: 1, fontSize: 11, fontWeight: 800, letterSpacing: 0.6, lineHeight: '18px', verticalAlign: 1, color: outcome === 'push' ? 'text.secondary' : '#fff', bgcolor: outcome === 'push' ? t.palette.background.subtle : tone })}>
      {outcome.toUpperCase()}
    </Box>
  );
}

/** A capper's avatar or name that opens their profile — inside a row that opens something else. */
function CapperLink({ id, name, onOpenCapper, children, inline = false }: { id: string; name: string; onOpenCapper?: (id: string) => void; children: ReactNode; inline?: boolean }) {
  if (!onOpenCapper) return <>{children}</>;
  return (
    <ButtonBase
      component="span"
      aria-label={`${name}'s profile`}
      onClick={(e) => { e.stopPropagation(); onOpenCapper(id); }}
      onKeyDown={(e) => e.stopPropagation()}
      sx={{ display: inline ? 'inline' : 'inline-flex', borderRadius: inline ? 1 : 99, font: 'inherit', color: 'inherit', verticalAlign: 'baseline', textAlign: 'left' }}
    >
      {children}
    </ButtonBase>
  );
}

const LiveDot = () => <Box component="span" sx={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, bgcolor: 'fade.main', mr: 0.6, verticalAlign: 1 }} />;
const gameLine = (g: LiveGameInfo) => `${g.clock} · ${g.away} ${g.score[0]}–${g.score[1]} ${g.home}`;

/** The right-hand column: the mini tracker and its number, when there is one. */
function Tracker({ l }: { l: LiveLeg }) {
  const c = useColors();
  // No chart to draw (an anytime TD, a sport without play-by-play): its short state instead.
  if (!l.race || isTd(l)) return <Typography sx={{ fontWeight: 700, fontSize: 13.5, textAlign: 'right', color: toneOf(statusOf(l), c) }}>{labelOf(l)}</Typography>;
  const r = l.race;
  return (
    <>
      <MiniRace race={r} />
      <Typography variant="mono" component="div" sx={{ fontSize: 12, textAlign: 'right', color: 'text.secondary', mt: 0.25 }}>
        {r.signed ? (r.value > 0 ? `+${r.value}` : r.value) : r.value} · {r.signed ? r.lineLabel.split(' ').at(-1) : r.lineLabel}
      </Typography>
    </>
  );
}

/** One row of the Live tab (design A): who, the bet, the game, and the mini tracker. A parlay shows its leg in play and how many legs it has; tap → the sheet. */
function Row({ b, onOpen, onOpenCapper }: { b: LiveBet; onOpen: () => void; onOpenCapper?: (id: string) => void }) {
  const parlay = b.legs.length > 1;
  const k = parlay ? featured(b) : 0;
  const l = b.legs[k];
  // The row reads like a single bet — the leg in play and its own side. The sheet has the rest.
  const side = legSide(l);
  const title = parlay ? l.selection : ideaTitle(b.idea);
  return (
    // The row opens the preview; its avatar and name open the capper (a button can't hold buttons, so the row is a div).
    <ButtonBase component="div" onClick={onOpen} aria-haspopup="dialog" sx={{ display: 'flex', alignItems: 'center', width: '100%', minHeight: ROW_HEIGHT, textAlign: 'left', px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={srOnly}>{`${b.author.name}: ${parlay ? `${b.legs.length}-leg parlay, leg ${k + 1}: ` : ''}${title}. ${gameLine(l.game)}. ${labelOf(l)}. ${parlay ? `${legTally(b)}. ` : ''}${b.outcome ? `Final: ${b.outcome}` : side.text}.${parlay ? ' Opens every leg.' : ' Opens the tracker.'}`}</Box>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', width: '100%' }}>
        <CapperLink id={b.author.id} name={b.author.name} onOpenCapper={onOpenCapper}><PersonAvatar person={b.author} size={36} /></CapperLink>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {/* A parlay says how many bets are in it on the name line, so every row is the same three lines. */}
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 600 }} noWrap>
            <CapperLink inline id={b.author.id} name={b.author.name} onOpenCapper={onOpenCapper}>{b.author.name}</CapperLink>
            {parlay && <Box component="span" aria-hidden sx={{ color: 'primary.main', fontWeight: 700 }}> · {b.legs.length}-leg parlay</Box>}
          </Typography>
          <Typography noWrap aria-hidden sx={{ fontWeight: 800, fontSize: 16, lineHeight: 1.25 }}>{title}</Typography>
          <Typography variant="caption" aria-hidden sx={{ color: 'text.secondary', display: 'block' }}>{b.outcome ? <OutcomeBadge outcome={b.outcome} /> : <LiveDot />}{gameLine(l.game)}</Typography>
        </Box>
        <Box aria-hidden sx={{ width: 108, flexShrink: 0 }}><Tracker l={l} /></Box>
      </Stack>
    </ButtonBase>
  );
}

/** The slide-up for a parlay: every leg in the same row layout, then the way to the full bet. */
export function ParlaySheet({ b, open, onClose, onOpenBet, onOpenCapper }: { b: LiveBet; open: boolean; onClose: () => void; onOpenBet?: () => void; onOpenCapper?: (id: string) => void }) {
  const c = useColors();
  const side = betSide(b);
  return (
    <BottomSheet open={open} onClose={onClose} label={`${b.legs.length}-leg parlay`}>
      <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <Box>
          <CapperLink id={b.author.id} name={b.author.name} onOpenCapper={onOpenCapper}><ParlayTag text={`${b.author.name} · ${b.legs.length}-leg parlay`} /></CapperLink>
          <Typography variant="h6" component="h2" sx={{ mt: 0.5, lineHeight: 1.2 }}>
            {legTally(b)}{b.idea.statedPrice !== null ? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 600 }}> · {fmtPrice(b.idea.statedPrice)}</Box> : null}
          </Typography>
          <Box sx={{ mt: 0.5 }}>{b.outcome ? <OutcomeBadge outcome={b.outcome} /> : <Chip side={side} />}</Box>
        </Box>
        <Button onClick={onClose} sx={{ fontWeight: 700 }}>Done</Button>
      </Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1 }}>Every leg has to hit. One miss and the parlay loses.</Typography>
      <SheetBody>
        <Box sx={{ mx: -2.5, mt: 1 }}>
        {b.legs.map((l, k) => (
          <Stack key={k} direction="row" spacing={1.25} sx={{ px: 2.5, py: 1.25, borderTop: 1, borderColor: 'divider', alignItems: 'flex-start' }}>
            <Box sx={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800, mt: 0.25, color: statusOf(l) === 'won' ? '#fff' : 'text.secondary', bgcolor: statusOf(l) === 'won' ? 'tail.main' : statusOf(l) === 'lost' ? 'fade.main' : 'background.subtle' }} aria-hidden>
              {statusOf(l) === 'won' ? '✓' : statusOf(l) === 'lost' ? '✕' : k + 1}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.3 }}>{l.selection}</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>{statusOf(l) !== 'pending' && <LiveDot />}{gameLine(l.game)}</Typography>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 13, color: toneOf(statusOf(l), c) }}>{labelOf(l)}</Typography>
                <Chip side={legSide(l)} />
              </Stack>
            </Box>
            <Box sx={{ width: 96, flexShrink: 0 }}><Tracker l={l} /></Box>
          </Stack>
        ))}
        </Box>
      </SheetBody>
      {onOpenBet && <Button fullWidth variant="contained" onClick={onOpenBet} sx={{ mt: 1.5 }}>Open the parlay</Button>}
    </BottomSheet>
  );
}

/** The slide-up for a single bet: who called it, the bet, and the full bet tracker. */
export function BetSheet({ b, open, onClose, onOpenBet, onOpenCapper }: { b: LiveBet; open: boolean; onClose: () => void; onOpenBet?: () => void; onOpenCapper?: (id: string) => void }) {
  const c = useColors();
  const l = b.legs[0];
  return (
    <BottomSheet open={open} onClose={onClose} label={ideaTitle(b.idea)}>
      <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
          <CapperLink id={b.author.id} name={b.author.name} onOpenCapper={onOpenCapper}><PersonAvatar person={b.author} size={36} /></CapperLink>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}><CapperLink inline id={b.author.id} name={b.author.name} onOpenCapper={onOpenCapper}>{b.author.name}</CapperLink></Typography>
            <Typography variant="h6" component="h2" sx={{ lineHeight: 1.2 }}>{ideaTitle(b.idea)}</Typography>
          </Box>
        </Stack>
        <Button onClick={onClose} sx={{ fontWeight: 700, flexShrink: 0 }}>Done</Button>
      </Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.75 }}>{b.outcome ? <OutcomeBadge outcome={b.outcome} /> : <LiveDot />}{gameLine(l.game)}</Typography>
      <SheetBody>
      {l.race ? (
        <BetTracker race={l.race} />
      ) : (
        <Box sx={{ mt: 1.5, p: 1.75, borderRadius: 3, border: 1, borderColor: 'divider' }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Typography sx={{ fontWeight: 800, fontSize: 18, color: toneOf(statusOf(l), c) }}>{labelOf(l)}</Typography>
            <Chip side={legSide(l)} />
          </Stack>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>The play-by-play tracker is football only; this one follows the score.</Typography>
        </Box>
      )}
      </SheetBody>
      {onOpenBet && <Button fullWidth variant="contained" onClick={onOpenBet} sx={{ mt: 1.5 }}>Open the bet</Button>}
    </BottomSheet>
  );
}

/** The Live tab's bets. Tapping any row slides up a preview: the tracker for a bet, every leg for a parlay. */
export function LiveBets({ bets, onOpen, onOpenCapper, initialSheet = null }: { bets: LiveBet[]; onOpen?: (b: LiveBet) => void; onOpenCapper?: (id: string) => void; initialSheet?: string | null }) {
  const [sheet, setSheet] = useState<string | null>(initialSheet);
  const open = bets.find((b) => b.idea.id === sheet);
  const close = () => setSheet(null);
  const go = (b: LiveBet) => { setSheet(null); onOpen?.(b); };
  return (
    <>
      {bets.map((b) => <Row key={b.idea.id} b={b} onOpen={() => setSheet(b.idea.id)} onOpenCapper={onOpenCapper} />)}
      {open && (open.legs.length > 1
        ? <ParlaySheet b={open} open onClose={close} onOpenBet={() => go(open)} onOpenCapper={(id) => { setSheet(null); onOpenCapper?.(id); }} />
        : <BetSheet b={open} open onClose={close} onOpenBet={() => go(open)} onOpenCapper={(id) => { setSheet(null); onOpenCapper?.(id); }} />)}
    </>
  );
}
