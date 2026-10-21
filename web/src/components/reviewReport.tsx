/**
 * The weekly review report in the Review queue: a one-line summary that opens the full report.
 * Admin-only, like the queue. Data: domain/reviewReport.ts (computed by the engine).
 */
import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AutoAwesomeRounded from '@mui/icons-material/AutoAwesomeRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import { REJECT_REASONS } from '../domain/rejectReasons';
import { share, type ReviewReport } from '../domain/reviewReport';
import { BottomSheet, SheetBody } from './settings';

const reasonLabel = (k: string) => REJECT_REASONS.find((r) => r.key === k)?.label ?? 'No reason given';

function Bar({ value }: { value: number | null }) {
  return (
    <Box sx={{ flex: 1, height: 6, borderRadius: 99, bgcolor: 'divider', overflow: 'hidden' }}>
      <Box sx={{ width: `${value ?? 0}%`, height: '100%', bgcolor: (value ?? 0) >= 50 ? 'tail.main' : 'fade.main' }} />
    </Box>
  );
}

export function ReviewReportRow({ report, initialOpen = false }: { report: ReviewReport; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const n = report.confirmed + report.rejected;
  return (
    <>
      <ButtonBase onClick={() => setOpen(true)} sx={{ width: '100%', justifyContent: 'flex-start', gap: 1.25, px: 1.75, py: 1.25, mb: 1.5, borderRadius: 3, bgcolor: 'background.subtle', textAlign: 'left' }}>
        <AutoAwesomeRounded sx={{ fontSize: 20, color: 'primary.main' }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" noWrap>Last week · {n} reviewed · {share(report.confirmed, n) ?? 0}% kept</Typography>
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {report.suggestions[0] ?? 'What your reviews are teaching the engine'}
          </Typography>
        </Box>
        <ChevronRightRounded sx={{ color: 'text.secondary' }} />
      </ButtonBase>
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Review report">
        <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Typography variant="h6" component="h2">Your reviews · {report.week}</Typography>
          <Button onClick={() => setOpen(false)} sx={{ fontWeight: 700 }}>Done</Button>
        </Stack>
        <SheetBody>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {report.confirmed} confirmed, {report.rejected} rejected — only the ones you decided one by one.
          </Typography>
          {report.suggestions.length > 0 && (
            <Box sx={{ mb: 2.5, p: 1.5, borderRadius: 3, border: 1, borderColor: 'divider' }}>
              <Typography variant="subtitle2" sx={{ mb: 0.5 }}>What it suggests</Typography>
              {report.suggestions.map((s) => <Typography key={s} variant="body2">• {s}</Typography>)}
            </Box>
          )}
          <Typography variant="subtitle2" sx={{ mb: 1 }}>By the engine’s confidence</Typography>
          {report.bands.map((b) => (
            <Stack key={b.label} direction="row" spacing={1.5} sx={{ alignItems: 'center', py: 0.6 }}>
              <Typography variant="body2" sx={{ width: 84, fontVariantNumeric: 'tabular-nums' }}>{b.label}</Typography>
              <Bar value={share(b.confirmed, b.decisions)} />
              <Typography variant="caption" color="text.secondary" sx={{ width: 96, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                {b.decisions ? `${b.confirmed} of ${b.decisions} kept` : '—'}
              </Typography>
            </Stack>
          ))}
          <Typography variant="subtitle2" sx={{ mt: 2.5, mb: 1 }}>By capper</Typography>
          {report.cappers.map((c) => (
            <Stack key={c.name} direction="row" sx={{ justifyContent: 'space-between', py: 0.6, borderBottom: 1, borderColor: 'divider' }}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{c.name}</Typography>
                {c.rejected > 0 && <Typography variant="caption" color="text.secondary">Mostly: {reasonLabel(c.topReason ?? 'none')}</Typography>}
              </Box>
              <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                <Box component="span" sx={{ color: 'tail.main', fontWeight: 700 }}>{c.confirmed}</Box> kept · <Box component="span" sx={{ color: 'fade.main', fontWeight: 700 }}>{c.rejected}</Box> rejected
              </Typography>
            </Stack>
          ))}
          <Typography variant="subtitle2" sx={{ mt: 2.5, mb: 1 }}>Why you rejected</Typography>
          {Object.entries(report.reasons).filter(([, v]) => v).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).map(([k, v]) => (
            <Stack key={k} direction="row" sx={{ justifyContent: 'space-between', py: 0.4 }}>
              <Typography variant="body2">{reasonLabel(k)}</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{v}</Typography>
            </Stack>
          ))}
        </SheetBody>
      </BottomSheet>
    </>
  );
}
