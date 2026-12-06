/**
 * Foundations › Sports art: the committed set of team logos and player headshots, the fallback
 * rule, and how the set is kept out of the live app. Every number is counted from the files
 * (through sports/artFiles.ts), nothing is typed in.
 */
import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import { fn } from 'storybook/test';
import { BetRow, LegMark, Matchup } from '../../components/bet';
import { PlayerCircle, TeamCircle } from '../../components/teamCircle';
import { ideaById } from '../../fixtures';
import { SportsArtContext } from '../../sports/art';
import { ART, ART_TOTALS, SPORT_NAME, kb, sportsOf } from './sportsArtModel';
import { LINE, MONO, MUTED, StatRow, TEXT } from './ui';

export function ArtStats() {
  const t = ART_TOTALS;
  return (
    <StatRow
      stats={[
        { value: t.logos, label: 'team logos', note: t.logoSports.map((s) => `${ART.teams.filter((x) => x.sport === s).length} ${SPORT_NAME[s]}`).join(', ') },
        { value: t.headshots, label: 'player headshots', note: 'every rostered player a sample pick names' },
        { value: kb(t.bytes), label: 'for the whole set', note: `the largest file is ${kb(t.biggest)}` },
        { value: `${t.logoPx} / ${t.headshotPx}`, label: 'pixels wide', note: 'logos / headshots, enough for 3x screens' },
      ]}
      caption="Counted from the files in src/assets/sports when this page was built."
    />
  );
}

/* --------------------------------------------------------------- Both states --- */

function Tile({ label, note, children }: { label: string; note: string; children: ReactNode }) {
  return (
    <Box sx={{ bgcolor: '#fff', border: `1px solid ${LINE}`, borderRadius: 3, overflow: 'hidden', minWidth: 0 }}>
      <Box sx={{ px: 2.25, pt: 2, pb: 1.5 }}>
        <Box sx={{ fontSize: 15, fontWeight: 750, color: TEXT }}>{label}</Box>
        <Box sx={{ fontSize: 13.5, color: MUTED }}>{note}</Box>
      </Box>
      <Box sx={{ borderTop: `1px solid ${LINE}` }}>{children}</Box>
    </Box>
  );
}

/** One set of real marks and rows; drawn twice by ArtStates, once with the art and once without. */
function Samples() {
  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, px: 2.25, py: 2 }}>
        <Matchup sport="NFL" away="TB" home="DAL" size={44} />
        <Matchup sport="NCAAF" away="UGA" home="BAMA" />
        <Matchup sport="NHL" away="VAN" home="EDM" />
        <Matchup sport="MLB" away="CLE" home="CWS" />
        <LegMark leg={ideaById('i-ferguson').legs[0]} />
      </Box>
      <Box sx={{ borderTop: `1px solid ${LINE}` }}>
        <BetRow idea={ideaById('i-ferguson')} onOpen={fn()} />
        <BetRow idea={ideaById('i-ravens')} onOpen={fn()} />
        <BetRow idea={ideaById('i-whitesox')} onOpen={fn()} />
      </Box>
    </>
  );
}

export function ArtStates() {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, my: 3 }}>
      <Tile label="With sports art" note="This Storybook and the prototype">
        <SportsArtContext.Provider value={ART}><Samples /></SportsArtContext.Provider>
      </Tile>
      <Tile label="Without" note="The live app, and any team or player not in the set">
        <SportsArtContext.Provider value={null}><Samples /></SportsArtContext.Provider>
      </Tile>
    </Box>
  );
}

/* ------------------------------------------------------------------ The set --- */

function Group({ title, count, min = 150, children }: { title: string; count: number; min?: number; children: ReactNode }) {
  return (
    <Box sx={{ my: 2.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 1.25 }}>
        <Box sx={{ fontSize: 15, fontWeight: 750, color: TEXT }}>{title}</Box>
        <Box sx={{ fontFamily: MONO, fontSize: 13, color: MUTED }}>{count}</Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 1 }}>{children}</Box>
    </Box>
  );
}

const cell = { display: 'flex', alignItems: 'center', gap: 1.25, p: 1.25, bgcolor: '#fff', border: `1px solid ${LINE}`, borderRadius: 2.5, minWidth: 0 } as const;
const cellText = { minWidth: 0, fontSize: 13, lineHeight: 1.3, color: MUTED, '& b': { display: 'block', fontSize: 13.5, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } } as const;

export function ArtLogos() {
  return (
    <SportsArtContext.Provider value={ART}>
      {sportsOf(ART.teams).map((s) => {
        const teams = ART.teams.filter((t) => t.sport === s);
        return (
          <Group key={s} title={SPORT_NAME[s]} count={teams.length}>
            {teams.map((t) => (
              <Box key={t.abbr} sx={cell}>
                <TeamCircle sport={t.sport} abbr={t.abbr} size={40} hue="#0E1220" />
                <Box sx={cellText}><b>{t.abbr}</b>{t.name}</Box>
              </Box>
            ))}
          </Group>
        );
      })}
    </SportsArtContext.Provider>
  );
}

export function ArtHeadshots() {
  return (
    <>
      {sportsOf(ART.players).map((s) => {
        const players = ART.players.filter((p) => p.sport === s);
        return (
          <Group key={s} title={SPORT_NAME[s]} count={players.length} min={210}>
            {players.map((p) => (
              <Box key={p.id} sx={cell}>
                <PlayerCircle player={p} size={44} />
                <Box sx={cellText}><b>{p.name}</b>{[p.team, p.position].filter(Boolean).join(' · ')}</Box>
              </Box>
            ))}
          </Group>
        );
      })}
    </>
  );
}
