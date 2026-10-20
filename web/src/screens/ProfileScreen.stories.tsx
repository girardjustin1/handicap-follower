import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ProfileScreen } from './ProfileScreen';
import { NOW, appearances, handicappers, ideas, kenSample, moments, showEpisodes } from '../fixtures';
import type { Appearance, Episode } from '../domain/types';
import { showNameOf } from '../domain/derive';
import { streakIdeas } from '../fixtures/streaks';
import { sampleRecord } from '../fixtures/records';
import { episodes, femi, nick, screenMeta, videoAtAny, videoAtEp } from './storyData';

const allIn = handicappers.find((h) => h.id === 'allin')!;

export default { title: 'Screens/Cappers/Profile', ...screenMeta } satisfies Meta;
type Story = StoryObj;

const profile = (h = nick, tab: 'bets' | 'posts' | 'insights' = 'bets', collapsed = false, isFollowing = true, extra: { now?: number; initialPendingOpen?: boolean } = {}) => () => (
  <ProfileScreen
    handicapper={h}
    ideas={[...ideas]}
    moments={moments}
    episodes={episodes}
    videoAt={videoAtEp}
    now={extra.now ?? NOW}
    initialTab={tab}
    initialPendingOpen={extra.initialPendingOpen}
    collapsed={collapsed}
    isFollowing={isFollowing}
    onBack={fn()}
    onFollow={fn()}
    onOpenIdea={fn()}
  />
);

export const ProfileTop: Story = { name: 'Nick (top of profile)', render: profile(nick, 'bets', false, false) };
export const ProfileFollowed: Story = { name: 'Nick (just followed)', render: profile(nick, 'bets', false, true) };
export const ProfileBets: Story = { name: 'Nick · Bets', render: profile(nick, 'bets', true) };
export const ProfilePosts: Story = { name: 'Nick · Posts', render: profile(nick, 'posts', true) };
export const ProfileInsights: Story = { name: 'Nick · Insights', render: profile(nick, 'insights', true) };
export const ProfileFemi: Story = { name: 'Femi (X only, sample)', render: profile(femi, 'bets', false) };
export const ProfileAllIn: Story = { name: 'All In Sports (YouTube, no sample bets yet)', render: profile(allIn, 'bets', false) };

// Sunday Oct 11, 2 PM ET: Thursday's TB @ DAL props are over and ungraded, the Texans leg of the
// teaser is on, and Sunday night's Ravens game is still to come.
const SUNDAY = new Date('2026-10-11T18:00:00Z').getTime();
export const ProfilePending: Story = { name: 'Nick · Insights · Pending sheet', render: profile(nick, 'insights', true, true, { now: SUNDAY, initialPendingOpen: true }) };
export const ProfilePendingUpcomingOnly: Story = { name: 'Nick · Insights · Pending (all upcoming)', render: profile(nick, 'insights', true, true, { initialPendingOpen: true }) };

// ---- Ken Barkley: On You Better You Bet ---------------------------------------------------
// The three real mentions (fixtures.appearances); the guest pick and its on-air clip are samples.

const ken = handicappers.find((h) => h.id === 'kenbarkley')!;
const showName = (ep: Episode) => showNameOf(handicappers, ep);
const kenProfile = (tab: 'bets' | 'insights' | 'show', clips: Appearance[] | null, withPick = false) => () => (
  <ProfileScreen
    handicapper={ken}
    ideas={withPick ? [...ideas, kenSample.idea] : [...ideas]}
    moments={withPick ? [...moments, kenSample.moment] : moments}
    episodes={[...episodes, ...showEpisodes]}
    videoAt={videoAtAny}
    showName={showName}
    appearances={clips}
    now={NOW}
    initialTab={tab}
    onBack={fn()}
    onFollow={fn()}
    onOpenIdea={fn()}
  />
);

export const ProfileKenTop: Story = { name: 'Ken (top of profile, no picks yet)', render: kenProfile('bets', appearances) };
export const ProfileKenOnTheShow: Story = { name: 'Ken · On the show (3 real mentions)', render: kenProfile('show', appearances) };
export const ProfileKenNoClips: Story = { name: 'Ken · On the show · empty', render: kenProfile('show', []) };
export const ProfileKenLoading: Story = { name: 'Ken · On the show · loading', render: kenProfile('show', null) };
export const ProfileKenGuestPick: Story = { name: 'Ken · Bets · guest pick said on YBYB (sample)', render: kenProfile('bets', [kenSample.appearance, ...appearances], true) };
export const ProfileKenGuestPickOnAir: Story = { name: 'Ken · On the show · on air (sample)', render: kenProfile('show', [kenSample.appearance, ...appearances], true) };
export const ProfileKenGuestPickRecord: Story = { name: 'Ken · Insights · record counts the guest pick (sample)', render: kenProfile('insights', [kenSample.appearance, ...appearances], true) };

// Cody with a sample graded record (46-45-1, invented): Insights shows it by league and bet type.
const cody = handicappers.find((h) => h.id === 'codybrown')!;
const codyRecord = (collapsed = true) => () => (
  <ProfileScreen handicapper={cody} ideas={sampleRecord(cody.id)} moments={moments} now={NOW} initialTab="insights" collapsed={collapsed} isFollowing onBack={fn()} onFollow={fn()} onOpenIdea={fn()} />
);
export const ProfileRecordTile: Story = { name: 'Cody · Insights · record by league & bet type (sample)', render: codyRecord() };
export const ProfileInsightsNoResults: Story = { name: 'Insights · no results yet', render: profile(handicappers.find((h) => h.id === 'cowherd')!, 'insights', false, false) };

const cowherd = handicappers.find((h) => h.id === 'cowherd')!;
export const ProfileCowherd: Story = { name: 'Colin Cowherd (top of profile, no picks yet)', render: profile(cowherd, 'bets', false, false) };

// Hot streak C on a profile: the streak card at the top of Insights (SAMPLE streaks).
const streakProfile = (id: string) => () => (
  <ProfileScreen handicapper={handicappers.find((x) => x.id === id)!} ideas={streakIdeas} moments={moments} now={NOW} initialTab="insights" collapsed isFollowing streakCard onBack={fn()} onFollow={fn()} onOpenIdea={fn()} />
);
export const ProfileStreakHot = { name: 'Hot streak · C profile card · hot (Nick W5, 8-2)', render: streakProfile('kostos') } satisfies Story;
export const ProfileStreakCold = { name: 'Hot streak · C profile card · cold (All In L4)', render: streakProfile('allin') } satisfies Story;
const streamProfile = (id: string, collapsed: boolean) => () => (
  <ProfileScreen handicapper={handicappers.find((x) => x.id === id)!} ideas={streakIdeas} moments={moments} now={NOW} initialTab="insights" collapsed={collapsed} isFollowing streakCard="stream" onBack={fn()} onFollow={fn()} onOpenIdea={fn()} />
);
export const ProfileStreamHot = { name: 'Hot streak · D profile · hot (Nick)', render: streamProfile('kostos', false) } satisfies Story;
export const ProfileStreamHotInsights = { name: 'Hot streak · D profile Insights · hot (Nick)', render: streamProfile('kostos', true) } satisfies Story;
export const ProfileStreamCold = { name: 'Hot streak · D profile Insights · cold (All In)', render: streamProfile('allin', true) } satisfies Story;
