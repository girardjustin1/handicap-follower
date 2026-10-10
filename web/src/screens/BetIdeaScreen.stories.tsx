import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { Take } from '../domain/types';
import { BetIdeaScreen } from './BetIdeaScreen';
import { HandoffSheet } from '../prototype/overlays';
import { SaveContext } from '../components/save';
import { ideaTitle } from '../domain/derive';
import { LIVE_NOW, NOW, episode, feedIdFor, handicappers, ideaById, momentById, takes, videoAt } from '../fixtures';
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
const realStory = (idea: BetIdea) => () => {
  const moment = realMomentOf(idea);
  const ep = realEpisodeOf(moment);
  return (
    <BetIdeaScreen
      idea={idea}
      moment={moment}
      author={handicappers.find((h) => h.id === idea.handicapperId)!}
      episode={ep}
      videoAt={ep ? (t) => liveVideoAt(ep, t) : undefined}
      takes={[]}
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
