import type { Meta, StoryObj } from '@storybook/react-vite';
import { BoardFollowingConcept } from './BoardFollowingConcept';
import { handicappers, ideas } from '../../fixtures';
import { screenMeta } from '../../screens/storyData';

// SAMPLE data (fixtures): following Nick Kostos and Cody Brown; everyone else's picks are the
// ones you'd discover in "Everyone". Each story is interactive: flip the switch, tap + Follow.
export default { title: 'Concepts/Board · Following vs everyone', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const SUNDAY = new Date('2026-10-11T12:00:00Z').getTime();
const FOLLOWING = ['kostos', 'codybrown'];
const make = (design: 'segmented' | 'chip' | 'grouped', audience: 'following' | 'everyone'): Story => ({
  render: () => <BoardFollowingConcept design={design} ideas={ideas} handicappers={handicappers} following={FOLLOWING} now={SUNDAY} initialAudience={audience} />,
});

export const SegmentedFollowing: Story = { ...make('segmented', 'following'), name: 'A · Toggle row · Following' };
export const SegmentedEveryone: Story = { ...make('segmented', 'everyone'), name: 'A · Toggle row · Everyone' };
export const ChipFollowing: Story = { ...make('chip', 'following'), name: 'B · Following chip · on' };
export const ChipEveryone: Story = { ...make('chip', 'everyone'), name: 'B · Following chip · off (everyone)' };
export const GroupedEveryone: Story = { ...make('grouped', 'everyone'), name: 'C · Everyone, yours first' };
export const GroupedFollowing: Story = { ...make('grouped', 'following'), name: 'C · Switch on · only people I follow' };
