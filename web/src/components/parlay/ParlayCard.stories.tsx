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
import { LiveChipsCard } from './LiveChipsCard';
import { RingCard } from './RingCard';
import { PARLAY_LIVE_NOW, PARLAY_NOW, PARLAY_SUNDAY_NOW, allInLive, allInEpisode, allInMoment, codyTdsMoment, codyTdsNone, codyTnfMoment, codyTnfWon, allInSix, codyMnf, codyMnfMoment, codyRbs, codyRbsLive, codyRbsMoment } from './fixtures';

/**
 * Three ways to show a parlay, for the owner to pick one. Exploration only: nothing in
 * the app uses these yet, and the live Feed and Bet idea screens are unchanged.
 * Parlays, legs, games, prices and results are real (Supabase, Oct 10); vote and comment
 * counts and the live progress are sample data.
 */
export default {
  title: 'Archive/Parlay card concepts (Oct 10)',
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
const WON: Case = { idea: codyTnfWon, moment: codyTnfMoment, now: PARLAY_NOW };
const NONE: Case = { idea: codyTdsNone, moment: codyTdsMoment, now: PARLAY_NOW };
const SIX_LIVE: Case = { idea: allInLive, moment: allInMoment, episode: allInEpisode, now: PARLAY_SUNDAY_NOW };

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

// ---- C2 · Live chips ---------------------------------------------------------------

/** C2 · Live chips: each chip has its team mark; live, it shows the leg's score or progress. "2 of 6 hit · 4 live". */
export const LiveChipsFeed: Story = { name: 'C2 · Live chips — feed (Cody, 3 legs, +19600)', render: feed(LiveChipsCard, RBS) };
export const LiveChipsBetIdea: Story = { name: 'C2 · Live chips — bet idea (All In, 6 legs)', render: page(LiveChipsCard, SIX) };
export const LiveChipsGraded: Story = { name: 'C2 · Live chips — graded, mixed results (MNF SGP)', render: feed(LiveChipsCard, MNF) };
export const LiveChipsLong: Story = { name: 'C2 · Live chips — 6 legs', render: feed(LiveChipsCard, SIX) };
export const LiveChipsLive: Story = { name: 'C2 · Live chips — live, 6 legs (sample scores)', render: feed(LiveChipsCard, SIX_LIVE) };
export const LiveChipsLiveProps: Story = { name: 'C2 · Live chips — live props (sample progress)', render: feed(LiveChipsCard, LIVE) };

// ---- C3 · Progress ring -------------------------------------------------------------

/** C3 · Progress ring: one arc per leg coloured by result, the count inside; summary and price beside it, chips under. */
export const RingFeed: Story = { name: 'C3 · Ring — feed (Cody, 3 legs, +19600)', render: feed(RingCard, RBS) };
export const RingBetIdea: Story = { name: 'C3 · Ring — bet idea (All In, 6 legs)', render: page(RingCard, SIX) };
export const RingGraded: Story = { name: 'C3 · Ring — graded, mixed results (MNF SGP)', render: feed(RingCard, MNF) };
export const RingLong: Story = { name: 'C3 · Ring — 6 legs', render: feed(RingCard, SIX) };
export const RingLive: Story = { name: 'C3 · Ring — live, 6 legs (sample scores)', render: feed(RingCard, SIX_LIVE) };
export const RingLiveProps: Story = { name: 'C3 · Ring — live props (sample progress)', render: feed(RingCard, LIVE) };


// ---- result states (C family) ----------------------------------------------------------

/** All legs hit: Cody's Steelers @ Browns SGP, +359 (real). */
export const SummaryAllHit: Story = { name: 'C · Summary — all legs hit (TNF SGP, won)', render: feed(SummaryCard, WON) };
/** No legs hit: Cody's six-leg 2+ TDs parlay with every leg lost (sample results on a real ticket). */
export const SummaryNoneHit: Story = { name: 'C · Summary — no legs hit (sample)', render: feed(SummaryCard, NONE) };
/** Missed by one: Cody's MNF SGP, 3 of 4 (real). */
export const SummaryMissedByOne: Story = { name: 'C · Summary — missed by one (MNF SGP)', render: feed(SummaryCard, MNF) };
export const SummaryAllHitOpen: Story = { name: 'C · Summary — all legs hit, bet idea', render: page(SummaryCard, WON) };
export const SummaryMissedByOneOpen: Story = { name: 'C · Summary — missed by one, bet idea', render: page(SummaryCard, MNF) };
export const LiveChipsAllHit: Story = { name: 'C2 · Live chips — all legs hit (TNF SGP, won)', render: feed(LiveChipsCard, WON) };
export const LiveChipsNoneHit: Story = { name: 'C2 · Live chips — no legs hit (sample)', render: feed(LiveChipsCard, NONE) };
export const LiveChipsMissedByOne: Story = { name: 'C2 · Live chips — missed by one (MNF SGP)', render: feed(LiveChipsCard, MNF) };
export const LiveChipsMissedByOneOpen: Story = { name: 'C2 · Live chips — missed by one, bet idea', render: page(LiveChipsCard, MNF) };
export const RingAllHit: Story = { name: 'C3 · Ring — all legs hit (TNF SGP, won)', render: feed(RingCard, WON) };
export const RingNoneHit: Story = { name: 'C3 · Ring — no legs hit (sample)', render: feed(RingCard, NONE) };
export const RingMissedByOne: Story = { name: 'C3 · Ring — missed by one (MNF SGP)', render: feed(RingCard, MNF) };
export const RingMissedByOneOpen: Story = { name: 'C3 · Ring — missed by one, bet idea', render: page(RingCard, MNF) };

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

const C_VARIANTS: [string, string, Card][] = [
  ['C · Summary + expand', 'One line + wrapping chips, tap to open', SummaryCard],
  ['C2 · Live chips', 'Team marks on chips; live chips show the score', LiveChipsCard],
  ['C3 · Progress ring', 'A ring of legs by result; chips under', RingCard],
];

/** C and its two variations next to each other: before kickoff, live (sample), and graded. */
export const CompareC: Story = {
  name: 'Compare C, C2, C3',
  parameters: { wide: true },
  render: () => (
    <Stack direction="row" spacing={3} sx={{ p: 3, bgcolor: 'background.subtle', alignItems: 'flex-start', width: 'max-content', minHeight: '100vh' }}>
      {C_VARIANTS.map(([title, sub, C]) => (
        <Box key={title} sx={{ width: 390, flexShrink: 0 }}>
          <Typography variant="h6">{title}</Typography>
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary', mb: 1.5 }}>{sub}</Typography>
          <Box sx={{ bgcolor: 'background.default', borderRadius: 3, overflow: 'hidden', border: 1, borderColor: 'divider' }}>
            {feed(C, RBS)()}
            {feed(C, SIX_LIVE)()}
            {feed(C, MNF)()}
            {feed(C, WON)()}
            {feed(C, NONE)()}
          </Box>
        </Box>
      ))}
    </Stack>
  ),
};
