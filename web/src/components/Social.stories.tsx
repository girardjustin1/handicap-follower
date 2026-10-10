import type { Meta, StoryObj } from '@storybook/react-vite';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import {
  Byline, EngagementBar, PersonAvatar, PostActions, ReactionBar, ReactionSummary, ReplyRow, TailFadeVote, TakeCard, TakeChip, Thread, ViewAll, ViewAllButton,
} from './social';
import { NOW, engine, handicappers, ideaById, personById, replies, takes, users } from '../fixtures';
import { Label, componentMeta, pad } from './componentMeta';
import { MentionLinks } from './mentionText';
import { ideaShareTarget } from '../share/link';

/** Social pieces from `social.tsx`: people, tail/fade, takes, replies, reactions. */
export default { title: 'Components/Social', ...componentMeta } satisfies Meta;
type Story = StoryObj;

const nick = handicappers[0];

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
      <Typography variant="overline" color="text.secondary" component="div" sx={{ mt: 3 }}>Kicked off · didn’t vote</Typography>
      <TailFadeVote idea={ideaById('i-ravens')} closed onVote={fn()} />
      <Typography variant="overline" color="text.secondary" component="div" sx={{ mt: 3 }}>Kicked off · tailed</Typography>
      <TailFadeVote idea={{ ...ideaById('i-ravens'), myVote: 'tail' }} closed />
    </>,
  ),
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

const mentionTake = { ...takes[0], id: 't-mention', text: 'Hook matters here, @fadequeen. @TheKostos had +3.5 first, and @tailgatetony grabbed it.' };
const mentionReply = replies.find((r) => r.id === 'r5')!;

/** @mentions highlighted in primary, bold. @TheKostos is a handicapper, so it opens his profile; ROAR users' handles are only highlighted. */
export const MentionsInTake: Story = {
  name: 'Mentions · in a take',
  render: () => (
    <MentionLinks handicappers={handicappers} onOpen={fn()}>
      <TakeCard take={mentionTake} author={personById(mentionTake.authorId)} idea={ideaById(mentionTake.ideaId)} replies={3} now={NOW} onOpenThread={fn()} onOpenIdea={fn()} />
      <Label>No handicapper mentioned: the whole text opens the thread</Label>
      <TakeCard take={{ ...mentionTake, id: 't-mention-2', text: 'Agree with @fadequeen on this one.' }} author={personById('tony')} idea={ideaById(mentionTake.ideaId)} replies={0} now={NOW} onOpenThread={fn()} />
    </MentionLinks>
  ),
};

export const MentionsInReply: Story = {
  name: 'Mentions · in a reply',
  render: () => (
    <MentionLinks handicappers={handicappers} onOpen={fn()}>
      <ReplyRow reply={mentionReply} author={personById(mentionReply.authorId)} now={NOW} line />
      <ReplyRow reply={{ ...mentionReply, id: 'r-mention-2', authorId: 'dana', text: 'Fair, @sharpsidesam. Still fading. (me@home.com isn’t a mention.)' }} author={personById('dana')} now={NOW} />
    </MentionLinks>
  ),
};

export const Avatars: Story = {
  name: 'Avatar & byline',
  render: () => (
    <>
      <Label first>Avatars: handicapper, guest, engine, user, followable (+ not followed · ✓ followed)</Label>
      {pad(
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <PersonAvatar person={nick} />
          <PersonAvatar person={handicappers[1]} />
          <PersonAvatar person={engine} />
          <PersonAvatar person={users[3]} size={36} />
          <PersonAvatar person={handicappers[2] ?? nick} followable />
          <PersonAvatar person={nick} followable followed />
        </Stack>,
      )}
      <Label>Byline (verified, with time)</Label>
      {pad(<Byline person={nick} postedAt="2026-10-08T13:58:00Z" now={NOW} />)}
      <Label>Byline (user)</Label>
      {pad(<Byline person={users[1]} postedAt="2026-10-08T13:21:00Z" now={NOW} />)}
    </>
  ),
};

export const Engagement: Story = {
  name: 'Engagement & post actions',
  render: () => (
    <>
      <Label first>Under a bet idea</Label>
      {pad(<EngagementBar idea={ideaById('i-ravens')} onComments={fn()} share={ideaShareTarget(ideaById('i-ravens'), nick)} />)}
      <Label>Bet still in review (no share arrow)</Label>
      {pad(<EngagementBar idea={ideaById('i-ravens')} onComments={fn()} share={null} />)}
      <Label>Under a post (with reactions)</Label>
      {pad(<PostActions replies={2} reactions={{ '🔥': 6, '💰': 3 }} onComments={fn()} />)}
      <Label>Under a post (no reactions yet)</Label>
      {pad(<PostActions replies={0} onComments={fn()} />)}
      <Label>Reaction summary</Label>
      {pad(<ReactionSummary reactions={{ '🔥': 9, '💰': 4, '🧠': 1 }} />)}
    </>
  ),
};

export const Reactions: Story = {
  name: 'Reaction bar',
  render: () => <ReactionBar onReact={fn()} />,
};

export const TakeChips: Story = {
  name: 'Take chip',
  render: () => pad(
    <>
      <TakeChip action="tail" idea={ideaById('i-ravens')} onClick={fn()} />
      <TakeChip action="fade" idea={ideaById('i-bama')} onClick={fn()} />
      <TakeChip idea={ideaById('i-teaser')} onClick={fn()} />
    </>,
  ),
};

export const ThreadLine: Story = {
  name: 'Thread line & view all',
  render: () => (
    <>
      <Thread avatar={<PersonAvatar person={nick} size={40} />} line>
        <Byline person={nick} postedAt="2026-10-08T13:58:00Z" now={NOW} />
        <Typography variant="body1">The avatar column draws a line down to the replies.</Typography>
      </Thread>
      <ViewAll label="View all 4 comments" onClick={fn()} />
      <ViewAllButton label="See every bet from the show" onClick={fn()} />
    </>
  ),
};
