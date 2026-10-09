/**
 * The flow map: every screen as a box, every navigation App.tsx performs as an
 * arrow. Drawn from ./flowMapData.ts (no diagram library).
 */
import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { lightTheme } from '../theme/theme';
import { EDGES, NODES, TAB_IDS, type FlowNode } from './flowMapData';
import { AppTheme, SbLink, storyHref, storyId } from './DocsKit';

const W = 150;
const H = 44;
const p = lightTheme.palette;
const byId = (id: string) => NODES.find((n) => n.id === id)!;

/** Where an arrow leaves `a` and enters `b`: vertical between rows, sideways within one. */
function path(a: FlowNode, b: FlowNode) {
  const dy = b.y - a.y;
  if (Math.abs(dy) > 50) {
    const down = dy > 0;
    const sx = a.x + Math.max(-W / 3, Math.min(W / 3, (b.x - a.x) / 6));
    const tx = b.x + Math.max(-W / 3, Math.min(W / 3, (a.x - b.x) / 6));
    const sy = a.y + (down ? H / 2 : -H / 2);
    const ty = b.y + (down ? -H / 2 - 4 : H / 2 + 4);
    const m = (ty - sy) / 2;
    return `M${sx},${sy} C${sx},${sy + m} ${tx},${ty - m} ${tx},${ty}`;
  }
  // Same row with a box in between: arc underneath instead of cutting through it.
  if (NODES.some((n) => n.y === a.y && n !== a && n !== b && (n.x - a.x) * (n.x - b.x) < 0)) {
    const y = a.y + H / 2;
    return `M${a.x},${y} C${a.x},${y + 70} ${b.x},${y + 70} ${b.x},${y + 4}`;
  }
  const right = b.x > a.x;
  const sx = a.x + (right ? W / 2 : -W / 2);
  const tx = b.x + (right ? -W / 2 - 4 : W / 2 + 4);
  const sy = a.y + (dy === 0 ? 0 : Math.sign(dy) * 8);
  const ty = b.y - (dy === 0 ? 0 : Math.sign(dy) * 8);
  const m = (tx - sx) / 2;
  return `M${sx},${sy} C${sx + m},${sy} ${tx - m},${ty} ${tx},${ty}`;
}

/** Right-hand gutter the Account tab's links run down, then along a bus line above their row. */
const GUTTER = 982;
function busPath(a: FlowNode, b: FlowNode) {
  const busY = b.y - H / 2 - 18;
  return `M${a.x + W / 2},${a.y} H${GUTTER} V${busY} H${b.x} V${b.y - H / 2 - 4}`;
}

