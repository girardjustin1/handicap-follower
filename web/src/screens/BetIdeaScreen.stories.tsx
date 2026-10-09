import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { BetIdeaScreen } from './BetIdeaScreen';
import { NOW, episode, feedIdFor, handicappers, ideaById, momentById, takes, videoAt } from '../fixtures';
import { people, replyCount, screenMeta } from './storyData';

export default { title: 'Screens/Feed/Bet idea', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const ideaStory = (id: string, vote?: 'tail' | 'fade') => () => {
  const idea = { ...ideaById(id), ...(vote !== undefined ? { myVote: vote } : {}) };
  return (
    <BetIdeaScreen
      idea={idea}
      moment={momentById(idea.momentId)}
      author={handicappers.find((h) => h.id === idea.handicapperId)!}
      episode={episode}
      videoAt={videoAt}
      takes={takes.filter((tk) => tk.ideaId === id && !tk.private)}
      replyCount={(takeId) => replyCount({ kind: 'take', id: takeId })}
      people={people}
      now={NOW}
      onBack={fn()}
      onVote={fn()}
      onPostTake={fn()}
      onOpenGame={fn()}
      hasGame={(g) => !!feedIdFor(g)}
      onOpenTake={fn()}
    />
  );
};

export const IdeaNotVoted: Story = { name: 'Ravens +3.5 (not voted)', render: ideaStory('i-ravens') };
export const IdeaTailed: Story = { name: 'Ravens +3.5 (you tailed)', render: ideaStory('i-ravens', 'tail') };
export const IdeaProp: Story = { name: 'Player prop', render: ideaStory('i-ferguson') };
export const IdeaTeaser: Story = { name: 'Teaser', render: ideaStory('i-teaser') };
export const IdeaAmbiguous: Story = { name: 'Ambiguous market', render: ideaStory('i-tucker') };
export const IdeaGuest: Story = { name: 'Guest pick', render: ideaStory('i-sea', 'fade') };
export const IdeaUnmatched: Story = { name: 'Not on the board', render: ideaStory('i-oregon-lean') };
