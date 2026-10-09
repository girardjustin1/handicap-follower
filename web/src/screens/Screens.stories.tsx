import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { PhoneFrame } from '../components/chrome';
import { FeedScreen } from './FeedScreen';
import { BetIdeaScreen } from './BetIdeaScreen';
import { ProfileScreen } from './ProfileScreen';
import { MyBetsScreen } from './MyBetsScreen';
import { CappersScreen } from './CappersScreen';
import { InboxScreen } from './InboxScreen';
import { BoardScreen } from './BoardScreen';
import { ThreadScreen } from './ThreadScreen';
import { SearchScreen } from './SearchScreen';
import { CredentialsScreen, OnboardFollowScreen, SplashScreen, VerifyScreen } from './AuthScreens';
import type { ThreadRef } from '../domain/types';
import {
  LIVE_NOW, NOW, engine, episode, feed, gradedSamples, handicappers, ideaById, ideas, liveFeed, momentById,
  moments, notices, replies, takeById, takes, users, videoAt,
} from '../fixtures';

const people = [...handicappers, engine, ...users];
const repliesTo = (ref: ThreadRef) => replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id);
const replyCount = (ref: ThreadRef) => repliesTo(ref).length;
const feedData = { moments, ideas, handicappers, people, episode, videoAt, takes, replyCount };
const nick = handicappers[0];
const femi = handicappers[1];

const meta: Meta = {
  title: 'Screens',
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
};
export default meta;
type Story = StoryObj;

// ---- Feed ---------------------------------------------------------------

export const FeedFollowing: Story = {
  name: 'Feed · Following',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} onOpenIdea={fn()} onOpenHandicapper={fn()} onNavigate={fn()} />,
};
export const FeedLive: Story = {
  name: 'Feed · Live (mid-show)',
  render: () => <FeedScreen {...feedData} items={liveFeed} now={LIVE_NOW} initialTab="live" onOpenIdea={fn()} />,
};
export const FeedBetIdeas: Story = {
  name: 'Feed · Bet ideas',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} initialTab="ideas" onOpenIdea={fn()} />,
};
export const FeedTrending: Story = {
  name: 'Feed · Trending',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} initialTab="trending" onOpenIdea={fn()} />,
};
export const FeedNotFollowing: Story = {
  name: 'Feed · Not following anyone',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} following={[]} />,
};
export const FeedNobodyLive: Story = {
  name: 'Feed · Live (nobody live)',
  render: () => <FeedScreen {...feedData} items={feed} now={NOW} initialTab="live" />,
};

// ---- Bet idea -------------------------------------------------------------

const ideaStory = (id: string, vote?: 'tail' | 'fade') => () => {
  const idea = { ...ideaById(id), ...(vote !== undefined ? { myVote: vote } : {}) };
  const moment = momentById(idea.momentId);
  return (
    <BetIdeaScreen
      idea={idea}
      moment={moment}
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
      onOpenTake={fn()}
    />
  );
};

export const IdeaNotVoted: Story = { name: 'Bet idea · Ravens +3.5 (not voted)', render: ideaStory('i-ravens') };
export const IdeaTailed: Story = { name: 'Bet idea · Ravens +3.5 (you tailed)', render: ideaStory('i-ravens', 'tail') };
export const IdeaProp: Story = { name: 'Bet idea · Player prop', render: ideaStory('i-ferguson') };
export const IdeaTeaser: Story = { name: 'Bet idea · Teaser', render: ideaStory('i-teaser') };
export const IdeaAmbiguous: Story = { name: 'Bet idea · Ambiguous market', render: ideaStory('i-tucker') };
export const IdeaGuest: Story = { name: 'Bet idea · Guest pick', render: ideaStory('i-sea', 'fade') };
export const IdeaUnmatched: Story = { name: 'Bet idea · Not on the board', render: ideaStory('i-oregon-lean') };

// ---- Profile ------------------------------------------------------------------

const profile = (h = nick, tab: 'bets' | 'posts' | 'insights' = 'bets', collapsed = false, isFollowing = true) => () => (
  <ProfileScreen
    handicapper={h}
    ideas={[...ideas]}
    moments={moments}
    episode={episode}
    videoAt={videoAt}
    now={NOW}
    initialTab={tab}
    collapsed={collapsed}
    isFollowing={isFollowing}
    onBack={fn()}
    onFollow={fn()}
    onOpenIdea={fn()}
  />
);

