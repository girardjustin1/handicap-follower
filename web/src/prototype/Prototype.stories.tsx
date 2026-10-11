import type { Meta, StoryObj } from '@storybook/react-vite';
import App from '../App';
import { SCREENS } from './manifest';
import { toHash } from './router';
import type { DemoSeed } from '../auth/demo';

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
  // Log-in / sign-up screens are shown signed out; the PIN and onboarding steps (which need
  // a session) and every app screen signed in, already unlocked except on Unlock.
  const step = entry.route.name === 'auth' ? entry.route.step : null;
  const seed: DemoSeed = !step
    ? { signedIn: true }
    : step === 'pin'
      ? { signedIn: true, pin: 'none' }
      : step === 'unlock' || step === 'onboard'
        ? { signedIn: true, pin: 'set' }
        : { signedIn: false };
  const unlocked = step !== 'unlock' && seed.signedIn;
  return {
  name: SCREENS.find((s) => s.id === id)!.label,
  render: () => {
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    return <App key={hash} demo={seed} initialUnlocked={unlocked} />;
  },
  };
};

export const Feed = at('Feed');
export const BetIdea = at('BetIdea');
export const BetIdeaTeaser = at('BetIdeaTeaser');
export const BetIdeaX = at('BetIdeaX');
export const BetIdeaDiscord = at('BetIdeaDiscord');
export const BetIdeaParlay = at('BetIdeaParlay');
export const Profile = at('Profile');
export const ProfileKen = at('ProfileKen');
export const ProfileCowherd = at('ProfileCowherd');
export const Board = at('Board');
export const GameLive = at('GameLive');
export const GameFinal = at('GameFinal');
export const GamePregame = at('GamePregame');
export const Cappers = at('Cappers');
export const Saved = at('Saved');
export const Inbox = at('Inbox');
export const MyBets = at('MyBets');
export const Account = at('Account');
export const PersonalInfo = at('PersonalInfo');
export const Security = at('Security');
export const ChangePin = at('ChangePin');
export const Favorites = at('Favorites');
export const Privacy = at('Privacy');
export const Notifications = at('Notifications');
export const Review = at('Review');
export const FeedbackList = at('FeedbackList');
export const ThreadTake = at('ThreadTake');
export const ThreadMoment = at('ThreadMoment');
export const ThreadX = at('ThreadX');
export const Search = at('Search');
export const Welcome = at('Welcome');
export const Start = at('Start');
export const Code = at('Code');
export const Name = at('Name');
export const Birthday = at('Birthday');
export const Under21 = at('Under21');
export const Handle = at('Handle');
export const PinCreate = at('PinCreate');
export const Unlock = at('Unlock');
export const Onboard = at('Onboard');
