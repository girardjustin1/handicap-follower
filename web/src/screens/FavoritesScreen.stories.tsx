import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FavoritesScreen } from './FavoritesScreen';
import { screenMeta } from './storyData';
import { handicappers } from '../fixtures';
import { useDemoAccountSettings, type DemoAccountSeed } from '../account/demo';

export default { title: 'Screens/Account/Favorites', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** On the demo account: adding and removing really changes the list (no network). */
function Demo({ seed, picking }: { seed?: DemoAccountSeed; picking?: boolean }) {
  const api = useDemoAccountSettings(seed);
  return <FavoritesScreen account={api.account} handicappers={handicappers} initialPicking={picking} onBack={fn()} onAdd={api.addFavorite} onRemove={api.removeFavorite} />;
}

const THREE = ['kostos', 'abebefe', 'pizzola'];

export const Empty: Story = { name: 'Empty · Create a Favorites list', render: () => <Demo /> };
export const Picking: Story = { name: 'Add favorites · picking', render: () => <Demo seed={{ favorites: ['kostos'] }} picking /> };
export const WithThree: Story = { name: 'Three favorites', render: () => <Demo seed={{ favorites: THREE }} /> };
export const Loading: Story = { name: 'Loading', render: () => <Demo seed={{ status: 'loading' }} /> };
export const LoadError: Story = { name: 'Couldn’t load', render: () => <Demo seed={{ status: 'error', error: 'Couldn’t reach the server. Check your connection and try again.' }} /> };
