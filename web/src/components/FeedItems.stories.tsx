import type { Meta, StoryObj } from '@storybook/react-vite';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import { EngineNote, LiveBanner, LiveDot, LoadMore, LoadState, MomentPost, PersonalizeCard } from './feedItems';
import { NOW, engine, episode, handicappers, ideaById, momentById, videoAt } from '../fixtures';
import { componentMeta, pad } from './componentMeta';
import { PARLAY_NOW, allInEpisode, allInMoment, allInSix, codyRbs, codyRbsMoment } from '../fixtures/parlays';

/** Feed items from `feedItems.tsx`: transcript moments, engine notes, the live banner. */
export default { title: 'Components/Feed items', ...componentMeta } satisfies Meta;
type Story = StoryObj;

const nick = handicappers[0];

export const TranscriptMoment: Story = {
  name: 'Transcript moment + bets',
  render: () => {
    const m = momentById('m-props');
    return <MomentPost moment={m} author={nick} ideas={m.ideaIds.map(ideaById)} episode={episode} videoAt={videoAt} now={NOW} pinned />;
  },
};

/** You follow the author: the avatar's corner badge is a ✓ instead of the +. */
export const FollowedMoment: Story = {
  name: 'Transcript moment, author you follow (✓ badge)',
  render: () => {
    const m = momentById('m-props');
    return <MomentPost moment={m} author={nick} ideas={m.ideaIds.map(ideaById)} episode={episode} videoAt={videoAt} now={NOW} followed />;
  },
};

/** A post with a parlay: the summary card, leg chips, Show legs. Cody's real post and bet link. */
export const ParlayPost: Story = {
  name: 'Post with a parlay',
  render: () => <MomentPost moment={codyRbsMoment} author={handicappers.find((h) => h.id === 'codybrown')!} ideas={[codyRbs]} now={PARLAY_NOW} />,
};

/** A six-leg parlay said on a stream: the chips wrap; nothing scrolls sideways. */
export const ParlayPostLong: Story = {
  name: 'Post with a 6-leg parlay',
  render: () => <MomentPost moment={allInMoment} author={handicappers.find((h) => h.id === 'allin')!} ideas={[allInSix]} episode={allInEpisode} videoAt={(t) => `${allInEpisode.videoUrl}&t=${t}s`} now={PARLAY_NOW} />,
};

export const ContextOnlyMoment: Story = {
  name: 'Transcript moment (context, no bet)',
  render: () => <MomentPost moment={momentById('m-broncos')} author={nick} ideas={[]} episode={episode} videoAt={videoAt} now={NOW} />,
};

export const XPost: Story = {
  name: 'Post from X',
  render: () => {
    const m = momentById('m-femi');
    return <MomentPost moment={m} author={handicappers.find((h) => h.id === m.handicapperId)!} ideas={m.ideaIds.map(ideaById)} now={NOW} />;
  },
};

/** Before you vote: the footer hides the tail / fade counts ("Vote to see"), like the bet page's split. */
export const CountsBeforeVote: Story = {
  name: 'Post · tail/fade counts before you vote',
  render: () => {
    const m = momentById('m-femi');
    return <MomentPost moment={m} author={handicappers.find((h) => h.id === m.handicapperId)!} ideas={m.ideaIds.map(ideaById).map((i) => ({ ...i, myVote: undefined }))} now={NOW} />;
  },
};

/** After you tail it: the counts appear (👍 tails · 👎 fades). */
export const CountsAfterVote: Story = {
  name: 'Post · tail/fade counts after you vote',
  render: () => {
    const m = momentById('m-femi');
    return <MomentPost moment={m} author={handicappers.find((h) => h.id === m.handicapperId)!} ideas={m.ideaIds.map(ideaById).map((i) => ({ ...i, myVote: 'tail' as const }))} now={NOW} />;
  },
};

/** A message captured from Discord (ROAR Capture): Discord mark and "Posted in #nfl-picks", no link. */
export const DiscordPost: Story = {
  name: 'Post from Discord',
  render: () => {
    const m = momentById('m-cody');
    return <MomentPost moment={m} author={handicappers.find((h) => h.id === m.handicapperId)!} ideas={m.ideaIds.map(ideaById)} now={NOW} />;
  },
};

export const Engine: Story = {
  render: () => <EngineNote engine={engine} text="Ravens +3.5 is gone at BetMGM (now +3). DraftKings, FanDuel and Caesars still have the hook." postedAt="2026-10-08T13:30:00Z" now={NOW} />,
};

export const Live: Story = {
  render: () => <LiveBanner author={nick} episode={episode} listeners={2318} latest={momentById('m-bama').text} />,
};

export const LiveIndicator: Story = {
  name: 'Live dot',
  render: () => pad(
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <LiveDot />
      <Typography variant="body2" sx={{ fontWeight: 700 }}>Live</Typography>
    </Stack>,
  ),
};

export const Personalize: Story = {
  name: 'Personalize card (following nobody)',
  render: () => <PersonalizeCard onStart={fn()} />,
};

/** Real bets: what shows instead of a list while they load, when they fail, or when signed out. */
export const LoadStates: Story = {
  name: 'Loading, failed, signed out',
  render: () => (
    <>
      <LoadState state="loading" />
      <LoadState state="error" message="Couldn’t load moments: Failed to fetch" onRetry={fn()} />
      <LoadState state="signed-out" onSignIn={fn()} />
    </>
  ),
};

export const ShowOlder: Story = {
  name: 'Show older',
  render: () => (
    <>
      <LoadMore onClick={fn()} />
      <LoadMore busy />
    </>
  ),
};
