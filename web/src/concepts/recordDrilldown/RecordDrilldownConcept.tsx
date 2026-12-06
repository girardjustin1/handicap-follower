import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRounded from '@mui/icons-material/CloseRounded';
import KeyboardArrowDownRounded from '@mui/icons-material/KeyboardArrowDownRounded';
import { Legend, RecordRow } from './recordParts';
import { ownPicks, recordBy, type RecordSlice } from '../../domain/derive';
import { BET_TYPE_LABEL } from '../../domain/format';
import type { BetType, PickLike } from '../../domain/types';

/**
 * CONCEPT (Storybook only): tap a row of the Insights record to cut it by the other dimension.
 *
 *   'expand': the row opens in place, its record split by the other dimension underneath
 *             (a league by bet type, a bet type by league), on the section's scale.
 *   'filter': the row is picked and the other section recounts for it alone
 *             ("By bet type · NFL"); tap it again or ✕ to clear.
 *
 * Same rows, bars and legend as the app had then (kept in ./recordParts); only taps are new.
 * B ('filter') shipped in 0.45.0, built into components/record.tsx.
 */
export type Version = 'expand' | 'filter';
type Dim = 'league' | 'type';
export type Picked = { dim: Dim; key: string } | null;

const sportOf = (i: PickLike) => i.legs[0].game.sport as string;
const typeOf = (i: PickLike) => i.betType as string;
const typeLabel = (k: string) => BET_TYPE_LABEL[k as BetType] ?? k;

const DIMS = {
  league: { title: 'By league', of: sportOf, label: (k: string) => k, other: 'type' as Dim },
  type: { title: 'By bet type', of: typeOf, label: typeLabel, other: 'league' as Dim },
};

const maxOf = (rows: RecordSlice[]) => Math.max(1, ...rows.map((r) => Math.max(r.won, r.lost)));

function Chevron({ open }: { open: boolean }) {
  return (
    <KeyboardArrowDownRounded
      sx={{ fontSize: 18, verticalAlign: '-4px', ml: 0.5, color: 'text.secondary', transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'none' }}
    />
  );
}

const rowButton = { display: 'block', width: '100%', textAlign: 'left', borderRadius: 2, mx: -1, px: 1, pt: 0.75, boxSizing: 'content-box' } as const;

export function RecordDrilldownConcept({ version, ideas, handicapperId, initial = null }: { version: Version; ideas: PickLike[]; handicapperId: string; initial?: Picked }) {
  const [picked, setPicked] = useState<Picked>(initial);
  const own = ownPicks(ideas, handicapperId);
  const toggle = (dim: Dim, key: string) => setPicked((p) => (p?.dim === dim && p.key === key ? null : { dim, key }));
  const isPicked = (dim: Dim, key: string) => picked?.dim === dim && picked.key === key;

  return (
    <Box>
      <Legend />
      {(['league', 'type'] as Dim[]).map((dim) => {
        const d = DIMS[dim];
        const all = recordBy(own, d.of);
        const max = maxOf(all);

        if (version === 'expand') {
          const o = DIMS[d.other];
          return (
            <Box key={dim} component="section" aria-label={d.title} sx={{ mt: 2.5 }}>
              <Typography variant="subtitle2" component="h3" sx={{ mb: 0.25 }}>{d.title}</Typography>
              {all.map((r) => {
                const open = isPicked(dim, r.key);
                const inner = open ? recordBy(own.filter((i) => d.of(i) === r.key), o.of) : [];
                return (
                  <Box key={r.key}>
                    <ButtonBase aria-expanded={open} onClick={() => toggle(dim, r.key)} sx={{ ...rowButton, bgcolor: open ? 'background.subtle' : undefined }}>
                      <RecordRow label={d.label(r.key)} slice={r} max={max} adornment={<Chevron open={open} />} />
                    </ButtonBase>
                    {open && (
                      <Box sx={{ ml: 1, pl: 1.5, borderLeft: 2, borderColor: 'divider', mb: 1.5 }}>
                        <Typography variant="caption" component="div" sx={{ color: 'text.secondary', fontWeight: 600, mb: 0.75 }}>
                          {d.label(r.key)} {d.other === 'type' ? 'by bet type' : 'by league'}
                        </Typography>
                        {inner.map((c) => <RecordRow key={c.key} label={o.label(c.key)} slice={c} max={max} />)}
                      </Box>
                    )}
                  </Box>
                );
              })}
            </Box>
          );
        }

        // 'filter': the other dimension's pick narrows this section; this section's own pick is highlighted.
        const by = picked && picked.dim !== dim ? picked : null;
        const rows = by ? recordBy(own.filter((i) => DIMS[by.dim].of(i) === by.key), d.of) : all;
        return (
          <Box key={dim} component="section" aria-label={d.title} sx={{ mt: 2.5 }}>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.25, minHeight: 28 }}>
              <Typography variant="subtitle2" component="h3">
                {d.title}
                {by && <Box component="span" sx={{ color: 'text.secondary' }}> · {DIMS[by.dim].label(by.key)}</Box>}
              </Typography>
              {by && (
                <ButtonBase onClick={() => setPicked(null)} aria-label={`Show all, not just ${DIMS[by.dim].label(by.key)}`} sx={{ px: 1.25, py: 0.4, borderRadius: 99, bgcolor: 'background.subtle', fontSize: 13, fontWeight: 600, gap: 0.5 }}>
                  {DIMS[by.dim].label(by.key)} <CloseRounded sx={{ fontSize: 15 }} />
                </ButtonBase>
              )}
            </Stack>
            {rows.map((r) => {
              const on = isPicked(dim, r.key);
              return (
                <ButtonBase key={r.key} aria-pressed={on} onClick={() => toggle(dim, r.key)} sx={{ ...rowButton, bgcolor: on ? 'background.subtle' : undefined, opacity: picked?.dim === dim && !on ? 0.5 : 1 }}>
                  <RecordRow label={d.label(r.key)} slice={r} max={max} />
                </ButtonBase>
              );
            })}
            {by && !rows.length && (
              <Typography variant="body2" color="text.secondary">No graded {DIMS[by.dim].label(by.key)} bets yet.</Typography>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
