import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CappersScreen, type RecordStyle } from './CappersScreen';
import type { BetIdea } from '../domain/types';
import { handicappers, ideas } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Cappers/Cappers', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const Cappers: Story = {
  name: 'Following Nick',
  render: () => <CappersScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggleFollow={fn()} onOpen={fn()} />,
};
export const CappersNone: Story = {
  name: 'Following nobody',
  render: () => <CappersScreen handicappers={handicappers} ideas={ideas} following={[]} onToggleFollow={fn()} onOpen={fn()} />,
};

// Design exploration: the won-lost-push record on each row. SAMPLE results (the fixtures' calls are
// mostly ungraded), spread so each capper shows a different record.
const RESULTS: BetIdea['result'][] = ['won', 'lost', 'won', 'lost', 'lost', 'push', 'won', 'pending'];
const graded = ideas.map((i, k) => ({ ...i, result: RESULTS[(k * 3 + i.handicapperId.length) % RESULTS.length] }));
const design = (recordStyle: RecordStyle, name: string): Story => ({
  name,
  render: () => <CappersScreen handicappers={handicappers} ideas={graded} following={['kostos', 'abebefe', 'allin', 'codybrown']} recordStyle={recordStyle} onToggleFollow={fn()} onOpen={fn()} />,
});
export const RecordInline = design('inline', 'Record · A inline, leading the stats line');
export const RecordPill = design('pill', 'Record · B under the Follow button');
export const RecordBar = design('bar', 'Record · C split bar (as on the profile)');