function Diagram() {
  const tabs = TAB_IDS.map(byId);
  const auth = NODES.filter((n) => n.file === 'AuthScreens');
  const drawn = EDGES.filter((e) => e.from !== e.to && !e.tableOnly);
  // Two-way pairs (Bet idea ⇄ Comments) are offset so both arrows show.
  const key = (a: string, b: string) => `${a}>${b}`;
  const set = new Set(drawn.map((e) => key(e.from, e.to)));
  return (
    <Box component="svg" viewBox="0 0 1000 900" role="img" aria-label="Flow map of the app's screens" sx={{ width: '100%', height: 'auto', display: 'block', fontFamily: lightTheme.typography.fontFamily }}>
      <defs>
        <marker id="fm-main" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={p.primary.main} />
        </marker>
        <marker id="fm-other" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={p.text.secondary} />
        </marker>
      </defs>

      {/* Lanes */}
      <rect x={10} y={4} width={980} height={200} rx={16} fill={p.background.subtle} />
      <text x={22} y={198} fontSize={12} fontWeight={700} fill={p.text.secondary}>SIGNED OUT · log in & sign up</text>
      <rect x={20} y={230} width={970} height={84} rx={16} fill="none" stroke={p.primary.main} strokeOpacity={0.35} strokeDasharray="6 4" />
      <text x={975} y={226} textAnchor="end" fontSize={12} fontWeight={700} fill={p.primary.main}>BOTTOM NAV · Board · Cappers · Feed · Account</text>
      <text x={30} y={226} fontSize={12} fontWeight={700} fill={p.text.secondary}>TOP BAR on every tab: 🔔 Inbox · 🔍 Search</text>
      <text x={30} y={604} fontSize={12} fontWeight={700} fill={p.text.secondary}>PUSHED SCREENS · opened from a tab, Back returns</text>
      <rect x={10} y={660} width={980} height={226} rx={16} fill={p.background.subtle} />
      <text x={22} y={684} fontSize={12} fontWeight={700} fill={p.text.secondary}>ACCOUNT &amp; SETTINGS · pushed from the Account tab</text>

      {/* Edges: minor first so main ones draw on top */}
      {[...drawn].sort((a, b) => Number(!!a.main) - Number(!!b.main)).map((e) => {
        const a = byId(e.from);
        const b = byId(e.to);
        let d = e.bus ? busPath(a, b) : path(a, b);
        if (!e.bus && set.has(key(e.to, e.from)) && Math.abs(b.y - a.y) <= 50) {
          const off = e.from < e.to ? -10 : 10;
          d = path({ ...a, y: a.y + off }, { ...b, y: b.y + off });
        }
        return (
          <path
            key={key(e.from, e.to)}
            d={d}
            fill="none"
            stroke={e.main ? p.primary.main : p.text.secondary}
            strokeOpacity={e.main ? 0.9 : 0.45}
            strokeWidth={e.main ? 2 : 1.25}
            strokeDasharray={e.main ? undefined : '4 3'}
            strokeLinejoin="round"
            markerEnd={`url(#${e.main ? 'fm-main' : 'fm-other'})`}
          />
        );
      })}

      {/* Nodes */}
      {NODES.map((n) => {
        const tab = tabs.includes(n);
        const signedOut = auth.includes(n);
        return (
          <a key={n.id} href={storyHref(storyId(...n.story))} target="_top" style={{ textDecoration: 'none' }}>
            <title>{`Open ${n.label} in Storybook`}</title>
            <rect
              x={n.x - W / 2}
              y={n.y - H / 2}
              width={W}
              height={H}
              rx={12}
              fill={tab ? p.primary.main : p.background.default}
              stroke={tab ? p.primary.main : n.file ? p.text.primary : p.text.secondary}
              strokeOpacity={tab ? 1 : 0.25}
              strokeDasharray={n.file ? undefined : '4 3'}
            />
            <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill={tab ? p.primary.contrastText : p.text.primary}>
              {n.label}
            </text>
            {n.note && (
              <text x={n.x} y={n.y + H / 2 + 14} textAnchor="middle" fontSize={11} fill={p.text.secondary}>{n.note}</text>
            )}
            {signedOut && n.id === 'onboard' && (
              <text x={n.x} y={n.y + H / 2 + 14} textAnchor="middle" fontSize={11} fill={p.text.secondary}>new accounts only</text>
            )}
          </a>
        );
      })}
    </Box>
  );
}

export function FlowMap() {
  return (
    <AppTheme>
      <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 3, p: 2, bgcolor: 'background.default' }}>
        <Diagram />
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
          Solid blue: the main journeys (each is a story under Flows). Dashed grey: other links between screens. Dashed box: an overlay, not a screen. The Account tab’s links run down the right-hand edge. Click a box to open its story. Sign-out, the game replay, Board’s My bets toggle and a few Saved links are in the table only.
        </Typography>
      </Box>
    </AppTheme>
  );
}

export function FlowEdgeTable() {
  return (
    <AppTheme>
      <Table size="small" sx={{ '& td, & th': { fontSize: 13 } }}>
        <TableHead>
          <TableRow>
            {['From', 'To', 'Triggered by (App.tsx)', 'Note'].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {EDGES.map((e) => {
            const a = byId(e.from);
            const b = byId(e.to);
            return (
              <TableRow key={`${e.from}>${e.to}`}>
                <TableCell><SbLink href={storyHref(storyId(...a.story))}>{a.label}</SbLink></TableCell>
                <TableCell><SbLink href={storyHref(storyId(...b.story))}>{b.label}</SbLink></TableCell>
                <TableCell><Box component="code" sx={{ fontSize: 12 }}>{e.via}</Box></TableCell>
                <TableCell>{e.note ?? ''}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </AppTheme>
  );
}
