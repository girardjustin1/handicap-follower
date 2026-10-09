import type { Meta, StoryObj } from '@storybook/react-vite';
import App from '../App';
import { SCREENS } from './manifest';
import { toHash } from './router';

/**
 * The actual clickable prototype, inside Storybook — same code as
 * localhost:5317 and the hosted link. Each story opens it on a screen.
 */
const meta: Meta = {
  title: 'Prototype/Open on a screen',
  parameters: { layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj;

const at = (id: string): Story => {
  const entry = SCREENS.find((s) => s.id === id)!;
  const hash = toHash(entry.route);
  // Login screens are shown signed out; everything else signed in.
  const signedIn = entry.route.name !== 'auth';
  return {
  name: SCREENS.find((s) => s.id === id)!.label,
  render: () => {
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    return <App key={hash} initialSignedIn={signedIn} />;
  },
  };
};

export const Feed = at('Feed');
export const BetIdea = at('BetIdea');
export const BetIdeaTeaser = at('BetIdeaTeaser');
export const Profile = at('Profile');
export const Board = at('Board');
export const GameLive = at('GameLive');
export const GameFinal = at('GameFinal');
export const GamePregame = at('GamePregame');
export const Cappers = at('Cappers');
export const Inbox = at('Inbox');
export const MyBets = at('MyBets');
export const Account = at('Account');
export const PersonalInfo = at('PersonalInfo');
export const Security = at('Security');
export const ChangePin = at('ChangePin');
export const Favorites = at('Favorites');
export const Privacy = at('Privacy');
export const ThreadTake = at('ThreadTake');
export const ThreadMoment = at('ThreadMoment');
export const Search = at('Search');
export const Welcome = at('Welcome');
export const Login = at('Login');
export const Signup = at('Signup');
export const Verify = at('Verify');
export const Onboard = at('Onboard');
