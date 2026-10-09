import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { HandleScreen } from './HandleScreen';
import type { HandleCheck } from '../auth/format';
import { screenMeta } from './storyData';

export default { title: 'Screens/Login & sign-up/Handle', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const answer = (a: HandleCheck) => async () => a;
const free = answer('available');
const handlers = { onBack: fn(), onNext: fn(), onEdit: fn(), firstName: 'Jordan', lastName: 'Tester' };

export const Empty: Story = { name: '6 · Handle (empty)', render: () => <HandleScreen check={free} {...handlers} /> };
export const Available: Story = { name: '6 · Handle · available', render: () => <HandleScreen initialHandle="jordan_t" check={free} {...handlers} /> };
export const Taken: Story = { name: '6 · Handle · taken + suggestions', render: () => <HandleScreen initialHandle="nick" check={answer('taken')} {...handlers} /> };
export const TooShort: Story = { name: '6 · Handle · too short', render: () => <HandleScreen initialHandle="jo" check={free} {...handlers} /> };
export const BadStart: Story = { name: '6 · Handle · must start with a letter', render: () => <HandleScreen initialHandle="1jordan" check={free} {...handlers} /> };
export const CouldNotCheck: Story = { name: '6 · Handle · couldn’t check', render: () => <HandleScreen initialHandle="jordan_t" check={answer('error')} {...handlers} /> };
export const Saving: Story = { name: '6 · Handle · creating the account', render: () => <HandleScreen initialHandle="jordan_t" check={free} busy {...handlers} /> };
export const TakenMeanwhile: Story = {
  name: '6 · Handle · taken while you signed up',
  render: () => <HandleScreen initialHandle="jordan" check={answer('taken')} error="Someone just took that handle. Pick another." {...handlers} />,
};
