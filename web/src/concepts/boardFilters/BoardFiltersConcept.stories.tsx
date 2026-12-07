import type { Meta, StoryObj } from '@storybook/react-vite';
import { BoardFiltersConcept, type Version } from './BoardFiltersConcept';
import { handicappers, ideas } from '../../fixtures';
import { screenMeta } from '../../screens/storyData';

// SAMPLE data (fixtures), following Nick Kostos and Cody Brown. Every story is interactive:
// tap the chips, open the sheets, + Follow someone in Everyone.
export default {
  title: 'Explorations/Board following, round 2 (Oct 31)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 31 (“replacing the three earlier designs”): the Board filtered the way the Cappers list is, one chip row with sheets in place of the Upcoming / Final and sport pills. ' +
          'Two versions of the row: 1 with a ★ Following chip (off = everyone), 2 with a Cappers ▾ chip (People I follow / Everyone / pick cappers). ' +
          '0.44.0 shipped the row with the ★ Following chip, as in version 1; the Cappers ▾ chip of version 2 is not in it. What shipped is Screens/Board/Board › Filters. ' +
          'SAMPLE data (fixtures), following Nick Kostos and Cody Brown. Every story is interactive: tap the chips, open the sheets, + Follow someone in Everyone.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const SUNDAY = new Date('2026-10-11T12:00:00Z').getTime();
const FOLLOWING = ['kostos', 'codybrown'];
const make = (version: Version, initial: Parameters<typeof BoardFiltersConcept>[0]['initial'] = {}): Story => ({
  render: () => <BoardFiltersConcept version={version} ideas={ideas} handicappers={handicappers} following={FOLLOWING} now={SUNDAY} initial={initial} />,
});

/** Status ▾ · ★ Following (on by default; off = everyone) · Bet type ▾ · sports. This row shipped in 0.44.0. */
export const V1Following: Story = { ...make('following'), name: '1 · ★ Following chip · on (default) (shipped)' };
export const V1Everyone: Story = { ...make('following', { whose: { kind: 'everyone' } }), name: '1 · ★ Following chip · off = everyone' };
export const V1StatusSheet: Story = { ...make('following', { sheet: 'status' }), name: '1 · Status sheet' };
export const V1EveryoneProps: Story = { ...make('following', { whose: { kind: 'everyone' }, types: ['props'] }), name: '1 · Everyone + Props only' };
/** Status ▾ · Cappers ▾ (People I follow / Everyone / pick cappers) · Bet type ▾ · sports. Did not ship. */
export const V2Following: Story = { ...make('cappers'), name: '2 · Cappers ▾ · People I follow (default)' };
export const V2Sheet: Story = { ...make('cappers', { sheet: 'cappers' }), name: '2 · Cappers sheet' };
export const V2Picked: Story = { ...make('cappers', { whose: { kind: 'picked', ids: ['abebefe', 'pizzola'] } }), name: '2 · Picked 2 cappers' };
export const V2Everyone: Story = { ...make('cappers', { whose: { kind: 'everyone' } }), name: '2 · Everyone' };
