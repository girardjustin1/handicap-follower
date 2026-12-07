import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { RecordDrilldownConcept, type Picked, type Version } from './RecordDrilldownConcept';
import { ProfileTopBar, Screen } from '../../components/chrome';
import { handicappers } from '../../fixtures';
import { sampleRecord } from '../../fixtures/records';
import { screenMeta } from '../../screens/storyData';

// SAMPLE record (invented counts, fixtures/records.ts) for Cody. Every story is interactive: tap
// any league or bet type row.
export default {
  title: 'Explorations/Record breakdown (Oct 31)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 31: tap a row of a capper’s record to cut it by the other dimension. A expands the row in place; B picks the row and recounts the other section for it alone. ' +
          'B shipped in 0.45.0 (“Tapping a row on Insights highlights it, fades the rest of its section, and recounts the other section for that pick alone”). ' +
          'What shipped is Screens/Cappers/Profile › Insights. ' +
          'The originals drew the concept inside the Profile screen’s Insights tab through a `recordChart` prop, removed when B shipped; here the charts stand alone under the profile’s top bar. ' +
          'SAMPLE record (invented counts, fixtures/records.ts). Every story is interactive: tap any league or bet type row.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const cody = handicappers.find((h) => h.id === 'codybrown')!;
const record = sampleRecord(cody.id);
const make = (version: Version, initial: Picked = null): Story => ({
  render: () => (
    <Screen top={<ProfileTopBar person={cody} />}>
      <Box sx={{ px: 2.5, pb: 3 }}>
        <Typography variant="subtitle1" component="h2">The record</Typography>
        <Typography variant="body2" color="text.secondary">Every pick. On record. Won-lost-push.</Typography>
        <RecordDrilldownConcept version={version} ideas={record} handicapperId={cody.id} initial={initial} />
      </Box>
    </Screen>
  ),
});

/** The tapped row opens in place, split by the other dimension underneath. Did not ship. */
export const AExpandClosed: Story = { ...make('expand'), name: 'A · Expand · nothing open' };
export const AExpandLeague: Story = { ...make('expand', { dim: 'league', key: 'NFL' }), name: 'A · Expand · NFL → by bet type' };
export const AExpandType: Story = { ...make('expand', { dim: 'type', key: 'player_prop' }), name: 'A · Expand · Player prop → by league' };
/** The tapped row is picked and the other section recounts for it alone. Shipped in 0.45.0. */
export const BFilterClosed: Story = { ...make('filter'), name: 'B · Filter · nothing picked (shipped)' };
export const BFilterLeague: Story = { ...make('filter', { dim: 'league', key: 'NFL' }), name: 'B · Filter · NFL → bet types in NFL' };
export const BFilterType: Story = { ...make('filter', { dim: 'type', key: 'player_prop' }), name: 'B · Filter · Player prop → leagues' };
