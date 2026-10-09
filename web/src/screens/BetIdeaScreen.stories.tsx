import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { Take } from '../domain/types';
import { BetIdeaScreen } from './BetIdeaScreen';
import { HandoffSheet } from '../prototype/overlays';
import { SaveContext } from '../components/save';
import { ideaTitle } from '../domain/derive';
import { LIVE_NOW, NOW, episode, feedIdFor, handicappers, ideaById, momentById, takes, videoAt } from '../fixtures';
import { people, replyCount, screenMeta } from './storyData';

export default { title: 'Screens/Feed/Bet idea', ...screenMeta } satisfies Meta;
type Story = StoryObj;

/** Your take on the Ravens, as it looks right after you post it. */
const myRavensTake: Take = { id: 't-me-ravens', ideaId: 'i-ravens', authorId: 'me', action: 'tail', postedAt: '2026-10-08T14:09:00Z', text: 'Line is still +3.5 at DraftKings, grabbing it before it moves.', reactions: {} };

const ideaStory = (id: string, vote?: 'tail' | 'fade', opts: { mine?: Take; now?: number; handoff?: boolean } = {}) => () => {
  const idea = { ...ideaById(id), ...(vote !== undefined ? { myVote: vote } : {}) };
  return (
    <>
    <BetIdeaScreen
      idea={idea}
      moment={momentById(idea.momentId)}
      author={handicappers.find((h) => h.id === idea.handicapperId)!}
      episode={episode}
      videoAt={videoAt}
      takes={[...(opts.mine ? [opts.mine] : []), ...takes.filter((tk) => tk.ideaId === id && !tk.private)]}
      replyCount={(takeId) => replyCount({ kind: 'take', id: takeId })}
      people={people}
      now={opts.now ?? NOW}
      onBack={fn()}
      onVote={fn()}
      onPostTake={fn()}
      onOpenGame={fn()}
      hasGame={(g) => !!feedIdFor(g)}
      onOpenTake={fn()}
    />
    {opts.handoff && <HandoffSheet handoff={{ line: idea.lines[0], selection: ideaTitle(idea) }} onClose={fn()} />}
    </>
  );
};

/** Hearted: the ♥ in the top bar is filled, and it's in Saved. */
export const IdeaSaved: Story = {
  name: 'Ravens +3.5 (saved ♥)',
  render: () => {
    const Idea = ideaStory('i-ravens');
    return (
      <SaveContext.Provider value={{ isSaved: (k, id) => k === 'idea' && id === 'i-ravens', toggle: fn() }}>
        <Idea />
      </SaveContext.Provider>
    );
  },
};
export const IdeaNotVoted: Story = { name: 'Ravens +3.5 (not voted)', render: ideaStory('i-ravens') };
export const IdeaTailed: Story = { name: 'Ravens +3.5 (you tailed)', render: ideaStory('i-ravens', 'tail') };
export const IdeaYourTake: Story = { name: 'Ravens +3.5 (your take posted)', render: ideaStory('i-ravens', 'tail', { mine: myRavensTake }) };
export const IdeaHandoff: Story = { name: 'Ravens +3.5 (handing off to DraftKings)', render: ideaStory('i-ravens', 'tail', { mine: myRavensTake, handoff: true }) };
export const IdeaLive: Story = { name: 'Alabama -1.5 (named mid-show)', render: ideaStory('i-bama', undefined, { now: LIVE_NOW }) };
export const IdeaProp: Story = { name: 'Player prop', render: ideaStory('i-ferguson') };
export const IdeaTeaser: Story = { name: 'Teaser', render: ideaStory('i-teaser') };
export const IdeaAmbiguous: Story = { name: 'Ambiguous market', render: ideaStory('i-tucker') };
export const IdeaGuest: Story = { name: 'Guest pick', render: ideaStory('i-sea', 'fade') };
export const IdeaUnmatched: Story = { name: 'Not on the board', render: ideaStory('i-oregon-lean') };
