import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardView, clip, fmtKickoffET, fromIdea, fromRpc, imageAlt, isUuid, ogIdeaPath, shareDescription, shareIdeaPath, shareIdeaUrl, shareTarget, shareTitle, shareable } from './card';
import { handicappers, ideaById } from '../fixtures';

const ID = 'cbbcab2c-8c5e-47b4-b116-6481ca8b00f2';

/** A row as public.share_card returns it (recorded from the live RPC, Cody Brown's Bowers call). */
const rpcRow = {
  id: ID,
  legs: [{ away: 'Las Vegas Raiders', home: 'New England Patriots', sport: 'NFL', result: 'pending', away_abbr: 'LV', home_abbr: 'NE', selection: 'Brock Bowers Most Receiving Yards (game leader)', starts_at: '2026-10-11T17:00:00+00:00', stated_line: null }],
  guest: null,
  lines: [],
  result: 'pending',
  bet_type: 'player_prop',
  guest_name: null,
  attribution: 'own',
  handicapper: { hue: '#003A70', name: 'Cody Brown', slug: 'codybrown', handle: 'CodyBrownBets', verified: true },
  stated_price: 115,
  teaser_points: null,
};

const parlayRow = {
  ...rpcRow,
  id: '8bdfff45-df7b-44ec-a6a9-a5e254b1e340',
  bet_type: 'parlay',
  stated_price: 224,
  legs: [
    'Bhayshul Tuten Over 49.5 Rushing Yards (50+)',
    'Jahmyr Gibbs to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half',
    'Parker Washington Over 3.5 Receptions (4+)',
    'Saints +3',
    'Commanders ML',
    'Under 51',
  ].map((selection, k) => ({ ...rpcRow.legs[0], selection, away_abbr: k < 3 ? 'PHI' : 'NO', home_abbr: k < 3 ? 'JAX' : 'ATL', starts_at: k < 3 ? '2026-10-11T13:30:00+00:00' : '2026-10-11T17:00:00+00:00', result: k === 0 ? 'won' : 'pending' })),
};

