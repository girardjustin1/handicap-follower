import type { Meta, StoryObj } from '@storybook/react-vite';
import { BoardFollowingConcept, type Design } from './BoardFollowingConcept';
import { handicappers, ideas } from '../../fixtures';
import { screenMeta } from '../../screens/storyData';

// SAMPLE data (fixtures): following Nick Kostos and Cody Brown; everyone else's picks are the
// ones you'd discover in "Everyone". Each story is interactive: flip the switch, tap + Follow.
export default {
  title: 'Explorations/Board following, round 1 (Oct 31)',
  ...screenMeta,
  // A Docs page per concept: it is where the description below is shown.
  tags: ['autodocs'],
  parameters: {
    ...screenMeta.parameters,
    docs: {
      description: {
        component:
          'Concept from Oct 31: three ways to switch the Board between the games of the cappers you follow and everyone’s: A a toggle row, B a Following chip, C everyone with yours first. ' +
          'None of the three shipped. Fifteen minutes later a second round replaced them with two versions of a chip row (“Owner 2026-10-31: filter the Board like the Cappers list”); those are Explorations/Board following, round 2. ' +
          'The Board under the switch is the Board as it was that morning, with the Upcoming / Final and sport pills it had before 0.44.0. ' +
          'SAMPLE data (fixtures): following Nick Kostos and Cody Brown. Every story is interactive: flip the switch, tap + Follow.',
      },
    },
  },
} satisfies Meta;
type Story = StoryObj;

const SUNDAY = new Date('2026-10-11T12:00:00Z').getTime();
const FOLLOWING = ['kostos', 'codybrown'];
const make = (design: Design, audience: 'following' | 'everyone'): Story => ({
  render: () => <BoardFollowingConcept design={design} ideas={ideas} handicappers={handicappers} following={FOLLOWING} now={SUNDAY} initialAudience={audience} />,
});

/** A second toggle row under All games / My bets: Following · N | Everyone · N. Did not ship. */
export const AToggleRow: Story = { ...make('segmented', 'following'), name: 'A · Toggle row · Following' };
export const AToggleRowEveryone: Story = { ...make('segmented', 'everyone'), name: 'A · Toggle row · Everyone' };
/** One Following chip, like the Cappers list; off = everyone. Did not ship. */
export const BFollowingChip: Story = { ...make('chip', 'following'), name: 'B · Following chip · on' };
export const BFollowingChipOff: Story = { ...make('chip', 'everyone'), name: 'B · Following chip · off (everyone)' };
/** Everyone by default, your cappers first under each game, the rest under "Not following" with + Follow. Did not ship. */
export const CEveryoneYoursFirst: Story = { ...make('grouped', 'everyone'), name: 'C · Everyone, yours first' };
export const CSwitchOn: Story = { ...make('grouped', 'following'), name: 'C · Switch on · only people I follow' };
