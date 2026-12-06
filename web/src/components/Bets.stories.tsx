import type { Meta, StoryObj } from '@storybook/react-vite';
import Stack from '@mui/material/Stack';
import { fn } from 'storybook/test';
import { BetIdeaCard, BetRow, BookButton, LegMark, LinesList, MatchStatus, Matchup, ResultBadge, SportTag, TimestampLink } from './bet';
import { realConfirmed, realIdea, withGrades } from '../live/sampleData';
import { gradedSamples, ideaById, videoAt } from '../fixtures';
import { ideaTitle } from '../domain/derive';
import { Label, componentMeta, pad } from './componentMeta';
import { ParlayCard, ParlayPriceTable } from './parlay';
import { LegScoreContext } from './legScore';
import { PARLAY_LIVE_NOW, PARLAY_NOW, allInSix, codyMnf, codyMnfMoment, codyRbs, codyRbsMoment, codyTdsNone, codyTnfWon, codyTnfMoment, liveScores } from '../fixtures/parlays';

/** Bet pieces from `bet.tsx`: the idea card, lines by book, book buttons, rows. */
export default { title: 'Components/Bets', ...componentMeta } satisfies Meta;
type Story = StoryObj;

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

export const Lines: Story = { name: 'Lines by book', render: () => <LinesList idea={ideaById('i-ferguson')} /> };

export const BetRows: Story = {
  name: 'Bet row',
  render: () => <>{[ideaById('i-ravens'), ideaById('i-ferguson'), ideaById('i-teaser'), ...gradedSamples, ideaById('i-oregon-lean')].map((i) => <BetRow key={i.id} idea={i} />)}</>,
};

const ravens = ideaById('i-ravens');
const teaser = ideaById('i-teaser');
const noLink = ideaById('i-ferguson').lines.find((l) => l.link.depth === 'none');

export const BookButtons: Story = {
  name: 'Book button',
  render: () => (
    <>
      <Label first>Bet slip link (opens the slip with the bet in it)</Label>
      {pad(<Stack direction="row" spacing={1}>{ravens.lines.slice(0, 2).map((l) => <BookButton key={l.book} line={l} selection={ideaTitle(ravens)} />)}</Stack>)}
      <Label>Game link (opens the game; tap the line yourself)</Label>
      {pad(<Stack direction="row" spacing={1}><BookButton line={teaser.lines[0]} selection={ideaTitle(teaser)} /></Stack>)}
      <Label>Compact</Label>
      {pad(<Stack direction="row" spacing={1}>{ravens.lines.map((l) => <BookButton key={l.book} line={l} compact />)}</Stack>)}
      {noLink && (
        <>
          <Label>No link for this market</Label>
          {pad(<Stack direction="row" spacing={1}><BookButton line={noLink} /></Stack>)}
        </>
      )}
    </>
  ),
};

export const MatchStatuses: Story = {
  name: 'Match status (TheRundown)',
  render: () => (
    <>
      <Label first>Matched</Label>
      {pad(<MatchStatus idea={ravens} />)}
      <Label>Ambiguous market</Label>
      {pad(<MatchStatus idea={ideaById('i-tucker')} />)}
      <Label>Not on the board</Label>
      {pad(<MatchStatus idea={ideaById('i-oregon-lean')} />)}
    </>
  ),
};

export const Tags: Story = {
  name: 'Sport tag, matchup, timestamp',
  render: () => (
    <>
      <Label first>Sport tag</Label>
      {pad(
        <Stack direction="row" spacing={2}>
          <SportTag sport="NFL" label="Spread" />
          <SportTag sport="NCAAF" />
          <SportTag sport="MLB" label="Moneyline" />
        </Stack>,
      )}
      <Label>Matchup</Label>
      {pad(
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Matchup sport="NFL" away="BAL" home="ATL" />
          <Matchup sport="NFL" away="TB" home="DAL" size={28} />
        </Stack>,
      )}
      <Label>Timestamp link (jumps the video to when it was said)</Label>
      {pad(<TimestampLink t={5678} href={videoAt(5678)} />)}
    </>
  ),
};

// ---- sports art (the Storybook and the prototype only) ---------------------------------

/** Every mark a pick or a game can carry. MLB has no art in the set, so it stays text in both stories. */
const marks = () => (
  <>
    <Label>Matchup · NFL, college, NHL, and MLB (no art in the set)</Label>
    {pad(
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Matchup sport="NFL" away="TB" home="DAL" />
        <Matchup sport="NCAAF" away="UGA" home="BAMA" />
        <Matchup sport="NHL" away="VAN" home="EDM" />
        <Matchup sport="MLB" away="CLE" home="CWS" />
        <Matchup sport="NFL" away="TB" home="DAL" size={44} />
      </Stack>,
    )}
    <Label>Leg mark · a player prop (Jake Ferguson, TB @ DAL) and a spread on the same footprint</Label>
    {pad(
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <LegMark leg={ideaById('i-ferguson').legs[0]} />
        <LegMark leg={ideaById('i-ravens').legs[0]} />
        <LegMark leg={ideaById('i-ferguson').legs[0]} size={32} />
      </Stack>,
    )}
    <Label>In a row and on a card</Label>
    <BetRow idea={ideaById('i-ferguson')} onOpen={fn()} />
    <BetRow idea={ideaById('i-ravens')} onOpen={fn()} />
    <BetRow idea={ideaById('i-whitesox')} onOpen={fn()} />
    {pad(<BetIdeaCard idea={ideaById('i-ferguson')} onOpen={fn()} />)}
  </>
);

