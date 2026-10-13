import { describe, expect, it } from 'vitest';
import { combinedPrice, sameLine, inferMarket, legState, multiply, pickedSide, tallyText, toAmerican, toDecimal } from './model';
import { PARLAY_LIVE_NOW, PARLAY_NOW, allInSix, codyMnf, codyRbs, codyRbsLive } from './fixtures';

describe('parlay odds (exploration)', () => {
  it('converts American ⇄ decimal', () => {
    expect(toDecimal(-110)).toBeCloseTo(1.9091, 4);
    expect(toDecimal(150)).toBe(2.5);
    expect(toAmerican(2.5)).toBe(150);
    expect(toAmerican(1.5)).toBe(-200);
  });

  it('multiplies legs: two -110 legs are +264', () => {
    expect(multiply([-110, -110])).toBe(264);
  });

  it('All In’s six legs: the best book that prices every leg', () => {
    const c = combinedPrice(allInSix)!;
    expect(c).not.toBeNull();
    expect(c.legPrices).toHaveLength(6);
    expect(c.price).toBe(multiply(c.legPrices));
    expect(c.linesDiffer).toBe(true); // Saints +2.5 on the board, +3 on air
  });

  it('a prop’s 20+ is the same line as over 19.5', () => {
    expect(sameLine(codyMnf.legs[2], 19.5)).toBe(true);
    expect(sameLine(allInSix.legs[0], 2.5)).toBe(false);
  });

  it('no combined price unless every leg is priced at one book', () => {
    expect(combinedPrice(codyRbs)).toBeNull();
    expect(combinedPrice(codyMnf)).toBeNull();
  });
});

describe('parlay legs (exploration)', () => {
  it('reads the market and side from the selection', () => {
    expect(inferMarket('Commanders ML')).toBe('Moneyline');
    expect(inferMarket('Under 51')).toBe('Total');
    expect(inferMarket('Saints +3')).toBe('Spread');
    expect(inferMarket('DeVonta Smith 5+ Receptions')).toBe('Receptions');
    expect(pickedSide(allInSix.legs[0])).toBe('home');
    expect(pickedSide(allInSix.legs[4])).toBe('away');
    expect(pickedSide(allInSix.legs[5])).toBeNull();
  });

  it('settles leg by leg', () => {
    expect(legState(allInSix.legs[4], PARLAY_NOW)).toBe('won');
    expect(legState(allInSix.legs[0], PARLAY_NOW)).toBe('upcoming');
    expect(tallyText(allInSix, PARLAY_NOW)).toBe('1 won · 5 to play');
    expect(tallyText(codyMnf, PARLAY_NOW)).toBe('Lost by 1 leg · 3 of 4 hit');
    expect(tallyText(codyRbsLive, PARLAY_LIVE_NOW)).toBe('2 live · 1 to play');
  });
});
