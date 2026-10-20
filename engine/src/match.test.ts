/**
 * Pricing a bet at the books: the right participant, the right side of the number.
 * Fixtures are shaped like TheRundown v2 markets (participants with id/name, lines
 * with string values, prices keyed by affiliate id).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BOOKS, bookLink, firstGameWith, lineForBook, pickLine, priceBooks, resolveByPlayer, selectedTeam, teamFromSelection, teamsFromSelection, type Market, type Participant, type Team } from './match.ts';

const DK = BOOKS.draftkings;
const FD = BOOKS.fanduel;
const MGM = BOOKS.betmgm;
const CZR = BOOKS.caesars;

const price = (p: number, main = false, at = '2026-10-04T16:00:00Z') => ({ price: p, is_main_line: main, updated_at: at });

const teams: Team[] = [
  { team_id: 90, name: 'Los Angeles', mascot: 'Rams', abbreviation: 'LAR', is_away: true, is_home: false },
  { team_id: 79, name: 'Philadelphia', mascot: 'Eagles', abbreviation: 'PHI', is_away: false, is_home: true },
];

// LAR @ PHI: the Eagles' main line is +3.5; +3 is an alternate (and so is -3).
const eagles: Participant = {
  id: 79,
  name: 'Philadelphia Eagles',
  lines: [
    { value: '+3.5', prices: { [DK]: price(-105, true), [FD]: price(-110, true), [CZR]: price(-105) } },
    { value: '+3', prices: { [DK]: price(-125), [FD]: price(-130), [CZR]: price(-120, false, '2026-10-04T16:58:00Z') } },
    { value: '-3', prices: { [MGM]: price(230) } },
    { value: '+2.5', prices: { [CZR]: price(-140, false, '2026-10-04T16:59:00Z') } },
  ],
};
const rams: Participant = {
  id: 90,
  name: 'Los Angeles Rams',
  lines: [
    { value: '-3', prices: { [DK]: price(-112, true), [FD]: price(-115, true), [MGM]: price(-110, true) } },
    { value: '+3', prices: { [DK]: price(-400) } },
  ],
};
const spread: Market = { market_id: 2, name: 'Point Spread', participants: [rams, eagles] };

describe('lineForBook — spreads', () => {
  it('never prices "Eagles -3" at the Eagles +3 (the absolute-value bug)', () => {
    const hit = lineForBook(eagles, DK, -3, false, null)!;
    assert.notEqual(hit.line.value, '+3', 'priced the other side of the number');
    // DK has no Eagles -3, so it falls back to the Eagles' main line, and says so.
    assert.equal(hit.source, 'main');
    assert.equal(hit.line.value, '+3.5');
    assert.equal(hit.line.prices[DK].is_main_line, true);
  });

  it('matches the signed stated line when the book offers it', () => {
    const hit = lineForBook(eagles, MGM, -3, false, null)!;
    assert.equal(hit.line.value, '-3');
    assert.equal(hit.source, 'stated');
    const plus = lineForBook(eagles, DK, 3, false, null)!;
    assert.equal(plus.line.value, '+3');
    assert.equal(plus.source, 'stated');
  });

  it("Rams +3 at a book that only has the Rams' -3 main: main line, flagged as such", () => {
    const hit = lineForBook(rams, FD, 3, false, null)!;
    assert.equal(hit.line.value, '-3');
    assert.equal(hit.source, 'main');
  });

  it('a book with no main flag uses the line nearest the other books\' main, not the newest alternate', () => {
    // Caesars flags nothing; its newest lines are the +2.5 and +3 alternates.
    const hit = lineForBook(eagles, CZR, null, false, null)!;
    assert.equal(hit.line.value, '+3.5');
    assert.equal(hit.source, 'main');
  });

  it('teaser legs use the main line even when the stated (teased) line is offered', () => {
    const hit = lineForBook(eagles, MGM, -3, true, null)!;
    // MGM's only Eagles line is -3 — it is also the only candidate for main.
    assert.equal(hit.source, 'main');
    const dk = lineForBook(rams, DK, 3, true, null)!;
    assert.equal(dk.line.value, '-3');
    assert.equal(dk.source, 'main');
  });

  it('returns nothing when the book does not price the participant', () => {
    assert.equal(lineForBook(rams, CZR, -3, false, null), undefined);
  });
});

describe('lineForBook — totals and props', () => {
  const over: Participant = {
    id: 1, name: 'Over',
    lines: [
      { value: '47.5', prices: { [DK]: price(-110, true) } },
      { value: '48.5', prices: { [DK]: price(105) } },
    ],
  };
  const ferguson: Participant = {
    id: 5, name: 'Jake Ferguson',
    lines: [
      { value: 'Over 27.5', prices: { [DK]: price(-115, true), [FD]: price(-110, true) } },
      { value: 'Under 27.5', prices: { [DK]: price(-105, true), [FD]: price(-110, true) } },
      { value: 'Over 24.5', prices: { [FD]: price(-140) } },
      { value: 'Under 30.5', prices: { [FD]: price(-150, false, '2026-10-08T23:00:00Z') } },
    ],
  };

  it('a total matches the stated number on its own participant', () => {
    assert.equal(lineForBook(over, DK, 48.5, false, 'over')!.line.value, '48.5');
    assert.equal(lineForBook(over, DK, 50.5, false, 'over')!.line.value, '47.5');
  });

  it('a prop Over is priced on the Over line, never the Under at the same number', () => {
    const o = lineForBook(ferguson, DK, 27.5, false, 'over')!;
    assert.equal(o.line.value, 'Over 27.5');
    assert.equal(o.source, 'stated');
    const u = lineForBook(ferguson, DK, 27.5, false, 'under')!;
    assert.equal(u.line.value, 'Under 27.5');
  });

  it('an Under not offered at the stated number falls back to the Under main, not an Over', () => {
    const u = lineForBook(ferguson, FD, 24.5, false, 'under')!;
    assert.equal(u.line.value, 'Under 27.5');
    assert.equal(u.source, 'main');
  });
});

describe('pickLine — the selected team', () => {
  it('a spread picks the selected team\'s participant', () => {
    assert.equal(pickLine(spread, 'spread', { selection: 'Eagles -3' }, { teams })!.id, 79);
    assert.equal(pickLine(spread, 'spread', { selection: 'Rams +3' }, { teams })!.id, 90);
  });

  it('a moneyline picks the team\'s participant', () => {
    const ml: Market = { market_id: 1, name: 'Moneyline', participants: [rams, eagles] };
    assert.equal(pickLine(ml, 'moneyline', { selection: 'Eagles ML' }, { teams })!.name, 'Philadelphia Eagles');
    assert.equal(pickLine(ml, 'moneyline', { selection: 'LAR ML' }, { teams })!.name, 'Los Angeles Rams');
  });

  it('a total picks Over vs Under', () => {
    const total: Market = {
      market_id: 3, name: 'Total',
      participants: [{ id: 1, name: 'Over', lines: [] }, { id: 2, name: 'Under', lines: [] }],
    };
    assert.equal(pickLine(total, 'total', { selection: 'Under 51' }, { teams })!.name, 'Under');
    assert.equal(pickLine(total, 'total', { selection: 'Buccaneers/Cowboys Over' }, { teams })!.name, 'Over');
  });

  it('a city shared by both teams resolves only by mascot', () => {
    const la: Team[] = [
      { team_id: 1, name: 'Los Angeles', mascot: 'Chargers', abbreviation: 'LAC', is_away: true, is_home: false },
      { team_id: 2, name: 'Los Angeles', mascot: 'Rams', abbreviation: 'LAR', is_away: false, is_home: true },
    ];
    assert.equal(selectedTeam('Los Angeles Rams -2.5', la)!.mascot, 'Rams');
    assert.equal(selectedTeam('Rams -2.5', la)!.mascot, 'Rams');
    assert.equal(selectedTeam('Los Angeles -2.5', la), null);
  });
});

describe('priceBooks', () => {
  it('prices each book on the right side and records stated vs main', () => {
    const books = priceBooks(eagles, { selection: 'Eagles -3', stated_line: -3 }, 'spread', {});
    assert.deepEqual(
      Object.fromEntries(Object.entries(books).map(([k, v]) => [k, v && [v.line, v.line_source]])),
      { draftkings: [3.5, 'main'], fanduel: [3.5, 'main'], betmgm: [-3, 'stated'], caesars: [3.5, 'main'] },
    );
  });
});

describe('bookLink', () => {
  const page = 'https://sportsbook.draftkings.com/event/34118176';
  const price = { price: -105, source_id: '0HC84695609P150_1' };
  it('DraftKings with an outcome id on a game page: the bet in the slip', () => {
    assert.deepEqual(bookLink('draftkings', { affiliate_deep_links: { '19': page }, affiliate_deep_link_types: { '19': 'event' } }, price), {
      depth: 'slip', url: `${page}?outcomes=0HC84695609P150_1`,
    });
  });
  it('a catalog link is never a slip, even with an outcome id', () => {
    const l = bookLink('draftkings', { affiliate_deep_links: { '19': 'https://sportsbook.draftkings.com/leagues/football/nfl' }, affiliate_deep_link_types: { '19': 'catalog' } }, price);
    assert.equal(l.depth, 'none');
    assert.ok(!String(l.url).includes('outcomes='));
  });
  it('a homepage is never a slip or a game page, whatever its type says', () => {
    for (const home of ['https://sportsbook.draftkings.com/', 'https://sportsbook.draftkings.com']) {
      for (const type of ['catalog', 'event', undefined]) {
        const l = bookLink('draftkings', { affiliate_deep_links: { '19': home }, affiliate_deep_link_types: type ? { '19': type } : {} }, price);
        assert.equal(l.depth, 'none', `${home} (${type})`);
        assert.ok(!String(l.url).includes('outcomes='), `${home} (${type})`);
      }
    }
  });
  it('another book’s game page is an event link', () => {
    const fd = 'https://sportsbook.fanduel.com/football/nfl/new-york-giants-@-washington-commanders-361326';
    assert.deepEqual(bookLink('fanduel', { affiliate_deep_links: { '23': fd }, affiliate_deep_link_types: { '23': 'event' } }, price), { depth: 'event', url: fd });
  });
});

describe('resolveByPlayer — a prop whose opponent the extractor did not know', () => {
  const ev = (id: string, away: string, home: string) => ({ event_id: id, sport_id: 2, event_date: '2026-10-11T17:00:00Z', teams: [
    { name: away, mascot: away, abbreviation: away, is_away: true, is_home: false },
    { name: home, mascot: home, abbreviation: home, is_away: false, is_home: true },
  ] });
  const day = [
    { ev: ev('a', 'CHI', 'GB'), names: ['Rome Odunze', 'Cole Kmet', 'Romeo Doubs'] },
    { ev: ev('b', 'MIN', 'NO'), names: ['Alvin Kamara', 'Justin Jefferson'] },
    { ev: ev('c', 'LV', 'NE'), names: ['Romeo Doubs', 'Brock Bowers'] },
  ];
  it('the one game the player is in', () => {
    assert.equal(resolveByPlayer('Alvin Kamara', day).ev?.event_id, 'b');
    assert.equal(resolveByPlayer('Rome Odunze', day).ev?.event_id, 'a'); // whatever team the extractor guessed
  });
  it('no game: unmatched, with why', () => {
    const r = resolveByPlayer('Carnell Tate', day);
    assert.equal(r.ev, null);
    assert.match('why' in r ? r.why : '', /no game/);
  });
  it('several games (a shared name, a stale market): unmatched, never a guess', () => {
    const r = resolveByPlayer('Romeo Doubs', day);
    assert.equal(r.ev, null);
    assert.match('why' in r ? r.why : '', /2 games/);
  });
});

describe('a pick that names one team: its next game', () => {
  it('reads the team from a side or moneyline pick, not from totals or props', () => {
    assert.equal(teamFromSelection('Atlanta Falcons +3'), 'Atlanta Falcons');
    assert.equal(teamFromSelection('Eagles +10'), 'Eagles');
    assert.equal(teamFromSelection('Penn State Nittany Lions ML'), 'Penn State Nittany Lions');
    assert.equal(teamFromSelection('Boston Celtics -1.5'), 'Boston Celtics');
    assert.equal(teamFromSelection('(2u) Commanders +9'), 'Commanders');
    assert.equal(teamFromSelection('Over 54.5'), null);
    assert.equal(teamFromSelection('Rachaad White Over 2.5 Receptions (ladder)'), null);
    assert.equal(teamFromSelection('Walker 2+ Touchdowns'), null);
  });
  const team = (name: string, mascot: string, abbreviation: string, away: boolean) => ({ name, mascot, abbreviation, is_away: away, is_home: !away });
  const ev = (id: string, date: string, a: ReturnType<typeof team>, h: ReturnType<typeof team>) => ({ event_id: id, sport_id: 2, event_date: date, teams: [a, h] });
  const atl = (away: boolean) => team('Atlanta', 'Falcons', 'ATL', away);
  const days = [
    { date: '2026-10-05', events: [ev('mon', '2026-10-05T23:15:00Z', team('Kansas City', 'Chiefs', 'KC', true), team('Buffalo', 'Bills', 'BUF', false))] },
    { date: '2026-10-06', events: [] },
    { date: '2026-10-11', events: [ev('sun', '2026-10-11T17:00:00Z', team('Baltimore', 'Ravens', 'BAL', true), atl(false))] },
    { date: '2026-10-18', events: [ev('next', '2026-10-18T17:00:00Z', atl(true), team('New Orleans', 'Saints', 'NO', false))] },
  ];
  it('takes the first game on or after the post that the team plays in', () => {
    assert.equal(firstGameWith(['Atlanta Falcons'], days)?.ev.event_id, 'sun');
    assert.equal(firstGameWith(['Falcons'], days)?.ev.event_id, 'sun');
    assert.equal(firstGameWith(['Seahawks'], days), null);
  });
  it('two named teams must both play; given the wrong way round it is a flip', () => {
    assert.deepEqual(firstGameWith(['Atlanta Falcons', 'Baltimore Ravens'], days), { ev: days[2].events[0], flipped: true });
    assert.equal(firstGameWith(['Atlanta Falcons', 'Saints'], days)?.ev.event_id, 'next');
  });
});

describe('college teams — a shared mascot is not a match', () => {
  const team = (name: string, mascot: string, abbreviation: string, away: boolean) => ({ name, mascot, abbreviation, is_away: away, is_home: !away });
  const cfb = (id: string, a: ReturnType<typeof team>, h: ReturnType<typeof team>) => ({ event_id: id, sport_id: 1, event_date: '2026-10-10T17:00:00Z', teams: [a, h] });
  // Real wrong links from October: each pick had been put on a small-school game with the same mascot.
  const day = [{ date: '2026-10-10', events: [
    cfb('d3', team('FDU-Florham', 'Devils', 'FDU', true), team('Delaware Valley', 'Aggies', 'DV', false)),
    cfb('ivy', team('Brown', 'Bears', 'BRWN', true), team('Princeton', 'Tigers', 'PRIN', false)),
    cfb('lincoln', team('Lincoln (PA)', 'Lions', 'LIN', true), team('Elizabeth City State', 'Vikings', 'ECSU', false)),
    cfb('sec', team('Ole Miss', 'Rebels', 'MISS', true), team('Vanderbilt', 'Commodores', 'VAN', false)),
    cfb('real', team('Arizona State', 'Sun Devils', 'ASU', true), team('Texas Tech', 'Red Raiders', 'TTU', false)),
    cfb('acc', team('Florida State', 'Seminoles', 'FSU', true), team('Miami (FL)', 'Hurricanes', 'MIA', false)),
    cfb('mwc', team('Wyoming', 'Cowboys', 'WYO', true), team('San José State', 'Spartans', 'SJSU', false)),
  ] }];
  it('needs the school as well as the mascot', () => {
    assert.equal(firstGameWith(['Arizona State Sun Devils'], day)?.ev.event_id, 'real');
    assert.equal(firstGameWith(['Duke Blue Devils'], day), null);
    assert.equal(firstGameWith(['LSU Tigers'], day), null);
    assert.equal(firstGameWith(['Cal Bears'], day), null);
    assert.equal(firstGameWith(['Penn State Nittany Lions'], day), null);
    assert.equal(firstGameWith(['UNLV Rebels'], day), null);
    assert.equal(firstGameWith(['Tigers'], day), null);
  });
  it('still finds a school written its own way', () => {
    assert.equal(firstGameWith(['Arizona State'], day)?.ev.event_id, 'real');
    assert.equal(firstGameWith(['Miami Hurricanes'], day)?.ev.event_id, 'acc');
    assert.equal(firstGameWith(['San Jose State'], day)?.ev.event_id, 'mwc');
    assert.equal(firstGameWith(['Ole Miss Rebels'], day)?.ev.event_id, 'sec');
  });
  it('the pros keep matching on the mascot', () => {
    const nfl = [{ date: '2026-10-11', events: [{ event_id: 'rams', sport_id: 2, event_date: '2026-10-11T20:00:00Z', teams: [team('Los Angeles', 'Rams', 'LAR', true), team('Baltimore', 'Ravens', 'BAL', false)] }] }];
    assert.equal(firstGameWith(['LA Rams'], nfl)?.ev.event_id, 'rams');
    assert.equal(firstGameWith(['Rams'], nfl)?.ev.event_id, 'rams');
  });
});

describe('teamsFromSelection — the game a total names', () => {
  it('reads both teams from "A vs B Over N" and "A/B Under N"; one team from a side; none from a bare total', () => {
    assert.deepEqual(teamsFromSelection('Cowboys vs Packers Over 52.5'), ['Cowboys', 'Packers']);
    assert.deepEqual(teamsFromSelection('Titans vs Colts Over 43.5'), ['Titans', 'Colts']);
    assert.deepEqual(teamsFromSelection('Valkyries vs Dream Over 152.5'), ['Valkyries', 'Dream']);
    assert.deepEqual(teamsFromSelection('Ravens/Falcons Under 45.5'), ['Ravens', 'Falcons']);
    assert.deepEqual(teamsFromSelection('Raiders @ Patriots o45'), ['Raiders', 'Patriots']);
    assert.deepEqual(teamsFromSelection('Commanders +9'), ['Commanders']);
    assert.deepEqual(teamsFromSelection('Over 54.5'), []);
    assert.deepEqual(teamsFromSelection('Over 6.5 Runs'), []);
  });
});
