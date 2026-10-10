/**
 * Shared setup for screen stories: the phone frame and fixture helpers.
 * Screens are grouped in Storybook by the bottom-nav tab they live under.
 */
import type { Meta } from '@storybook/react-vite';
import { ChromeContext, PhoneFrame } from '../components/chrome';
import type { Episode, ThreadRef } from '../domain/types';
import { engine, episode, handicappers, ideas, moments, notices, replies, takes, users, videoAt } from '../fixtures';
import { videoAt as liveVideoAt } from '../live/bets';
import { DEMO_ACCOUNT } from '../account/fixtures';
import { initials } from '../account/types';

export const people = [...handicappers, engine, ...users];
export const repliesTo = (ref: ThreadRef) => replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id);
export const replyCount = (ref: ThreadRef) => repliesTo(ref).length;
/** Fixture moments all come from the one Oct 8 episode. */
export const episodes = [episode];
export const videoAtEp = (_ep: Episode, t: number) => videoAt(t);
/** Any episode's own video at `t` (the Oct 8 fixture keeps its sample link). */
export const videoAtAny = (ep: Episode, t: number) => (ep.id === episode.id ? videoAt(t) : liveVideoAt(ep, t));
export const feedData = { moments, ideas, handicappers, people, episodes, videoAt: videoAtEp, takes, replyCount };
export const nick = handicappers[0];
export const femi = handicappers[1];

const STORY_CHROME = { unread: notices.filter((n) => !n.read).length, me: { photoUrl: DEMO_ACCOUNT.photoUrl, initials: initials(DEMO_ACCOUNT) } };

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
  decorators: [
    // A story can ask for another phone size: parameters: { phone: { width: 375, height: 667 } }.
    (Story, { parameters }) => (
      <PhoneFrame width={parameters.phone?.width} height={parameters.phone?.height}>
        {/* Same chrome as the prototype: the bell's unread dot and the demo account's initials on the Account tab. */}
        <ChromeContext.Provider value={STORY_CHROME}>
          <Story />
        </ChromeContext.Provider>
      </PhoneFrame>
    ),
  ],
} satisfies Omit<Meta, 'title'>;
