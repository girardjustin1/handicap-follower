import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { Take } from '../domain/types';
import { BetIdeaScreen } from './BetIdeaScreen';
import { HandoffSheet } from '../prototype/overlays';
import { SaveContext } from '../components/save';
import { ideaTitle } from '../domain/derive';
import { LIVE_NOW, NOW, episode, feedIdFor, gameFeeds, handicappers, ideaById, momentById, takes, videoAt } from '../fixtures';
import { hurts150, hurts150Moment, phiJaxFeed } from '../fixtures/propTrack';
import type { GameFeed } from '../domain/game';
import { people, replyCount, screenMeta } from './storyData';
import { realEpisodeOf, realIdea, realMomentOf, withGrades } from '../live/sampleData';
import { videoAt as liveVideoAt } from '../live/bets';
import type { BetIdea, Episode, Moment } from '../domain/types';
import { LegScoreContext } from '../components/legScore';
import { PARLAY_LIVE_NOW, PARLAY_NOW, allInEpisode, allInMoment, allInSix, codyMnf, codyMnfMoment, codyRbs, codyRbsMoment, codyTdsMoment, codyTdsNone, codyTnfMoment, codyTnfWon, liveScores } from '../fixtures/parlays';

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
/** Ravens @ Falcons kicked off at 00:20 UTC on Oct 12: an hour in. */
const AFTER_KICKOFF = Date.parse('2026-10-12T01:20:00Z');
export const IdeaVotingClosed: Story = { name: 'Ravens +3.5 (kicked off · voting closed)', render: ideaStory('i-ravens', undefined, { now: AFTER_KICKOFF }) };
export const IdeaVotingClosedTailed: Story = { name: 'Ravens +3.5 (kicked off · you tailed)', render: ideaStory('i-ravens', 'tail', { mine: myRavensTake, now: AFTER_KICKOFF }) };
export const IdeaProp: Story = { name: 'Player prop', render: ideaStory('i-ferguson') };
export const IdeaTeaser: Story = { name: 'Teaser', render: ideaStory('i-teaser') };
export const IdeaAmbiguous: Story = { name: 'Ambiguous market', render: ideaStory('i-tucker') };
export const IdeaGuest: Story = { name: 'Guest pick', render: ideaStory('i-sea', 'fade') };
export const IdeaUnmatched: Story = { name: 'Not on the board', render: ideaStory('i-oregon-lean') };
/** A pick posted on X: "Posted on X" links to the post instead of a video timestamp. */
export const IdeaFromX: Story = { name: 'Posted on X', render: ideaStory('i-femi') };
/** A pick captured from Discord (ROAR Capture): "Posted in #nfl-picks" with the Discord mark, no link. */
export const IdeaFromDiscord: Story = { name: 'Posted in Discord', render: ideaStory('i-cody') };

/** A real idea from the recorded snapshot (real names, prices and grades), with no conversation yet. */
const realStory = (idea: BetIdea, ideaTakes: Take[] = []) => () => {
  const moment = realMomentOf(idea);
  const ep = realEpisodeOf(moment);
  return (
    <BetIdeaScreen
      idea={idea}
      moment={moment}
      author={handicappers.find((h) => h.id === idea.handicapperId)!}
      episode={ep}
      videoAt={ep ? (t) => liveVideoAt(ep, t) : undefined}
      takes={ideaTakes}
      people={people}
      now={NOW}
      onBack={fn()}
      onVote={fn()}
      onPostTake={fn()}
      onOpenGame={fn()}
      hasGame={() => true}
      onOpenTake={fn()}
    />
  );
};

