import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../assets/sports/manifest.json';
import { playerHeadshot, teamLogo } from './art';
import { sportsArt } from './artFiles';
import { sportsArt as noArt } from './artFiles.none';

const dir = join(import.meta.dirname, '../assets/sports');
const onDisk = (function walk(d: string): string[] {
  return readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith('.webp') ? [join(d, f)] : []));
})(dir);
const art = sportsArt();

describe('sports art set', () => {
  it('the manifest lists exactly the pictures on disk, with their real sizes', () => {
    const listed = [...manifest.teams, ...manifest.players];
    expect(listed.map((x) => join(dir, x.file)).sort()).toEqual([...onDisk].sort());
    for (const x of listed) expect(statSync(join(dir, x.file)).size, x.file).toBe(x.bytes);
  });

  it('every listed picture resolves to a URL', () => {
    expect(art.teams).toHaveLength(manifest.teams.length);
    expect(art.players).toHaveLength(manifest.players.length);
    for (const x of [...art.teams, ...art.players]) expect(x.url, x.name).toBeTruthy();
  });

  it('stays small: no picture over 12 KB', () => {
    for (const x of [...manifest.teams, ...manifest.players]) expect(x.bytes, x.file).toBeLessThan(12 * 1024);
  });
});

describe('lookups', () => {
  it('finds a team by the app’s sport and abbreviation, in any case', () => {
    expect(teamLogo(art, 'NFL', 'DAL')?.name).toBe('Dallas Cowboys');
    expect(teamLogo(art, 'nfl', 'DAL')?.name).toBe('Dallas Cowboys');
    expect(teamLogo(art, 'NCAAF', 'BAMA')?.name).toBe('Alabama Crimson Tide');
  });

  it('has no art for a sport outside the library, a team outside the set, or no sport', () => {
    expect(teamLogo(art, 'MLB', 'CWS')).toBeUndefined();
    expect(teamLogo(art, 'NFL', 'XXX')).toBeUndefined();
    expect(teamLogo(art, undefined, 'DAL')).toBeUndefined();
  });

  it('shows a player only when their team is in the game', () => {
    expect(playerHeadshot(art, 'NFL', 'Jake Ferguson Over 27.5 Rec Yds', ['TB', 'DAL'])?.team).toBe('DAL');
    expect(playerHeadshot(art, 'NFL', 'Jake Ferguson Over 27.5 Rec Yds', ['KC', 'BUF'])).toBeUndefined();
  });

  it('tells two players with one name apart by the game, and never guesses', () => {
    const smiths = art.players.filter((p) => p.name === 'DeVonta Smith');
    expect(smiths.length).toBeGreaterThan(1);
    expect(playerHeadshot(art, 'NFL', 'DeVonta Smith 70+ Receiving Yards', ['PHI', 'JAX'])?.team).toBe('PHI');
    expect(playerHeadshot(art, 'NFL', 'DeVonta Smith 70+ Receiving Yards', ['KC', 'BUF'])).toBeUndefined();
  });

  it('shows nobody when a pick names two players', () => {
    expect(playerHeadshot(art, 'NFL', 'Jake Ferguson or Sean Tucker Anytime TD', ['TB', 'DAL'])).toBeUndefined();
  });

  it('with no art (the real app) every lookup is empty', () => {
    expect(teamLogo(null, 'NFL', 'DAL')).toBeUndefined();
    expect(playerHeadshot(null, 'NFL', 'Jake Ferguson Over 27.5 Rec Yds', ['TB', 'DAL'])).toBeUndefined();
    const none = noArt();
    expect(none.teams).toEqual([]);
    expect(none.players).toEqual([]);
    expect(teamLogo(none, 'NFL', 'DAL')).toBeUndefined();
  });

  it('the stand-in exists where vite.config.ts points real builds', () => {
    expect(existsSync(join(import.meta.dirname, 'artFiles.none.ts'))).toBe(true);
  });
});
