import type { ComponentType } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { fn } from 'storybook/test';
import { handicappers } from '../../fixtures';
import { shortName } from '../../domain/format';
import type { Episode, Handicapper, Moment } from '../../domain/types';
import type { ParlayIdea } from './model';
import { ParlayIdeaPage, ParlayPost, type CardProps } from './shared';
import { TicketCard } from './TicketCard';
import { StackedCard } from './StackedCard';
import { SummaryCard } from './SummaryCard';
import { PARLAY_LIVE_NOW, PARLAY_NOW, allInEpisode, allInMoment, allInSix, codyMnf, codyMnfMoment, codyRbs, codyRbsLive, codyRbsMoment } from './fixtures';

/**
 * Three ways to show a parlay, for the owner to pick one. Exploration only: nothing in
 * the app uses these yet, and the live Feed and Bet idea screens are unchanged.
 * Parlays, legs, games, prices and results are real (Supabase, Oct 10); vote and comment
 * counts and the live progress are sample data.
 */
export default {
  title: 'Explorations/Parlay card',
  parameters: { layout: 'fullscreen' },
  decorators: [(Story, { parameters }) => (parameters.wide ? <Story /> : <Box data-phone sx={{ width: 390, minHeight: '100vh', bgcolor: 'background.default' }}><Story /></Box>)],
} satisfies Meta;
type Story = StoryObj;

const capper = (id: string) => handicappers.find((h) => h.id === id)! as Handicapper;
type Card = ComponentType<CardProps>;

interface Case { idea: ParlayIdea; moment: Moment; episode?: Episode; now: number }
const RBS: Case = { idea: codyRbs, moment: codyRbsMoment, now: PARLAY_NOW };
const LIVE: Case = { idea: codyRbsLive, moment: codyRbsMoment, now: PARLAY_LIVE_NOW };
const SIX: Case = { idea: allInSix, moment: allInMoment, episode: allInEpisode, now: PARLAY_NOW };
const MNF: Case = { idea: codyMnf, moment: codyMnfMoment, now: PARLAY_NOW };

const feed = (C: Card, c: Case) => () => {
  const author = capper(c.idea.handicapperId);
  return (
    <ParlayPost moment={c.moment} author={author} episode={c.episode} now={c.now} idea={c.idea}>
      <C idea={c.idea} now={c.now} variant="feed" capper={shortName(author.name)} onOpen={fn()} onCta={fn()} />
    </ParlayPost>
  );
};

const page = (C: Card, c: Case) => () => {
  const author = capper(c.idea.handicapperId);
  return (
    <ParlayIdeaPage idea={c.idea} moment={c.moment} author={author} episode={c.episode} now={c.now}>
      <C idea={c.idea} now={c.now} variant="page" capper={shortName(author.name)} onCta={fn()} />
    </ParlayIdeaPage>
  );
};

// ---- A · Ticket -------------------------------------------------------------------

/** A · Ticket: header with the leg count and price, a perforation, a rail of hollow circles, a big CTA. */
export const TicketFeed: Story = { name: 'A · Ticket — feed (Cody, 3 legs, +19600)', render: feed(TicketCard, RBS) };
export const TicketBetIdea: Story = { name: 'A · Ticket — bet idea (All In, 6 legs)', render: page(TicketCard, SIX) };
export const TicketGraded: Story = { name: 'A · Ticket — graded, mixed results (MNF SGP)', render: feed(TicketCard, MNF) };
export const TicketLong: Story = { name: 'A · Ticket — 6 legs, collapsed', render: feed(TicketCard, SIX) };
export const TicketLive: Story = { name: 'A · Ticket — live (sample progress)', render: feed(TicketCard, LIVE) };

// ---- B · Stacked legs -------------------------------------------------------------

/** B · Stacked legs: joined rows with mini team marks and a status icon; the price in a pill. */
export const StackedFeed: Story = { name: 'B · Stacked — feed (Cody, 3 legs, +19600)', render: feed(StackedCard, RBS) };
export const StackedBetIdea: Story = { name: 'B · Stacked — bet idea (All In, 6 legs)', render: page(StackedCard, SIX) };
export const StackedGraded: Story = { name: 'B · Stacked — graded, mixed results (MNF SGP)', render: feed(StackedCard, MNF) };
export const StackedLong: Story = { name: 'B · Stacked — 6 legs, collapsed', render: feed(StackedCard, SIX) };
export const StackedLive: Story = { name: 'B · Stacked — live (sample progress)', render: feed(StackedCard, LIVE) };

// ---- C · Summary + expand ---------------------------------------------------------

/** C · Summary + expand: one line and wrapping leg chips; "Show legs" opens the list. */
export const SummaryFeed: Story = { name: 'C · Summary — feed (Cody, 3 legs, +19600)', render: feed(SummaryCard, RBS) };
export const SummaryBetIdea: Story = { name: 'C · Summary — bet idea (All In, 6 legs)', render: page(SummaryCard, SIX) };
export const SummaryGraded: Story = { name: 'C · Summary — graded, mixed results (MNF SGP)', render: feed(SummaryCard, MNF) };
export const SummaryLong: Story = { name: 'C · Summary — 6 legs, collapsed', render: feed(SummaryCard, SIX) };
export const SummaryLive: Story = { name: 'C · Summary — live (sample progress)', render: feed(SummaryCard, LIVE) };

// ---- side by side -----------------------------------------------------------------

const DIRECTIONS: [string, string, Card][] = [
  ['A · Ticket', 'Rail of circles, perforated header, big CTA', TicketCard],
  ['B · Stacked legs', 'Joined rows, team marks, status icons, price pill', StackedCard],
  ['C · Summary + expand', 'One line + wrapping chips, tap to open', SummaryCard],
];

/** The three directions next to each other: the 3-leg post, the 6-leg post collapsed, and the graded SGP. */
export const Compare: Story = {
  parameters: { wide: true },
  render: () => (
    <Stack direction="row" spacing={3} sx={{ p: 3, bgcolor: 'background.subtle', alignItems: 'flex-start', width: 'max-content', minHeight: '100vh' }}>
      {DIRECTIONS.map(([title, sub, C]) => (
        <Box key={title} sx={{ width: 390, flexShrink: 0 }}>
          <Typography variant="h6">{title}</Typography>
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mb: 1.5 }}>{sub}</Typography>
          <Box sx={{ bgcolor: 'background.default', borderRadius: 3, overflow: 'hidden', border: 1, borderColor: 'divider' }}>
            {feed(C, RBS)()}
            {feed(C, SIX)()}
            {feed(C, MNF)()}
          </Box>
        </Box>
      ))}
    </Stack>
  ),
};