export const IdeaRealSpread: Story = { name: 'Real · Eagles +6.5 (full team names, real prices)', render: realStory(realIdea('9feff9e2')) };
// The ideal case for showing the screen at its fullest: a real pick (the quote, the timestamp and
// the book prices are from the database) with a conversation going. The votes and the two takes
// are illustrative, like the social layer in the fixtures.
const eaglesIdeal = { ...realIdea('9feff9e2'), tails: 214, fades: 61, comments: 18 };
const eaglesTakes: Take[] = [
  { id: 't-ideal-sam', ideaId: eaglesIdeal.id, authorId: 'sam', action: 'tail', postedAt: '2026-10-08T13:02:00Z', text: 'Took +7.5 at BetMGM. A full point better than he said it.', reactions: { '🔥': 9, '💰': 4 } },
  { id: 't-ideal-dana', ideaId: eaglesIdeal.id, authorId: 'dana', action: 'fade', postedAt: '2026-10-08T13:20:00Z', text: 'London games get weird. Fading this one.', reactions: { '👀': 3 } },
];
export const IdeaRealIdeal: Story = { name: 'Ideal · Eagles +6.5 (real pick and prices, illustrative votes and takes)', render: realStory(eaglesIdeal, eaglesTakes) };
export const IdeaRealIdealTailed: Story = { name: 'Ideal · Eagles +6.5 · you tailed (the split shows)', render: realStory({ ...eaglesIdeal, myVote: 'tail' }, eaglesTakes) };
export const IdeaRealTeaser: Story = { name: 'Real · teaser, no combined price (graded lost)', render: realStory(withGrades(realIdea('6c4ad2f2'))) };
export const IdeaRealGraded: Story = { name: 'Real · Buccaneers +10 (won)', render: realStory(withGrades(realIdea('fc6458ab'))) };
export const IdeaAmbiguousNoMarket: Story = {
  name: 'Ambiguous, no market named',
  render: realStory({ ...realIdea('9924069f'), reasons: realIdea('9924069f').reasons }),
};

// ---- parlays ------------------------------------------------------------------------
// Real parlays (fixtures/parlays.ts): legs, games, prices, stated price and results from
// Supabase. Votes, comments and the live scores are sample data.

const parlayStory = (idea: BetIdea, moment: Moment, now: number, opts: { episode?: Episode; live?: boolean } = {}) => () => (
  <LegScoreContext.Provider value={opts.live ? (g) => liveScores[`${g.awayAbbr}@${g.homeAbbr}`] ?? null : null}>
    <BetIdeaScreen
      idea={idea}
      moment={moment}
      author={handicappers.find((h) => h.id === idea.handicapperId)!}
      episode={opts.episode}
      videoAt={opts.episode ? (t) => `${opts.episode!.videoUrl}&t=${t}s` : undefined}
      takes={[]}
      people={people}
      now={now}
      onBack={fn()}
      onVote={fn()}
      onPostTake={fn()}
      onOpenGame={fn()}
      hasGame={() => true}
      onOpenTake={fn()}
    />
  </LegScoreContext.Provider>
);

/** Cody's 3-leg running-back parlay, +19600, before kickoff: his FanDuel… bet link, no book prices yet. */
export const IdeaParlay: Story = { name: 'Parlay · 3 legs, +19600 (before kickoff)', render: parlayStory(codyRbs, codyRbsMoment, PARLAY_NOW) };
/** All In's six legs, one already won: each leg's price at each book, and the legs multiplied. */
export const IdeaParlayLong: Story = { name: 'Parlay · 6 legs, 1 won (prices per book)', render: parlayStory(allInSix, allInMoment, PARLAY_NOW, { episode: allInEpisode }) };
/** Sample live scores: two legs in play. */
export const IdeaParlayLive: Story = { name: 'Parlay · live (sample scores)', render: parlayStory(codyRbs, codyRbsMoment, PARLAY_LIVE_NOW, { live: true }) };
export const IdeaParlayMissedByOne: Story = { name: 'Parlay · lost by 1 leg (MNF SGP)', render: parlayStory(codyMnf, codyMnfMoment, PARLAY_NOW) };
export const IdeaParlayWon: Story = { name: 'Parlay · all legs hit (TNF SGP)', render: parlayStory(codyTnfWon, codyTnfMoment, PARLAY_NOW) };
export const IdeaParlayNoneHit: Story = { name: 'Parlay · no legs hit (sample results)', render: parlayStory(codyTdsNone, codyTdsMoment, PARLAY_NOW) };

// ---- Bet tracker: the bet's number over game time against its line (domain/race.ts) -------
// Real plays from saved games: TB @ DAL (Thu Oct 8, final) and PHI @ JAX (Sun Oct 11, saved at Q4 1:31).
// Bets marked SAMPLE are invented on those real plays to show each kind of bet.

