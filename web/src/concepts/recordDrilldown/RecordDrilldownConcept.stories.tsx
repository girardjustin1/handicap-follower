import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { RecordDrilldownConcept, type Picked, type Version } from './RecordDrilldownConcept';
import { ProfileScreen } from '../../screens/ProfileScreen';
import { NOW, handicappers, moments } from '../../fixtures';
import { sampleRecord } from '../../fixtures/records';
import { screenMeta } from '../../screens/storyData';

// SAMPLE record (invented counts, fixtures/records.ts) on Cody's real Insights tab. Every story is
// interactive: tap any league or bet type row.
export default { title: 'Concepts/Profile · Record drill-down', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const cody = handicappers.find((h) => h.id === 'codybrown')!;
const make = (version: Version, initial: Picked = null): Story => ({
  render: () => (
    <ProfileScreen
      handicapper={cody}
      ideas={sampleRecord(cody.id)}
      moments={moments}
      now={NOW}
      initialTab="insights"
      collapsed
      isFollowing
      onBack={fn()}
      onFollow={fn()}
      onOpenIdea={fn()}
      recordChart={(ideas, id) => <RecordDrilldownConcept version={version} ideas={ideas} handicapperId={id} initial={initial} />}
    />
  ),
});

export const AExpandClosed: Story = { ...make('expand'), name: 'A · Expand · nothing open' };
export const AExpandLeague: Story = { ...make('expand', { dim: 'league', key: 'NFL' }), name: 'A · Expand · NFL → by bet type' };
export const AExpandType: Story = { ...make('expand', { dim: 'type', key: 'player_prop' }), name: 'A · Expand · Player prop → by league' };
export const BFilterClosed: Story = { ...make('filter'), name: 'B · Filter · nothing picked' };
export const BFilterLeague: Story = { ...make('filter', { dim: 'league', key: 'NFL' }), name: 'B · Filter · NFL → bet types in NFL' };
export const BFilterType: Story = { ...make('filter', { dim: 'type', key: 'player_prop' }), name: 'B · Filter · Player prop → leagues' };