describe('share links', () => {
  it('builds the share, image and app paths from the idea id', () => {
    expect(shareIdeaPath(ID)).toBe(`/s/idea/${ID}`);
    expect(ogIdeaPath(ID)).toBe(`/api/og/idea/${ID}`);
    expect(shareIdeaUrl('https://www.roarbet.app/', ID)).toBe(`https://www.roarbet.app/s/idea/${ID}`);
    expect(shareIdeaPath('a/b?c')).toBe('/s/idea/a%2Fb%3Fc');
  });

  it('only UUIDs count as ids', () => {
    expect(isUuid(ID)).toBe(true);
    expect(isUuid('i-ravens')).toBe(false);
    expect(isUuid(`${ID}"><script>`)).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});

describe('share title and words', () => {
  it('a single bet: "Name: selection +price · ROAR"', () => {
    const card = fromRpc(rpcRow)!;
    expect(shareTitle(card)).toBe('Cody Brown: Brock Bowers Most Receiving Yards (game leader) +115 · ROAR');
    expect(shareDescription(card)).toBe('Cody Brown (@CodyBrownBets) · LV @ NE · Sun, Oct 11 · 1:00 PM ET. Tail or fade? Make your call.');
    expect(imageAlt(card)).toContain('Brock Bowers Most Receiving Yards (game leader) at +115');
  });

  it('the share sheet gets the /s/ link and the same title', () => {
    const t = shareTarget(fromRpc(rpcRow)!, 'https://www.roarbet.app');
    expect(t.url).toBe(`https://www.roarbet.app/s/idea/${ID}`);
    expect(t.title).toBe('Cody Brown: Brock Bowers Most Receiving Yards (game leader) +115 · ROAR');
    expect(t.text).toBe('Cody Brown: Brock Bowers Most Receiving Yards (game leader) +115. Tail or fade? Make your call.');
  });

  it('a parlay: "N-leg parlay · +price", 4 short legs and "+N more"', () => {
    const v = cardView(fromRpc(parlayRow)!);
    expect(v.headline).toBe('6-leg parlay · +224');
    expect(v.legs.map((l) => l.text)).toEqual([
      // As said when it fits; the app's chip wording when it doesn't.
      'Bhayshul Tuten Over 49.5 Rushing Yards (50+)',
      'Gibbs 30+ rush & 10+ rec yds, each half',
      'Parker Washington Over 3.5 Receptions (4+)',
      'Saints +3',
    ]);
    expect(v.legs[0].result).toBe('won');
    expect(v.more).toBe('+2 more');
    expect(v.gameLine).toBe('2 games · first Sun, Oct 11 · 9:30 AM ET');
    expect(v.price).toEqual({ text: '+224', label: 'As called' });
    expect(shareTitle(fromRpc(parlayRow)!)).toBe('Cody Brown: 6-leg parlay +224 · ROAR');
  });

  it('a same-game parlay is an SGP, like the app’s card', () => {
    const sgp = { ...parlayRow, legs: parlayRow.legs.slice(0, 3) };
    expect(cardView(fromRpc(sgp)!).headline).toBe('3-leg SGP · +224');
    expect(cardView(fromRpc(sgp)!).gameLine).toBe('PHI @ JAX · Sun, Oct 11 · 9:30 AM ET');
  });

  it('no stated price: leads with the best book now; both known: shows both', () => {
    const lines = [{ book: 'draftkings', line: null, price: -120 }, { book: 'fanduel', line: null, price: 105 }];
    const best = cardView(fromRpc({ ...rpcRow, stated_price: null, lines })!);
    expect(best.price).toEqual({ text: '+105', label: 'Best now · FanDuel' });
    expect(best.altPrice).toBeNull();
    const both = cardView(fromRpc({ ...rpcRow, lines })!);
    expect(both.price?.text).toBe('+115');
    expect(both.altPrice).toBe('Best now +105 · FanDuel');
    expect(cardView(fromRpc({ ...rpcRow, stated_price: null })!).price).toBeNull();
  });

  it('graded bets get a status chip; void counts as a push', () => {
    expect(cardView(fromRpc({ ...rpcRow, result: 'won' })!).status).toBe('WON');
    expect(cardView(fromRpc({ ...rpcRow, result: 'lost' })!).status).toBe('LOST');
    expect(cardView(fromRpc({ ...rpcRow, result: 'void' })!).status).toBe('PUSH');
    expect(cardView(fromRpc(rpcRow)!).status).toBeNull();
  });

  it('a guest pick: the guest’s profile when they have one, else their name', () => {
    const nick = { slug: 'kostos', name: 'Nick Kostos', handle: 'TheKostos', hue: '#2F4BFF' };
    const withProfile = fromRpc({ ...rpcRow, attribution: 'guest', guest_name: 'Ken Barkley', handicapper: nick, guest: { slug: 'kenbarkley', name: 'Ken Barkley', handle: 'LockyLockerson', hue: '#1F6F5C' } })!;
    expect(withProfile.who.slug).toBe('kenbarkley');
    expect(cardView(withProfile).context).toBe('On Nick Kostos’s show');
    expect(shareTitle(withProfile)).toMatch(/^Ken Barkley: /);
    const nameOnly = fromRpc({ ...rpcRow, attribution: 'guest', guest_name: 'Brad Evans', handicapper: nick })!;
    expect(nameOnly.who.slug).toBe('kostos');
    expect(cardView(nameOnly).kicker).toBe('NFL · Player prop · Guest pick · Brad Evans');
    expect(shareTitle(nameOnly)).toMatch(/^Brad Evans: /);
    expect(shareDescription(nameOnly)).toMatch(/^Brad Evans on Nick Kostos’s show \(@TheKostos\)/);
  });

  it('long text is cut at a word with an ellipsis', () => {
    const long = 'Jahmyr Gibbs to Record 30+ Rushing Yards and 10+ Receiving Yards in Each Half, plus an Anytime Touchdown in the Second Half';
    const v = cardView(fromRpc({ ...rpcRow, legs: [{ ...rpcRow.legs[0], selection: long }] })!);
    expect(v.headline.length).toBeLessThanOrEqual(90);
    expect(v.headline.endsWith('…')).toBe(true);
    expect(clip('short', 10)).toBe('short');
  });

  it('kickoff in Eastern time', () => {
    expect(fmtKickoffET('2026-10-12T00:20:00Z')).toBe('Sun, Oct 11 · 8:20 PM ET');
    expect(fmtKickoffET('nope')).toBe('');
  });
});

describe('fromRpc reads only public fields', () => {
  it('ignores anything else in the row, and never carries tail/fade counts', () => {
    const card = fromRpc({ ...rpcRow, tails: 40, fades: 2, comments: 9, review_status: 'confirmed', moment_text: 'secret' })!;
    const json = JSON.stringify(card);
    for (const leak of ['tails', 'fades', 'comments', 'review_status', 'moment', 'secret']) expect(json).not.toContain(leak);
    expect(Object.keys(card).sort()).toEqual(['attribution', 'betType', 'guestName', 'host', 'id', 'legs', 'lines', 'result', 'statedPrice', 'teaserPoints', 'who']);
  });

  it('null for nothing, a non-UUID id, or a bet without legs', () => {
    expect(fromRpc(null)).toBeNull();
    expect(fromRpc({ ...rpcRow, id: 'i-ravens' })).toBeNull();
    expect(fromRpc({ ...rpcRow, legs: [] })).toBeNull();
    expect(fromRpc({ ...rpcRow, handicapper: null })).toBeNull();
  });
});

describe('fromIdea (the app side) agrees with the RPC side', () => {
  it('a fixture bet gets the same kind of title', () => {
    const nick = handicappers.find((h) => h.id === 'kostos')!;
    const card = fromIdea(ideaById('i-ravens'), nick);
    expect(shareTitle(card)).toMatch(/^Nick Kostos: Ravens \+3\.5/);
    expect(shareTitle(card)).toMatch(/ · ROAR$/);
  });

  it('bets still in review are not shareable', () => {
    expect(shareable(ideaById('i-ravens'))).toBe(true);
    expect(shareable({ ...ideaById('i-ravens'), reviewStatus: 'needs_review' } as never)).toBe(false);
  });
});

describe('public.share_card (migration) returns public fields only', () => {
  const sql = readFileSync(path.resolve(import.meta.dirname, '../../../supabase/migrations/20261011000000_share_card.sql'), 'utf8');
  const body = sql.slice(sql.indexOf('create function share.card'), sql.indexOf('$$;'));
  const keys = [...body.matchAll(/'([a-z_]+)',\s/g)].map((m) => m[1]);

  it('builds exactly these keys', () => {
    expect([...new Set(keys)].sort()).toEqual([
      'attribution', 'away', 'away_abbr', 'bet_type', 'book', 'guest', 'guest_name', 'handicapper', 'handle', 'home', 'home_abbr', 'hue', 'id',
      'legs', 'line', 'lines', 'name', 'price', 'result', 'selection', 'slug', 'sport', 'stated_line', 'stated_price', 'starts_at', 'teaser_points', 'verified',
    ].sort());
  });

  it('reads no user data, and answers only for confirmed ideas', () => {
    for (const table of ['takes', 'replies', 'reactions', 'profiles', 'follows', 'notifications', 'saves', 'moments', 'review_log']) expect(body).not.toMatch(new RegExp(`public\\.${table}\\b`));
    for (const col of ['tails', 'fades', 'comments', 'link_url', 'text']) expect(body).not.toMatch(new RegExp(`\\.${col}\\b`));
    expect(body).toMatch(/where i\.id = p_idea and i\.review_status = 'confirmed'/);
  });

  it('revoke-then-grant: anon may execute it, nothing else', () => {
    expect(sql).toMatch(/revoke all on function share\.card\(uuid\) from public, anon, authenticated;\s*grant execute on function share\.card\(uuid\) to anon, authenticated;/);
    expect(sql).toMatch(/revoke all on function public\.share_card\(uuid\) from public, anon, authenticated;\s*grant execute on function public\.share_card\(uuid\) to anon, authenticated;/);
    expect(sql).toMatch(/security definer set search_path = ''/);
    expect(sql).toMatch(/public\.share_card[\s\S]*security invoker/);
  });
});
