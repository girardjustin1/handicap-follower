import type { Meta, StoryObj } from '@storybook/react-vite';
import Stack from '@mui/material/Stack';
import { fn } from 'storybook/test';
import { PlayRow, PropMeter, QuarterTable, Scoreboard, SpreadChart, StatusBadge, TrackedBet } from './game';
import { firstPlayOf, gameFeeds, handicappers, ideas, momentById } from '../fixtures';
import { isOnGame, spreadFor, stateAt, trackIdea, type TrackStatus } from '../domain/game';
import { ideaTitle } from '../domain/derive';
import { Label, componentMeta, pad } from './componentMeta';

/**
 * Game pieces from `game.tsx`, fed by the REAL TheRundown games in
 * `fixtures/games` (score, plays, spread history). Book prices are sample.
 */
export default { title: 'Components/Game', ...componentMeta } satisfies Meta;
type Story = StoryObj;

const tbDal = gameFeeds['tb-dal-2026-10-08'];
const balAtl = gameFeeds['bal-atl-2026-10-11'];
const midQ3 = firstPlayOf(tbDal, 3) + 6;
const pre = stateAt(balAtl);
const live = stateAt(tbDal, midQ3);
const final = stateAt(tbDal);
const nick = handicappers[0];
const onTbDal = ideas.filter((i) => i.legs.some((l) => isOnGame(l, tbDal)));

export const Scoreboards: Story = {
  name: 'Scoreboard · pre-game, live, final',
  render: () => (
    <>
      <Label first>Pre-game · BAL @ ATL</Label>
      <Scoreboard feed={balAtl} g={pre} />
      <Label>Live · TB @ DAL, 3rd quarter (replaying)</Label>
      <Scoreboard feed={tbDal} g={live} replay={{ playing: true, onToggle: fn() }} />
      <Label>Final · TB @ DAL</Label>
      <Scoreboard feed={tbDal} g={final} />
    </>
  ),
};

/** The same scoreboards with the sports art off, as on the live app: abbreviation marks. */
export const ScoreboardsText: Story = { ...Scoreboards, name: 'Scoreboard · text marks (the live app)', parameters: { sportsArt: false } };

export const Spread: Story = {
  name: 'Spread chart',
  render: () => {
    const s = spreadFor(tbDal, 'home');
    const picks = onTbDal
      .filter((i) => i.betType === 'spread' || i.betType === 'teaser')
      // One dot per moment, like the Game screen.
      .filter((i, n, all) => all.findIndex((x) => x.momentId === i.momentId) === n)
      .map((i) => ({ t: Date.parse(momentById(i.momentId).postedAt), who: nick.name.split(' ')[0], label: ideaTitle(i) }));
    return <SpreadChart points={s.points} end={Date.parse(tbDal.starts_at)} endLabel="Closed at" picks={picks} team={tbDal.home.name} book="DraftKings" />;
  },
};

export const Tracked: Story = {
  name: 'Tracked bet · live and final',
  render: () => (
    <>
      <Label first>Live (3rd quarter)</Label>
      {onTbDal.map((i) => <TrackedBet key={i.id} idea={i} author={nick} legs={trackIdea(i, tbDal, live)} mine={i.myVote === 'tail'} onOpen={fn()} />)}
      <Label>Final (graded)</Label>
      {onTbDal.map((i) => <TrackedBet key={i.id} idea={i} author={nick} legs={trackIdea(i, tbDal, final)} mine={i.myVote === 'tail'} onOpen={fn()} />)}
    </>
  ),
};

const STATUSES: TrackStatus[] = ['pending', 'ahead', 'behind', 'won', 'lost', 'push'];

export const Statuses: Story = {
  name: 'Status badge',
  render: () => pad(<Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', rowGap: 1 }}>{STATUSES.map((s) => <StatusBadge key={s} status={s} />)}</Stack>),
};

export const PropMeters: Story = {
  name: 'Prop meter',
  render: () => (
    <>
      <Label first>On track · 19 of 27.5</Label>
      {pad(<PropMeter value={19} target={27.5} status="ahead" />)}
      <Label>Won · 41 of 27.5</Label>
      {pad(<PropMeter value={41} target={27.5} status="won" />)}
      <Label>Lost · 12 of 27.5</Label>
      {pad(<PropMeter value={12} target={27.5} status="lost" />)}
      {/* DET @ ARI, Sun Oct 11, Q2 12:22 — real values from the play-by-play. */}
      <Label>Michael Wilson 5+ receptions · 1 of 5</Label>
      {pad(<PropMeter value={1} target={5} status="behind" />)}
      <Label>Sam LaPorta 40+ rec yds · 12 of 40</Label>
      {pad(<PropMeter value={12} target={40} status="behind" />)}
      <Label>Jacoby Brissett 225+ pass yds · 58 of 225</Label>
      {pad(<PropMeter value={58} target={225} status="behind" />)}
      <Label>Tyler Allgeier Over 25.5 rush yds · 0</Label>
      {pad(<PropMeter value={0} target={25.5} status="behind" />)}
    </>
  ),
};

export const Quarters: Story = {
  name: 'Score by quarter',
  render: () => (
    <>
      <Label first>Live</Label>
      <QuarterTable feed={tbDal} g={live} />
      <Label>Final</Label>
      <QuarterTable feed={tbDal} g={final} />
    </>
  ),
};

export const Plays: Story = {
  name: 'Play row',
  render: () => {
    const scoring = final.plays.filter((p) => p.scoring).slice(0, 2);
    const plain = final.plays.filter((p) => !p.scoring).slice(10, 12);
    return (
      <>
        <Label first>Just happened (live)</Label>
        <PlayRow play={plain[0]} fresh />
        <Label>Scoring plays</Label>
        {scoring.map((p) => <PlayRow key={p.seq} play={p} />)}
        <Label>Other plays</Label>
        {plain.map((p) => <PlayRow key={p.seq} play={p} />)}
      </>
    );
  },
};
