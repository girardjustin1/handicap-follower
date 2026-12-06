import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ProfileScreen } from './ProfileScreen';
import { NOW, appearances, handicappers, ideas, kenSample, moments, showEpisodes } from '../fixtures';
import type { Appearance, Episode } from '../domain/types';
import { showNameOf } from '../domain/derive';
import { sampleRecord } from '../fixtures/records';
import type { RecordPick } from '../components/record';
import { episodes, femi, nick, screenMeta, videoAtAny, videoAtEp } from './storyData';
import { toPick } from '../live/records';
import henryRows from '../live/__fixtures__/record.hedginghenry.json';
import kostosRows from '../live/__fixtures__/record.kostos.json';
import { realConfirmed, realSample } from '../live/sampleData';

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
const codyRecord = (collapsed = true, initialRecordPick: RecordPick = null) => () => (
  <ProfileScreen handicapper={cody} ideas={sampleRecord(cody.id)} moments={moments} now={NOW} initialTab="insights" collapsed={collapsed} isFollowing onBack={fn()} onFollow={fn()} onOpenIdea={fn()} initialRecordPick={initialRecordPick} />
);
export const ProfileRecordTile: Story = { name: 'Cody · Insights · record by league & bet type (sample)', render: codyRecord() };
// Tap a row: the other section recounts for it alone. Tap again, or ✕, to clear.
export const ProfileRecordLeaguePicked: Story = { name: 'Cody · Insights · NFL picked → bet types in NFL (sample)', render: codyRecord(true, { dim: 'league', key: 'NFL' }) };
export const ProfileRecordTypePicked: Story = { name: 'Cody · Insights · Player prop picked → its leagues (sample)', render: codyRecord(true, { dim: 'type', key: 'player_prop' }) };
export const ProfileRecordTapToPick: Story = {
  name: 'Cody · Insights · tap NFL, then ✕ (interaction)',
  render: codyRecord(),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole('button', { name: /^NFL: 31 won, 31 lost/ }));
    await expect(await c.findByRole('region', { name: 'By bet type, NFL only' })).toBeInTheDocument();
    await expect(c.getByRole('button', { name: /^NFL: 31 won/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(c.getByRole('button', { name: /^Spread: 10 won, 6 lost/ })).toBeInTheDocument(); // NFL's spreads alone; all leagues are 14-8
    await userEvent.click(c.getByRole('button', { name: 'Show all, not just NFL' }));
    await expect(await c.findByRole('region', { name: 'By bet type' })).toBeInTheDocument();
    await expect(c.getByRole('button', { name: /^Spread: 14 won, 8 lost/ })).toBeInTheDocument();
  },
};
export const ProfileInsightsNoResults: Story = { name: 'Insights · no results yet', render: profile(handicappers.find((h) => h.id === 'cowherd')!, 'insights', false, false) };

const cowherd = handicappers.find((h) => h.id === 'cowherd')!;
export const ProfileCowherd: Story = { name: 'Colin Cowherd (top of profile, no picks yet)', render: profile(cowherd, 'bets', false, false) };

// A real record, not a sample: every published pick credited to Henry Ettinger, read from the
// capper_results view on Dec 6, 2026 (143 picks: 65 won, 61 lost, 3 push, 14 not graded yet) and
// run through the same mapper the app uses. Only the record is real here; the Bets list is left empty.
const henry = handicappers.find((h) => h.id === 'hedginghenry')!;
const henryRecord = (henryRows as Parameters<typeof toPick>[0][]).map(toPick);
export const ProfileRecordReal: Story = {
  name: 'Real · Henry Ettinger · record from the database (Dec 6)',
  render: () => (
    <ProfileScreen handicapper={henry} ideas={[]} recordIdeas={henryRecord} moments={[]} now={Date.parse('2026-12-06T21:00:00Z')} initialTab="insights" collapsed isFollowing onBack={fn()} onFollow={fn()} onOpenIdea={fn()} />
  ),
};

// Nick Kostos on real data only: his real follower count and 355 published picks from the database
// (Dec 6, 2026: 103 won, 208 lost, 5 push, 39 not graded yet), and the Bets list from the recorded
// snapshot of real picks. Nothing here is sample data.
const kostosReal = { ...nick, followers: 9, following: 0 };
const kostosRecord = (kostosRows as Parameters<typeof toPick>[0][]).map(toPick);
export const ProfileKostosReal: Story = {
  name: 'Real · Nick Kostos · profile from the database (Dec 6)',
  render: () => (
    <ProfileScreen handicapper={kostosReal} ideas={realConfirmed} recordIdeas={kostosRecord} moments={realSample.moments} episodes={realSample.episodes} videoAt={videoAtAny} now={Date.parse('2026-10-09T15:00:00Z')} initialTab="bets" isFollowing={false} onBack={fn()} onFollow={fn()} onOpenIdea={fn()} />
  ),
};
