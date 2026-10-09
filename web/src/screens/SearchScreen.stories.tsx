import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SearchScreen } from './SearchScreen';
import { handicappers, ideas, users } from '../fixtures';
import { screenMeta } from './storyData';

export default { title: 'Screens/Feed/Search', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const search = (q: string, tab?: 'cappers' | 'bets' | 'people') => () => (
  <SearchScreen
    handicappers={handicappers}
    ideas={ideas}
    users={users}
    following={['kostos']}
    initialQuery={q}
    initialTab={tab}
    onCancel={fn()}
    onToggleFollow={fn()}
    onOpenHandicapper={fn()}
    onOpenIdea={fn()}
  />
);

export const Search: Story = { name: 'Handicappers', render: search('') };
export const SearchQuery: Story = { name: 'Typing “ro”', render: search('ro') };
export const SearchBets: Story = { name: 'Bets “cowboys”', render: search('cowboys', 'bets') };
export const SearchPeople: Story = { name: 'People', render: search('', 'people') };
export const SearchEmpty: Story = { name: 'No results', render: search('zzz') };
