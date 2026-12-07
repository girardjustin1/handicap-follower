import type { Preview } from '@storybook/react-vite';
import { withThemeFromJSXProvider } from '@storybook/addon-themes';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { darkTheme, lightTheme } from '../src/theme/theme';
import { PausedContext } from '../src/components/chrome';
import { SportsArtContext } from '../src/sports/art';
import { sportsArt } from '../src/sports/artFiles';
import { roarDocsTheme } from './roar-chrome';

const SPORTS_ART = sportsArt();

const preview: Preview = {
  parameters: {
    layout: 'padded',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    docs: { theme: roarDocsTheme },
    options: {
      // The sidebar, top to bottom: the story first (Start here, Case study, Architecture),
      // then the system (Foundations, Components), then the product in full (Flows, Screens),
      // then how it got there (Explorations) and the working tools (Prototype, Reference).
      // Keep in step with src/docs/hub/StartOverview.mdx and collapsedRoots in manager.ts.
      storySort: {
        order: [
          'Start here', ['Overview', 'In 60 seconds', 'How to read this', 'About the project'],
          'Case study', ['The problem', 'Strategy', 'The engine', 'Process', 'Design decisions', 'Results & learnings'],
          'Architecture', ['System overview', 'Technology', 'AI & guardrails', 'Quality & release'],
          'Foundations', ['Brand', 'Colors', 'Typography', 'Icons & spacing', 'Sports art', 'Collateral'],
          'Components', ['Overview', 'App chrome', 'Bets', 'Social', 'Feed items', 'Game', 'Inputs', 'Share card', 'Record chart', 'Filter chips', 'Guidance'],
          'Flows', ['Log in', 'Sign up', 'Tail a bet', 'Comment on a bet', 'Save and come back', 'Follow a handicapper', 'Watch a game', 'Live show', 'Manage your account'],
          'Screens', ['Login & sign-up', 'Board', ['Board', 'Game'], 'Cappers', ['Cappers', 'Profile'], 'Feed', ['Feed', 'Bet idea', 'Comments', 'Search'], 'Account', ['Account', 'Saved', 'Personal information', 'Security', 'Favorites', 'Privacy', 'Review queue'], 'Top bar', ['Inbox']],
          'Explorations', ['About', 'Log-in & sign-up (Oct 9)', 'Parlay card (Oct 10)', 'Record on the Cappers row (Oct 14)', 'Hot streak (Oct 20)', 'Sort & filter (Oct 20)', 'Signals (Oct 20)', 'Board following, round 1 (Oct 31)', 'Board following, round 2 (Oct 31)', 'Record breakdown (Oct 31)', '*'],
          'Prototype',
          'Reference', ['Handicappers', 'Screen tracker', 'Flow map'],
        ],
      },
    },
    a11y: { test: 'todo' },
  },
  decorators: [
    // Screens are drawn as designed, without the live site's "taking a break" notice.
    // The notice itself is a story: Components › App chrome › Paused notice.
    // Team logos and player headshots are on in every story, as in the prototype. A story that
    // shows the text fallback turns them off with `parameters: { sportsArt: false }`.
    (Story, { parameters }) => (
      <PausedContext.Provider value={null}>
        <SportsArtContext.Provider value={parameters.sportsArt === false ? null : SPORTS_ART}>
          <Story />
        </SportsArtContext.Provider>
      </PausedContext.Provider>
    ),
    withThemeFromJSXProvider({
      themes: { light: lightTheme, dark: darkTheme },
      defaultTheme: 'light',
      Provider: ThemeProvider,
      GlobalStyles: CssBaseline,
    }),
  ],
};

export default preview;