const tbDal = gameFeeds['tb-dal-2026-10-08'];
/** The game as it stood after `n` plays (a live replay of a saved game). */
const upTo = (feed: GameFeed, n: number): GameFeed => ({ ...feed, plays: feed.plays.slice(0, n), status: 'STATUS_IN_PROGRESS', live: undefined });
const firstOf = (feed: GameFeed, q: number) => feed.plays.findIndex((p) => p.q === q);

const trackerStory = (idea: BetIdea, moment: Moment, feed: GameFeed) => () => (
  <BetIdeaScreen
    idea={idea}
    moment={moment}
    author={handicappers.find((h) => h.id === idea.handicapperId)!}
    episode={episode}
    videoAt={videoAt}
    takes={[]}
    people={people}
    now={Date.parse(feed.starts_at) + 4 * 3600_000}
    onBack={fn()}
    onVote={fn()}
    feed={feed}
  />
);
/** A SAMPLE bet on a real game: Nick's Ferguson call, re-pointed at another market. */
const sampleBet = (betType: BetIdea['betType'], selection: string, statedLine: number | null): BetIdea => {
  const base = ideaById('i-ferguson');
  return { ...base, id: `sample-${selection}`, betType, legs: [{ ...base.legs[0], selection, statedLine }], match: { status: 'matched' }, lines: [], result: 'pending', myVote: 'tail' };
};
const fergusonMoment = momentById(ideaById('i-ferguson').momentId);
const hurtsIdea = { ...hurts150, myVote: 'tail' as const };

export const TrackerPropLive: Story = { name: 'Tracker · Hurts 150+ pass yds · final, hit (real)', render: trackerStory(hurtsIdea, hurts150Moment, phiJaxFeed) };
export const TrackerPropHalf: Story = { name: 'Tracker · Hurts 150+ pass yds · halftime, behind (real)', render: trackerStory(hurtsIdea, hurts150Moment, upTo(phiJaxFeed, firstOf(phiJaxFeed, 3))) };
export const TrackerOverFinal: Story = { name: 'Tracker · Ferguson Over 27.5 rec yds · final, missed (real)', render: trackerStory(ideaById('i-ferguson'), fergusonMoment, tbDal) };
export const TrackerOverLive: Story = { name: 'Tracker · Ferguson Over 27.5 rec yds · live Q3 (real)', render: trackerStory(ideaById('i-ferguson'), fergusonMoment, upTo(tbDal, firstOf(tbDal, 4) - 1)) };
export const TrackerSpreadFinal: Story = { name: 'Tracker · Cowboys −8.5 · final, didn’t cover (real)', render: trackerStory(ideaById('i-dallas-lean'), momentById(ideaById('i-dallas-lean').momentId), tbDal) };
export const TrackerDogLive: Story = { name: 'Tracker · Buccaneers +10 · live Q3 (SAMPLE bet, real plays)', render: trackerStory(sampleBet('spread', 'Buccaneers +10', 10), fergusonMoment, upTo(tbDal, firstOf(tbDal, 4) - 1)) };
export const TrackerMoneyline: Story = { name: 'Tracker · Cowboys ML · final (SAMPLE bet, real plays)', render: trackerStory(sampleBet('moneyline', 'Cowboys ML', null), fergusonMoment, tbDal) };
export const TrackerTotalOver: Story = { name: 'Tracker · Over 44.5 · live Q4 (SAMPLE bet, real plays)', render: trackerStory(sampleBet('total', 'Over 44.5', 44.5), fergusonMoment, upTo(tbDal, firstOf(tbDal, 4) + 10)) };
export const TrackerTotalUnder: Story = { name: 'Tracker · Under 44.5 · final (SAMPLE bet, real plays)', render: trackerStory(sampleBet('total', 'Under 44.5', 44.5), fergusonMoment, tbDal) };
export const TrackerAnytimeTd: Story = { name: 'Tracker · Sean Tucker Anytime TD · final, no TD (real)', render: trackerStory(ideaById('i-tucker'), momentById(ideaById('i-tucker').momentId), tbDal) };
