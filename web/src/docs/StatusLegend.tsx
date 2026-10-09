import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { STATUSES, type Status } from './status';
import { AppTheme, StatusChip } from './DocsKit';

const MEANING: Record<Status, string> = {
  Concept: 'an exploration under Concepts, not in the app',
  Designed: 'a screen story exists, but the prototype can’t reach it yet',
  'In prototype': 'clickable in the prototype, on sample or fixture data',
  'Live data': 'in the prototype and wired to a real service',
};

export function StatusLegend() {
  return (
    <AppTheme>
      <Stack spacing={0.75} sx={{ my: 2 }}>
        {STATUSES.map((s) => (
          <Stack key={s} direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <StatusChip status={s} />
            <Typography variant="body2">{MEANING[s]}</Typography>
          </Stack>
        ))}
      </Stack>
    </AppTheme>
  );
}