/** With sports art, as every story and the prototype show it: logos for teams, a headshot for a player prop. */
export const MarksWithArt: Story = { name: 'Team & player marks · with sports art', render: marks };
/** With the art off, as on the live app: abbreviation chips, and the matchup for a player prop. */
export const MarksText: Story = { name: 'Team & player marks · text (the live app)', parameters: { sportsArt: false }, render: marks };

// ---- real data (recorded Supabase snapshot, no network) ---------------------------------

/** Real ideas as friends see them: full team names, real TheRundown prices, real grades. */
export const RealBetIdeaCards: Story = {
  name: 'Bet idea card · real data',
  render: () => pad(<>{realConfirmed.map((i) => <BetIdeaCard key={i.id} idea={i} onOpen={fn()} />)}</>),
};

/** What the match chip says for each case — ambiguous ideas often carry no market at all. */
export const MarketLabels: Story = {
  name: 'Match chip · every case',
  render: () => {
    const base = ideaById('i-ravens');
    return pad(
      <Stack spacing={1.25}>
        <MatchStatus idea={{ ...base, match: { status: 'matched', market: 'Spread' } }} />
        <MatchStatus idea={{ ...base, match: { status: 'matched' } }} />
        <MatchStatus idea={{ ...base, match: { status: 'ambiguous', market: 'Player receiving yards' } }} />
        <MatchStatus idea={{ ...base, match: { status: 'ambiguous' } }} />
        <MatchStatus idea={{ ...base, match: { status: 'unmatched' } }} />
      </Stack>,
    );
  },
};

/** A real teaser: books store no combined price, so each leg's own price, with its grade. */
export const TeaserLegPrices: Story = { name: 'Lines · teaser, no combined price', render: () => <LinesList idea={withGrades(realIdea('6c4ad2f2'))} /> };
export const ParlayLegPrices: Story = { name: 'Lines · parlay, no combined price', render: () => <LinesList idea={withGrades(realIdea('ec26289a'))} /> };

export const Results: Story = {
  name: 'Result badge',
  render: () => pad(
    <Stack direction="row" spacing={1}>
      <ResultBadge result="won" />
      <ResultBadge result="lost" />
      <ResultBadge result="push" />
      <ResultBadge result="won" size="sm" />
    </Stack>,
  ),
};

export const RealBetRows: Story = { name: 'Bet row · real data, graded', render: () => <>{realConfirmed.map((i) => <BetRow key={i.id} idea={i} />)}</> };

// ---- parlays ------------------------------------------------------------------------

/**
 * The parlay card (`parlay.tsx`): one line, leg chips, "Show legs" opens the rail. Real
 * parlays; sample votes. In the feed it starts closed; on the Bet idea page, open.
 */
export const ParlayCards: Story = {
  name: 'Parlay card',
  render: () => pad(
    <>
      <Label first>Before kickoff · Cody’s bet link</Label>
      <ParlayCard idea={codyRbs} now={PARLAY_NOW} variant="feed" capper="Cody" moment={codyRbsMoment} onOpen={fn()} />
      <Label>Six legs, one won</Label>
      <ParlayCard idea={allInSix} now={PARLAY_NOW} variant="feed" capper="All In" onOpen={fn()} />
      <Label>Lost by 1 leg</Label>
      <ParlayCard idea={codyMnf} now={PARLAY_NOW} variant="feed" capper="Cody" moment={codyMnfMoment} onOpen={fn()} />
      <Label>All legs hit</Label>
      <ParlayCard idea={codyTnfWon} now={PARLAY_NOW} variant="feed" capper="Cody" moment={codyTnfMoment} onOpen={fn()} />
      <Label>No legs hit (sample results)</Label>
      <ParlayCard idea={codyTdsNone} now={PARLAY_NOW} variant="feed" capper="Cody" onOpen={fn()} />
    </>,
  ),
};

export const ParlayCardOpen: Story = {
  name: 'Parlay card · open (the leg rail)',
  render: () => pad(
    <>
      <Label first>Six legs, prices at the best book</Label>
      <ParlayCard idea={allInSix} now={PARLAY_NOW} variant="page" capper="All In" />
      <Label>Lost by 1 leg</Label>
      <ParlayCard idea={codyMnf} now={PARLAY_NOW} variant="page" capper="Cody" />
      <Label>Before kickoff</Label>
      <ParlayCard idea={codyRbs} now={PARLAY_NOW} variant="page" capper="Cody" moment={codyRbsMoment} />
    </>,
  ),
};

/** Sample live scores from the games feed: legs on a game in play pulse and show the score. */
export const ParlayCardLive: Story = {
  name: 'Parlay card · live (sample scores)',
  render: () => (
    <LegScoreContext.Provider value={(g) => liveScores[`${g.awayAbbr}@${g.homeAbbr}`] ?? null}>
      {pad(
        <>
          <ParlayCard idea={codyRbs} now={PARLAY_LIVE_NOW} variant="feed" capper="Cody" moment={codyRbsMoment} onOpen={fn()} />
          <ParlayCard idea={codyRbs} now={PARLAY_LIVE_NOW} variant="page" capper="Cody" moment={codyRbsMoment} />
        </>,
      )}
    </LegScoreContext.Provider>
  ),
};

export const ParlayPrices: Story = { name: 'Parlay · price per book, multiplied', render: () => <ParlayPriceTable idea={allInSix} /> };
