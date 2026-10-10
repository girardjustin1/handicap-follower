import { describe, expect, it } from 'vitest';
import type { Moment } from './types';
import { capperLink, combinedPrice, isParlay, isSameGame, legChip, legMarket, legState, legWhen, multiply, parlayHeadline, placeable, sameLine, tallyText, toAmerican, toDecimal } from './parlay';
import { PARLAY_LIVE_NOW, PARLAY_NOW, allInSix, codyMnf, codyMnfMoment, codyRbs, codyRbsMoment, liveScores } from '../fixtures/parlays';

const scoreOf = (g: { awayAbbr: string; homeAbbr: string }) => liveScores[`${g.awayAbbr}@${g.homeAbbr}`] ?? null;

describe('parlay odds', () => {
  it('converts American ⇄ decimal', () => {
    expect(toDecimal(-110)).toBeCloseTo(1.9091, 4);
    expect(toDecimal(150)).toBe(2.5);
    expect(toAmerican(2.5)).toBe(150);
    expect(toAmerican(1.5)).toBe(-200);
  });

  it('multiplies legs: two -110 legs are +264', () => {
    expect(multiply([-110, -110])).toBe(264);
  });

  it('All In’s six legs: the best book that prices every leg, flagged when lines moved', () => {
    const c = combinedPrice(allInSix)!;
    expect(c.legPrices).toHaveLength(6);
    expect(c.price).toBe(multiply(c.legPrices));
    expect(c.linesDiffer).toBe(true); // Saints +2.5 on the board, +3 on air
  });

  it('no combined price unless one book prices every leg', () => {
    expect(combinedPrice(codyRbs)).toBeNull();
    expect(combinedPrice(codyMnf)).toBeNull();
  });

  it('a ladder prop’s 20+ is the same line as over 19.5', () => {
    expect(sameLine(codyMnf.legs[2], 19.5)).toBe(true);
    expect(sameLine(allInSix.legs[0], 2.5)).toBe(false);
  });
});

describe('parlay legs', () => {
  it('parlays only; teasers and singles keep their own cards', () => {
    expect(isParlay(allInSix)).toBe(true);
    expect(isParlay({ ...allInSix, betType: 'teaser' })).toBe(false);
    expect(isSameGame(codyMnf.legs)).toBe(true);
    expect(isSameGame(allInSix.legs)).toBe(false);
  });

  it('says each leg in a few words', () => {
    expect(legChip('Saints +3')).toBe('Saints +3');
    expect(legChip('DeVonta Smith 5+ Receptions')).toBe('Smith 5+ rec');
    expect(legChip("D'Andre Swift or DeVonta Smith Anytime TD")).toBe('Swift/Smith TD');
    expect(legChip('Bhayshul Tuten Over 49.5 Rushing Yards (50+)')).toBe('Tuten o49.5 rush yds');
    expect(legChip('Kenneth Walker III To Score 2+ Touchdowns')).toBe('Walker 2+ TDs');
    expect(legChip('Jahmyr Gibbs to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half')).toBe('Gibbs 30+ rush & 10+ rec yds, each half');
    expect(legMarket('Jahmyr Gibbs to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half')).toBe('Rush & rec yds, each half');
    expect(legMarket('Commanders ML')).toBe('Moneyline');
    expect(legMarket('Under 51')).toBe('Total');
    expect(legMarket('Packers +3')).toBe('Spread');
    expect(legMarket('Luther Burden III 3+ Receptions')).toBe('Receptions');
    expect(parlayHeadline(codyMnf)).toBe('4-leg SGP: Smith 5+ rec · Burden 3+ rec · Hurts 20+ rush yds · Swift/Smith TD');
  });

  it('settles leg by leg, and reads a live game’s score', () => {
    expect(legState(allInSix.legs[4], PARLAY_NOW)).toBe('won');
    expect(legState(allInSix.legs[0], PARLAY_NOW)).toBe('upcoming');
    expect(legState(codyRbs.legs[0], PARLAY_LIVE_NOW, scoreOf(codyRbs.legs[0].game))).toBe('live');
    expect(legWhen(codyRbs.legs[0], PARLAY_LIVE_NOW, scoreOf(codyRbs.legs[0].game))).toBe('Q3 4:12 · DET 17–13 ARI');
    expect(legState(codyRbs.legs[0], PARLAY_LIVE_NOW, { kind: 'final', label: 'Final', score: 'DET 30–27 ARI' })).toBe('ruling');
  });

  it('says where the ticket stands', () => {
    expect(tallyText(allInSix, PARLAY_NOW)).toBe('1 won · 5 to play');
    expect(tallyText(codyMnf, PARLAY_NOW)).toBe('Lost by 1 leg · 3 of 4 hit');
    expect(tallyText({ ...codyMnf, result: 'won', legs: codyMnf.legs.map((l) => ({ ...l, result: 'won' as const })) }, PARLAY_NOW)).toBe('Won · All 4 legs hit');
    expect(tallyText({ ...codyMnf, legs: codyMnf.legs.map((l) => ({ ...l, result: 'lost' as const })) }, PARLAY_NOW)).toBe('No legs hit · 0 of 4');
    expect(tallyText(codyRbs, PARLAY_LIVE_NOW, scoreOf)).toBe('2 live · 1 to play');
    // Dead before it's graded: a leg lost while others still play.
    const dead = { ...allInSix, legs: allInSix.legs.map((l, k) => (k === 0 ? { ...l, result: 'lost' as const } : l)) };
    expect(tallyText(dead, PARLAY_NOW)).toBe('Leg 1 lost · 4 still to play');
  });

  it('can be placed as one ticket only before the first kickoff', () => {
    expect(placeable(codyRbs, PARLAY_NOW)).toBe(true);
    expect(placeable(allInSix, PARLAY_NOW)).toBe(false); // the Bucs leg was Thursday
  });
});

describe('the capper’s own bet link', () => {
  it('the posted link, and the book when the post names one', () => {
    expect(capperLink(codyMnfMoment)).toEqual({ url: 'https://bit.ly/MNFWk3', book: 'fanduel' });
    expect(capperLink(codyRbsMoment)).toEqual({ url: 'https://bit.ly/3RBLOT', book: null });
  });

  it('none for a transcript, or a post that only links to X', () => {
    expect(capperLink({ source: { kind: 'youtube', episodeId: 'e', t: 1 }, text: 'https://bit.ly/x' })).toBeNull();
    const x: Pick<Moment, 'source' | 'text'> = { source: { kind: 'x', url: 'https://x.com/a/status/1' }, text: 'See https://x.com/a/status/2' };
    expect(capperLink(x)).toBeNull();
  });
});
