import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import { BetIdeaCard, BetRow, LinesList } from './bet';
import { ReplyRow, TailFadeVote, TakeCard } from './social';
import { EngineNote, LiveBanner, MomentPost } from './feedItems';
import { NOW, engine, episode, gradedSamples, handicappers, ideaById, momentById, personById, replies, takes, videoAt } from '../fixtures';

const meta: Meta = {
  title: 'Components',
  decorators: [(Story) => <Box sx={{ width: 390, bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 3, py: 1 }}><Story /></Box>],
};
export default meta;
type Story = StoryObj;

const nick = handicappers[0];
const pad = (node: React.ReactNode) => <Box sx={{ px: 2 }}>{node}</Box>;

export const BetIdeaCards: Story = {
  name: 'Bet idea card',
  render: () => pad(
    <>
      {['i-ravens', 'i-whitesox', 'i-ferguson', 'i-teaser', 'i-sea', 'i-dallas-lean', 'i-oregon-lean'].map((id) => (
        <BetIdeaCard key={id} idea={ideaById(id)} onOpen={fn()} />
      ))}
    </>,
  ),
};

export const TranscriptMoment: Story = {
  name: 'Transcript moment + bets',
  render: () => {
    const m = momentById('m-props');
    return <MomentPost moment={m} author={nick} ideas={m.ideaIds.map(ideaById)} episode={episode} videoAt={videoAt} now={NOW} pinned />;
  },
};

export const ContextOnlyMoment: Story = {
  name: 'Transcript moment (context, no bet)',
  render: () => <MomentPost moment={momentById('m-broncos')} author={nick} ideas={[]} episode={episode} videoAt={videoAt} now={NOW} />,
};

export const Vote: Story = {
  name: 'Tail / Fade vote',
  render: () => pad(
    <>
      <Typography variant="overline" color="text.secondary">Not voted</Typography>
      <TailFadeVote idea={ideaById('i-ravens')} closesLabel="closes at kickoff" onVote={fn()} />
      <Typography variant="overline" color="text.secondary" component="div" sx={{ mt: 3 }}>Tailed</Typography>
      <TailFadeVote idea={{ ...ideaById('i-ravens'), myVote: 'tail' }} closesLabel="closes at kickoff" />
      <Typography variant="overline" color="text.secondary" component="div" sx={{ mt: 3 }}>Faded</Typography>
      <TailFadeVote idea={{ ...ideaById('i-bama'), myVote: 'fade' }} />
    </>,
  ),
};

export const Lines: Story = { name: 'Lines by book', render: () => <LinesList idea={ideaById('i-ferguson')} /> };

export const BetRows: Story = {
  name: 'Bet row',
  render: () => <>{[ideaById('i-ravens'), ideaById('i-ferguson'), ideaById('i-teaser'), ...gradedSamples, ideaById('i-oregon-lean')].map((i) => <BetRow key={i.id} idea={i} />)}</>,
};

export const Takes: Story = {
  name: 'Take (tail/fade post)',
  render: () => (
    <>
      {takes.map((tk) => (
        <TakeCard key={tk.id} take={tk} author={personById(tk.authorId)} idea={ideaById(tk.ideaId)} replies={replies.filter((r) => r.parent.id === tk.id).length} now={NOW} onOpenThread={fn()} onOpenIdea={fn()} />
      ))}
    </>
  ),
};

export const Replies: Story = {
  render: () => (
    <>
      {replies.map((r, i, a) => (
        <ReplyRow key={r.id} reply={r} author={personById(r.authorId)} now={NOW} line={i < a.length - 1} />
      ))}
    </>
  ),
};

export const Engine: Story = {
  render: () => <EngineNote engine={engine} text="Ravens +3.5 is gone at BetMGM (now +3). DraftKings, FanDuel and Caesars still have the hook." postedAt="2026-10-08T13:30:00Z" now={NOW} />,
};

export const Live: Story = {
  render: () => <LiveBanner author={nick} episode={episode} listeners={2318} latest={momentById('m-bama').text} />,
};
