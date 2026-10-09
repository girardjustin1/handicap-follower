import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { MyBetsScreen } from './MyBetsScreen';
import { gradedSamples, handicappers, ideaById } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/My Bets/My Bets', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const MyBets: Story = {
  name: 'Tailing 3, 2 settled',
  render: () => (
    <MyBetsScreen
      tailed={[ideaById('i-teaser'), ideaById('i-ravens'), ideaById('i-ferguson'), ...gradedSamples]}
      following={handicappers}
      onOpenIdea={fn()}
      onOpenHandicapper={fn()}
      onSignOut={fn()}
    />
  ),
};
export const MyBetsEmpty: Story = { name: 'Empty', render: () => <MyBetsScreen tailed={[]} following={[]} /> };
