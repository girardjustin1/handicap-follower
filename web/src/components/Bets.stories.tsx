import type { Meta, StoryObj } from '@storybook/react-vite';
import Stack from '@mui/material/Stack';
import { fn } from 'storybook/test';
import { BetIdeaCard, BetRow, BookButton, LinesList, MatchStatus, Matchup, ResultBadge, SportTag, TimestampLink } from './bet';
import { realConfirmed, realIdea, withGrades } from '../live/sampleData';
import { gradedSamples, ideaById, videoAt } from '../fixtures';
import { ideaTitle } from '../domain/derive';
import { Label, componentMeta, pad } from './componentMeta';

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
          <Matchup away="BAL" home="ATL" />
          <Matchup away="TB" home="DAL" size={28} />
        </Stack>,
      )}
      <Label>Timestamp link (jumps the video to when it was said)</Label>
      {pad(<TimestampLink t={5678} href={videoAt(5678)} />)}
    </>
  ),
};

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
