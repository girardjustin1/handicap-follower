import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { CappersScreen } from './CappersScreen';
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
