import { describe, expect, it } from 'vitest';
import { appCapperPath, capperCardView, capperFromProfile, capperImageAlt, capperShareDescription, capperShareTarget, capperShareTitle, fromCapperRpc, isSlug, ogCapperPath, shareCapperPath } from './capper';
import { handicappers } from '../fixtures';
import { sampleRecord } from '../fixtures/records';

const row = { slug: 'cowherd', name: 'Colin Cowherd', handle: 'ColinCowherd', hue: '#1E40AF', verified: true, tagline: 'Host · The Herd · Blazin’ 5 every Friday', calls: 5, won: 0, lost: 0, push: 0 };

describe('profile share cards', () => {
  it('reads share_capper: only known fields, bad rows are null', () => {
    expect(fromCapperRpc({ ...row, email: 'x@y.z', followers: 9 })).toEqual(row);
    expect(fromCapperRpc(null)).toBeNull();
    expect(fromCapperRpc({ ...row, slug: '../etc' })).toBeNull();
    expect(fromCapperRpc({ ...row, name: '' })).toBeNull();
    expect(fromCapperRpc({ ...row, won: -3, calls: 'lots' })).toMatchObject({ won: 0, calls: 0 });
  });

  it('slugs and paths', () => {
    expect(isSlug('codybrown')).toBe(true);
    expect(isSlug('Cody Brown')).toBe(false);
    expect(isSlug('a/b')).toBe(false);
    expect(shareCapperPath('cowherd')).toBe('/s/capper/cowherd');
    expect(ogCapperPath('cowherd')).toBe('/api/og/capper/cowherd');
    expect(appCapperPath('cowherd')).toBe('/#/capper/cowherd');
  });

  it('before anything is graded: dashes, never a made-up record', () => {
    const v = capperCardView(fromCapperRpc(row)!);
    expect([v.record, v.winPct, v.calls]).toEqual(['—', '—', '5']);
    expect(capperShareDescription(fromCapperRpc(row)!)).toBe('@ColinCowherd · No graded picks yet · 5 calls. Follow every call on ROAR.');
  });

  it('the app and the RPC count the same record (own + credited guest picks, no leans)', () => {
    const d = capperFromProfile(handicappers.find((h) => h.id === 'codybrown')!, sampleRecord('codybrown'));
    expect(d).toMatchObject({ won: 46, lost: 45, push: 1, calls: 96 });
    const v = capperCardView(d);
    expect([v.record, v.winPct, v.calls, v.initials]).toEqual(['46-45-1', '51%', '96', 'CB']);
    expect(capperShareTitle(d)).toBe('Cody Brown on ROAR');
    expect(capperShareDescription(d)).toBe('@CodyBrownBets · 46-45-1 (51% wins) · 96 calls. Follow every call on ROAR.');
    expect(capperImageAlt(d)).toContain('Record 46-45-1, 51% wins, 96 calls.');
  });

  it('the share sheet sends the crawler-readable link', () => {
    expect(capperShareTarget(fromCapperRpc(row)!, 'https://www.roarbet.app/').url).toBe('https://www.roarbet.app/s/capper/cowherd');
  });

  it('long names and taglines are cut to fit', () => {
    const v = capperCardView({ ...fromCapperRpc(row)!, name: 'Bartholomew Montgomery-Fitzwilliam III', tagline: 'x '.repeat(60) });
    expect(v.name.length).toBeLessThanOrEqual(28);
    expect(v.tagline.length).toBeLessThanOrEqual(52);
  });
});
