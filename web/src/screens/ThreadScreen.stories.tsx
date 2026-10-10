import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ThreadScreen } from './ThreadScreen';
import { LIVE_NOW, NOW, episode, handicappers, ideaById, momentById, takeById, videoAt } from '../fixtures';
import { nick, people, repliesTo, screenMeta } from './storyData';
import { MentionLinks } from '../components/mentionText';

export default { title: 'Screens/Feed/Comments', ...screenMeta } satisfies Meta;
type Story = StoryObj;

export const ThreadTake: Story = {
  name: 'On a take',
  render: () => {
    const take = takeById('t-sam');
    return (
      <ThreadScreen
        root={{ kind: 'take', take, idea: ideaById(take.ideaId), author: people.find((p) => p.id === take.authorId)! }}
        replies={repliesTo({ kind: 'take', id: take.id })}
        reactions={take.reactions}
        people={people}
        now={NOW}
        onBack={fn()}
        onReply={fn()}
        onReact={fn()}
        onOpenIdea={fn()}
      />
    );
  },
};
/** Where a mention alert lands: @mentions highlighted in the take and its replies; @TheKostos opens his profile. */
export const ThreadMentions: Story = {
  name: 'On a take · @mentions',
  render: () => {
    const take = { ...takeById('t-sam'), text: 'Got +3.5 at -110 before it dipped. @TheKostos had it first, @fadequeen.' };
    return (
      <MentionLinks handicappers={handicappers} onOpen={fn()}>
        <ThreadScreen
          root={{ kind: 'take', take, idea: ideaById(take.ideaId), author: people.find((p) => p.id === take.authorId)! }}
          replies={repliesTo({ kind: 'take', id: take.id })}
          reactions={take.reactions}
          people={people}
          viewerId="me"
          now={NOW}
          onBack={fn()}
          onReply={fn()}
          onReact={fn()}
          onOpenIdea={fn()}
        />
      </MentionLinks>
    );
  },
};
export const ThreadYourReply: Story = {
  name: 'On a take · you replied',
  render: () => {
    const take = takeById('t-sam');
    const mine = { id: 'r-me', parent: { kind: 'take' as const, id: take.id }, authorId: 'me', text: 'Same. Grabbed it at DraftKings before it moved.', postedAt: '2026-10-08T14:09:00Z', reactions: {} };
    return (
      <ThreadScreen
        root={{ kind: 'take', take, idea: ideaById(take.ideaId), author: people.find((p) => p.id === take.authorId)! }}
        replies={[...repliesTo({ kind: 'take', id: take.id }), mine]}
        reactions={take.reactions}
        people={people}
        now={NOW}
        onBack={fn()}
        onReply={fn()}
        onReact={fn()}
        onOpenIdea={fn()}
      />
    );
  },
};
export const ThreadMomentLive: Story = {
  name: 'On a moment, mid-show',
  render: () => {
    const m = momentById('m-bama');
    return (
      <ThreadScreen
        root={{ kind: 'moment', moment: m, author: nick, ideas: m.ideaIds.map(ideaById), episode, videoAt }}
        replies={repliesTo({ kind: 'moment', id: m.id })}
        reactions={{ '🔥': 3 }}
        people={people}
        now={LIVE_NOW}
        onBack={fn()}
        onReply={fn()}
        onReact={fn()}
        onOpenIdea={fn()}
      />
    );
  },
};
export const ThreadMoment: Story = {
  name: 'On Nick’s transcript post',
  render: () => {
    const m = momentById('m-props');
    return (
      <ThreadScreen
        root={{ kind: 'moment', moment: m, author: nick, ideas: m.ideaIds.map(ideaById), episode, videoAt }}
        replies={repliesTo({ kind: 'moment', id: m.id })}
        reactions={{ '🔥': 9, '💰': 4 }}
        people={people}
        now={NOW}
        onBack={fn()}
        onReply={fn()}
        onReact={fn()}
      />
    );
  },
};
/** Comments on a post from X: the X mark and a link to the post, no episode or timestamp. */
export const ThreadXPost: Story = {
  name: 'On Femi’s X post',
  render: () => {
    const m = momentById('m-femi');
    return (
      <ThreadScreen
        root={{ kind: 'moment', moment: m, author: handicappers.find((h) => h.id === m.handicapperId)!, ideas: m.ideaIds.map(ideaById) }}
        replies={[]}
        reactions={{}}
        people={people}
        now={NOW}
        onBack={fn()}
        onReply={fn()}
        onReact={fn()}
      />
    );
  },
};
/** Comments on a Discord message: the Discord mark and its channel, no link (a notification has none). */
export const ThreadDiscordPost: Story = {
  name: 'On Cody’s Discord message',
  render: () => {
    const m = momentById('m-cody');
    return (
      <ThreadScreen
        root={{ kind: 'moment', moment: m, author: handicappers.find((h) => h.id === m.handicapperId)!, ideas: m.ideaIds.map(ideaById) }}
        replies={[]}
        reactions={{}}
        people={people}
        now={NOW}
        onBack={fn()}
        onReply={fn()}
        onReact={fn()}
      />
    );
  },
};
export const ThreadEmpty: Story = {
  name: 'Empty',
  render: () => (
    <ThreadScreen
      root={{ kind: 'take', take: takeById('t-pete'), idea: ideaById('i-ferguson'), author: people.find((p) => p.id === 'pete')! }}
      replies={[]}
      reactions={{}}
      people={people}
      now={NOW}
    />
  ),
};
