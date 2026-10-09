import type { Preview } from '@storybook/react-vite';
import { withThemeFromJSXProvider } from '@storybook/addon-themes';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { darkTheme, lightTheme } from '../src/theme/theme';

const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    options: {
      // The sidebar, top to bottom. Keep in step with src/docs/Welcome.mdx.
      storySort: {
        order: [
          'Overview', ['Welcome', 'Screen tracker', 'Flow map'],
          'Foundations', ['Brand', 'Colors', 'Typography', 'Icons & spacing'],
          'Flows', ['Log in', 'Sign up', 'Tail a bet', 'Comment on a bet', 'Save and come back', 'Follow a handicapper', 'Watch a game', 'Live show', 'Manage your account'],
          'Screens', ['Login & sign-up', 'Board', ['Board', 'Game'], 'Cappers', ['Cappers', 'Profile'], 'Feed', ['Feed', 'Bet idea', 'Comments', 'Search'], 'Account', ['Account', 'Saved', 'Personal information', 'Security', 'Favorites', 'Privacy', 'Review queue'], 'Top bar', ['Inbox']],
          'Concepts', ['About', '*'],
          'App chrome',
          'Components', ['Bets', 'Social', 'Feed items', 'Game', 'Inputs'],
          'Prototype',
        ],
      },
    },
    a11y: { test: 'todo' },
  },
  decorators: [
    withThemeFromJSXProvider({
      themes: { light: lightTheme, dark: darkTheme },
      defaultTheme: 'light',
      Provider: ThemeProvider,
      GlobalStyles: CssBaseline,
    }),
  ],
};

export default preview;
