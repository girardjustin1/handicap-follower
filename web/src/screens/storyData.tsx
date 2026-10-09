/**
 * Shared setup for screen stories: the phone frame and fixture helpers.
 * Screens are grouped in Storybook by the bottom-nav tab they live under.
 */
import type { Meta } from '@storybook/react-vite';
import { PhoneFrame } from '../components/chrome';
import type { ThreadRef } from '../domain/types';
import { engine, episode, handicappers, ideas, moments, replies, takes, users, videoAt } from '../fixtures';

export const people = [...handicappers, engine, ...users];
export const repliesTo = (ref: ThreadRef) => replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id);
export const replyCount = (ref: ThreadRef) => repliesTo(ref).length;
export const feedData = { moments, ideas, handicappers, people, episode, videoAt, takes, replyCount };
export const nick = handicappers[0];
export const femi = handicappers[1];

/**
 * Shared meta for screen story files (phone frame + data note). Spread it into a
 * default export that spells out its own title — Storybook needs the title literal:
 *   export default { title: 'Screens/Feed/Feed', ...screenMeta } satisfies Meta;
 */
export const screenMeta = {
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Transcript moments, quotes, timestamps and bet ideas are real (Oct 8 episode). Book prices, users, votes, comments and follower counts are sample data.',
      },
    },
  },
  decorators: [(Story) => <PhoneFrame><Story /></PhoneFrame>],
} satisfies Omit<Meta, 'title'>;