export const ProfileTop: Story = { name: 'Profile · Nick (top)', render: profile(nick, 'bets', false, false) };
export const ProfileBets: Story = { name: 'Profile · Nick · Bets', render: profile(nick, 'bets', true) };
export const ProfilePosts: Story = { name: 'Profile · Nick · Posts', render: profile(nick, 'posts', true) };
export const ProfileInsights: Story = { name: 'Profile · Nick · Insights', render: profile(nick, 'insights', true) };
export const ProfileFemi: Story = { name: 'Profile · Femi (X only, sample)', render: profile(femi, 'bets', false) };

// ---- My bets -------------------------------------------------------------------

export const MyBets: Story = {
  name: 'My Bets',
  render: () => (
    <MyBetsScreen
      tailed={[ideaById('i-teaser'), ideaById('i-ravens'), ideaById('i-ferguson'), ...gradedSamples]}
      following={handicappers}
      onOpenIdea={fn()}
      onOpenHandicapper={fn()}
    />
  ),
};
export const MyBetsEmpty: Story = { name: 'My Bets · Empty', render: () => <MyBetsScreen tailed={[]} following={[]} /> };


// ---- Cappers, Inbox, Board -------------------------------------------------------

export const Cappers: Story = {
  render: () => <CappersScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggleFollow={fn()} onOpen={fn()} />,
};
export const Inbox: Story = { render: () => <InboxScreen notices={notices} now={NOW} onOpen={fn()} /> };
export const InboxEmpty: Story = { name: 'Inbox · Empty', render: () => <InboxScreen notices={[]} now={NOW} /> };
export const Board: Story = { render: () => <BoardScreen ideas={ideas} handicappers={handicappers} onOpenIdea={fn()} /> };

// ---- Comments (thread) -------------------------------------------------------------

export const ThreadTake: Story = {
  name: 'Comments · on a take',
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
export const ThreadMoment: Story = {
  name: 'Comments · on Nick’s transcript post',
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
export const ThreadEmpty: Story = {
  name: 'Comments · empty',
  render: () => (
    <ThreadScreen root={{ kind: 'take', take: takeById('t-pete'), idea: ideaById('i-ferguson'), author: people.find((p) => p.id === 'pete')! }} replies={[]} reactions={{}} people={people} now={NOW} />
  ),
};

// ---- Search -----------------------------------------------------------------------

const search = (q: string, tab?: 'cappers' | 'bets' | 'people') => () => (
  <SearchScreen handicappers={handicappers} ideas={ideas} users={users} following={['kostos']} initialQuery={q} initialTab={tab} onCancel={fn()} onToggleFollow={fn()} onOpenHandicapper={fn()} onOpenIdea={fn()} />
);
export const Search: Story = { name: 'Search · Handicappers', render: search('') };
export const SearchQuery: Story = { name: 'Search · “ro”', render: search('ro') };
export const SearchBets: Story = { name: 'Search · Bets “cowboys”', render: search('cowboys', 'bets') };
export const SearchPeople: Story = { name: 'Search · People', render: search('', 'people') };
export const SearchEmpty: Story = { name: 'Search · No results', render: search('zzz') };

// ---- Login --------------------------------------------------------------------------

export const AuthSplash: Story = { name: 'Login · Welcome', render: () => <SplashScreen onCreate={fn()} onLogin={fn()} /> };
export const AuthLogin: Story = { name: 'Login · Email + password', render: () => <CredentialsScreen mode="login" onBack={fn()} onSubmit={fn()} onSwitch={fn()} /> };
export const AuthSignup: Story = { name: 'Sign up · Create account', render: () => <CredentialsScreen mode="signup" onBack={fn()} onSubmit={fn()} onSwitch={fn()} /> };
export const AuthVerify: Story = { name: 'Login · Enter code', render: () => <VerifyScreen onClose={fn()} onVerified={fn()} /> };
export const AuthOnboard: Story = {
  name: 'Sign up · Pick who to follow',
  render: () => <OnboardFollowScreen handicappers={handicappers} ideas={ideas} following={['kostos']} onToggle={fn()} onDone={fn()} />,
};
