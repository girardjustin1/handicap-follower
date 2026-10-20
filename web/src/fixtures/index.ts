/**
 * Design fixtures.
 *
 * REAL (from episodes/100826, "You Better You Bet with Nick Kostos LIVE | Oct 8, 2026"):
 *   moments, quotes, timestamps, bet ideas, stated lines, reasons.
 *
 * SAMPLE (invented for design — replace with engine/API data):
 *   - broadcast start time (assumed 7:00 AM ET)
 *   - book prices in `lines` (every idea has linesAreSample: true)
 *   - the whole social layer: users, follower counts, tails/fades, comments, activity
 *   - Femi Abebefe's post (marked isSample)
 */
import type { Appearance, BetIdea, Episode, FeedItem, Game, Handicapper, Line, Moment, Notice, Person, Reply, Take } from '../domain/types';
import { codyMnf, codyMnfMoment, codyRbs, codyRbsMoment } from './parlays';

// ---- people -----------------------------------------------------------------

// Brand assets supplied by the owner (originals in /following, resized for the web).
import kostosAvatar from '../assets/cappers/kostos.jpg';
import kostosBanner from '../assets/cappers/kostos-banner.jpg';
import abebefeAvatar from '../assets/cappers/abebefe.jpg';
import abebefeBanner from '../assets/cappers/abebefe-banner.jpg';
import allinAvatar from '../assets/cappers/allin.jpg';
import allinBanner from '../assets/cappers/allin-banner.jpg';
import codyAvatar from '../assets/cappers/codybrown.jpg';
import codyBanner from '../assets/cappers/codybrown-banner.jpg';
import kenAvatar from '../assets/cappers/kenbarkley.jpg';
import kenBanner from '../assets/cappers/kenbarkley-banner.jpg';
import cowherdAvatar from '../assets/cappers/cowherd.jpg';
import cowherdBanner from '../assets/cappers/cowherd-banner.jpg';
import dinsickAvatar from '../assets/cappers/drewdinsick.jpg';
import fortenbaughAvatar from '../assets/cappers/joefortenbaugh.jpg';
import molitorAvatar from '../assets/cappers/andymolitor.jpg';
import holdThePhoneAvatar from '../assets/cappers/holdthephone.jpg';
import daftAvatar from '../assets/cappers/daftpreviews.jpg';

export const handicappers: Handicapper[] = [
  {
    id: 'kostos',
    kind: 'handicapper',
    name: 'Nick Kostos',
    handle: 'TheKostos',
    hue: '#2F4BFF',
    avatarUrl: kostosAvatar,
    bannerUrl: kostosBanner,
    verified: true,
    tagline: 'Host · You Better You Bet',
    bio: 'Daily sports betting show on Westwood One Sports. NFL, college football, MLB and props.',
    followers: 1104,
    following: 12,
    sources: [
      { kind: 'youtube', label: 'You Better You Bet', url: 'https://www.youtube.com/@TheKostos' },
      { kind: 'x', label: '@TheKostos', url: 'https://x.com/TheKostos' },
    ],
  },
  {
    id: 'abebefe',
    kind: 'handicapper',
    name: 'Femi Abebefe',
    handle: 'FemiAbebefe',
    hue: '#7C3AED',
    avatarUrl: abebefeAvatar,
    bannerUrl: abebefeBanner,
    verified: true,
    tagline: 'Handicapper',
    bio: 'Picks followed from X.',
    followers: 386,
    following: 4,
    sources: [
      { kind: 'x', label: '@FemiAbebefe', url: 'https://x.com/FemiAbebefe' },
      { kind: 'youtube', label: 'The GM Shuffle', url: 'https://www.youtube.com/@TheGMShuffle' },
    ],
  },
  {
    id: 'allin',
    kind: 'handicapper',
    name: 'All In Sports',
    handle: 'Cousins_AllIn',
    hue: '#DC2626',
    avatarUrl: allinAvatar,
    bannerUrl: allinBanner,
    tagline: 'Million Dollar Marco & Tony Sharp',
    bio: 'Weekly NFL picks and breakdowns on YouTube. New episodes every Wednesday.',
    followers: 254,
    following: 3,
    sources: [{ kind: 'youtube', label: 'All In Sports', url: 'https://www.youtube.com/@Cousins_AllIn' }],
  },
  {
    id: 'codybrown',
    kind: 'handicapper',
    name: 'Cody Brown',
    handle: 'CodyBrownBets',
    hue: '#003A70',
    avatarUrl: codyAvatar,
    bannerUrl: codyBanner,
    verified: true,
    tagline: 'Free NFL picks & data every day',
    bio: 'Free NFL picks and data every day, with analysis on every pick.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'x', label: '@CodyBrownBets', url: 'https://x.com/CodyBrownBets' }],
  },
  {
    id: 'kenbarkley',
    kind: 'handicapper',
    name: 'Ken Barkley',
    handle: 'LockyLockerson',
    hue: '#8B1E1E',
    avatarUrl: kenAvatar,
    bannerUrl: kenBanner,
    verified: false,
    tagline: 'Pro sports bettor · co-founded You Better You Bet',
    bio: 'Betting, and when motivated, writing about sports things he finds interesting. Started You Better You Bet with Nick Kostos.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'x', label: '@LockyLockerson', url: 'https://x.com/LockyLockerson' }],
  },
  {
    id: 'cowherd',
    kind: 'handicapper',
    name: 'Colin Cowherd',
    handle: 'ColinCowherd',
    hue: '#1E40AF',
    avatarUrl: cowherdAvatar,
    bannerUrl: cowherdBanner,
    verified: true,
    tagline: 'Host · The Herd · Blazin’ 5 every Friday',
    bio: 'Hosts The Herd on FS1. Every Friday he makes five NFL picks against the spread: the Blazin’ 5.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'youtube', label: 'The Herd', url: 'https://www.youtube.com/@TheHerdwithColinCowherd' }],
  },
  {
    id: 'drewdinsick',
    kind: 'handicapper',
    name: 'Drew Dinsick',
    handle: 'whale_capper',
    hue: '#0B6E99',
    avatarUrl: dinsickAvatar,
    verified: false,
    tagline: 'NFL, NBA & tennis handicapper · NBC Sports Bet',
    bio: 'Betting analyst for NBC Sports Bet and co-host of the Deep Dive podcast. A regular guest on You Better You Bet.',
    followers: 0,
    following: 0,
    sources: [
      { kind: 'x', label: '@whale_capper', url: 'https://x.com/whale_capper' },
      { kind: 'youtube', label: 'Deep Dive Podcast', url: 'https://www.youtube.com/@DeepDivePodcast' },
    ],
  },
  {
    id: 'andymolitor',
    kind: 'handicapper',
    name: 'Andy Molitor',
    handle: 'AndyMSFW',
    hue: '#2E7D32',
    avatarUrl: molitorAvatar,
    verified: false,
    tagline: 'Co-host · Deep Dive Podcast · Betsperts',
    bio: 'Director of Content at Betsperts and the Minnesota half of the Deep Dive Podcast with Drew Dinsick.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'x', label: '@AndyMSFW', url: 'https://x.com/AndyMSFW' }],
  },
  {
    id: 'holdthephone',
    kind: 'handicapper',
    name: 'Hold The Phone',
    handle: 'HoldThe_Phone',
    hue: '#C8102E',
    avatarUrl: holdThePhoneAvatar,
    verified: false,
    tagline: 'Gavin, Loops & Danny · presented by BetMGM',
    bio: 'A sports-betting show with new picks every day: Monday NFL picks and opening lines, Thursday and Monday night best bets, college Saturdays, and a Sunday live call-in before the 1 PM games.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'youtube', label: 'Hold The Phone', url: 'https://www.youtube.com/@HoldthePhoneShow' }],
  },
  {
    id: 'daftpreviews',
    kind: 'handicapper',
    name: 'Daft Previews',
    handle: 'daft_previews',
    hue: '#2F4BFF',
    avatarUrl: daftAvatar,
    verified: false,
    tagline: 'NBA player props · every bet tracked in public',
    bio: 'NBA player props from Sydney. A losing bettor for 10 years until they tracked every bet: +594 units over two seasons, all public. A free play every day.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'x', label: '@daft_previews', url: 'https://x.com/daft_previews' }],
  },
  {
    id: 'martyhurney',
    kind: 'handicapper',
    name: 'Marty Hurney',
    handle: 'martyhurney',
    hue: '#0085CA',
    verified: false,
    tagline: 'Co-host · The GM Shuffle · former Panthers GM',
    bio: 'Former Carolina Panthers general manager; co-hosts The GM Shuffle with Femi Abebefe.',
    followers: 0,
    following: 0,
    sources: [],
  },
  {
    id: 'joefortenbaugh',
    kind: 'handicapper',
    name: 'Joe Fortenbaugh',
    handle: 'JoeFortenbaugh',
    hue: '#9E1B32',
    avatarUrl: fortenbaughAvatar,
    verified: false,
    tagline: 'ESPN · regular on You Better You Bet',
    bio: 'ESPN betting analyst. A regular guest on Nick Kostos’s You Better You Bet.',
    followers: 0,
    following: 0,
    sources: [{ kind: 'x', label: '@JoeFortenbaugh', url: 'https://x.com/JoeFortenbaugh' }],
  },
  {
    id: 'pizzola',
    kind: 'handicapper',
    name: 'Rob Pizzola',
    handle: 'RobPizzola',
    hue: '#0F766E',
    tagline: 'Pro sports bettor · The Hammer',
    bio: 'Guest on You Better You Bet. His picks are pulled when he appears on a show you follow.',
    followers: 212,
    following: 3,
    sources: [{ kind: 'x', label: '@RobPizzola', url: 'https://x.com/RobPizzola' }],
  },
  {
    id: 'kanell',
    kind: 'handicapper',
    name: 'Danny Kanell',
    handle: 'DannyKanell',
    hue: '#B45309',
    tagline: 'Cover 3 podcast · CBS Sports',
    bio: 'Guest on You Better You Bet. College football picks pulled from his appearances.',
    followers: 148,
    following: 2,
    sources: [{ kind: 'x', label: '@DannyKanell', url: 'https://x.com/DannyKanell' }],
  },
];

export const engine: Person = { id: 'engine', kind: 'engine', name: 'Engine', handle: 'engine', hue: '#D7F45B', verified: true };

export const users: Person[] = [
  { id: 'me', kind: 'user', name: 'You', handle: 'you', hue: '#0E1220' },
  { id: 'tony', kind: 'user', name: 'Tailgate Tony', handle: 'tailgatetony', hue: '#F97316' },
  { id: 'dana', kind: 'user', name: 'Dana', handle: 'fadequeen', hue: '#DB2777' },
  { id: 'sam', kind: 'user', name: 'Sharp Side Sam', handle: 'sharpsidesam', hue: '#0891B2', verified: true },
  { id: 'pete', kind: 'user', name: 'Parlay Pete', handle: 'parlaypete', hue: '#65A30D' },
];

const everyone: Person[] = [...handicappers, engine, ...users];
export const personById = (id: string) => everyone.find((p) => p.id === id)!;

// ---- episode ------------------------------------------------------------------

export const episode: Episode = {
  id: 'ep-100826',
  handicapperId: 'kostos',
  title: 'You Better You Bet LIVE · Oct 8',
  videoUrl: 'https://www.youtube.com/watch?v=50fRfu9KmRE',
  startedAt: '2026-10-08T11:00:00Z',
  durationSec: 11040,
};

const at = (t: number) => new Date(new Date(episode.startedAt).getTime() + t * 1000).toISOString();
export const videoAt = (t: number) => `${episode.videoUrl}&t=${t}s`;

// ---- games --------------------------------------------------------------------

const g = (sport: Game['sport'], away: string, awayAbbr: string, home: string, homeAbbr: string, startsAt: string): Game => ({
  sport, away, awayAbbr, home, homeAbbr, startsAt,
});
const BUCS_DAL = g('NFL', 'Buccaneers', 'TB', 'Cowboys', 'DAL', '2026-10-09T00:15:00Z');
const HOU_TEN = g('NFL', 'Texans', 'HOU', 'Titans', 'TEN', '2026-10-11T17:00:00Z');
const BAL_ATL = g('NFL', 'Ravens', 'BAL', 'Falcons', 'ATL', '2026-10-12T00:20:00Z');
const SF_SEA = g('NFL', '49ers', 'SF', 'Seahawks', 'SEA', '2026-10-11T20:25:00Z');
const CLE_CWS = g('MLB', 'Guardians', 'CLE', 'White Sox', 'CWS', '2026-10-08T23:08:00Z');
const UGA_BAMA = g('NCAAF', 'Georgia', 'UGA', 'Alabama', 'BAMA', '2026-10-11T00:00:00Z');
const OU_TEX = g('NCAAF', 'Oklahoma', 'OU', 'Texas', 'TEX', '2026-10-10T16:00:00Z');
const UCLA_ORE = g('NCAAF', 'UCLA', 'UCLA', 'Oregon', 'ORE', '2026-10-10T19:30:00Z');

// ---- sample prices ------------------------------------------------------------

const DK = 'https://sportsbook.draftkings.com/event/0?outcomes=0';
const FD = 'https://sportsbook.fanduel.com/addToBetslip?marketId=42.0&selectionId=0';
const L = (book: Line['book'], line: number | null, price: number, depth: Line['link']['depth'] = 'slip'): Line => ({
  book,
  line,
  price,
  link: { depth, url: depth === 'none' ? undefined : book === 'draftkings' ? DK : book === 'fanduel' ? FD : undefined },
});

// ---- bet ideas -----------------------------------------------------------------

const base = { handicapperId: 'kostos', linesAreSample: true, result: 'pending' as const };

export const ideas: BetIdea[] = [
  {
    ...base,
    id: 'i-ravens',
    momentId: 'm-ravens',
    attribution: 'own',
    betType: 'spread',
    legs: [{ game: BAL_ATL, selection: 'Ravens +3.5', statedLine: 3.5 }],
    statedPrice: null,
    reasons: [
      { text: 'Recorded it as his pick in the sports betting minute airing on Odyssey stations.' },
      { text: 'Fine with Tyler Huntley starting: "We see this with the backup making the first start."', t: 5678 },
      { text: 'Rob Pizzola on the same show: "Baltimore in this range is a buy."', t: 5721 },
    ],
    match: { status: 'matched', market: 'Spread · full game' },
    lines: [L('draftkings', 3.5, -110), L('fanduel', 3.5, -112), L('betmgm', 3, -105, 'none'), L('caesars', 3.5, -115, 'none')],
    tails: 214,
    fades: 61,
    comments: 18,
  },
  {
    ...base,
    id: 'i-whitesox',
    momentId: 'm-whitesox',
    attribution: 'own',
    betType: 'moneyline',
    legs: [{ game: CLE_CWS, selection: 'White Sox ML', statedLine: null }],
    statedPrice: null,
    reasons: [
      { text: '"I bet them in every game this postseason."' },
      { text: 'ALDS Game 4 — a win sends Chicago to the ALCS.' },
    ],
    match: { status: 'matched', market: 'Moneyline' },
    lines: [L('draftkings', null, 120), L('fanduel', null, 118), L('betmgm', null, 115, 'none')],
    tails: 97,
    fades: 88,
    comments: 9,
  },
  {
    ...base,
    id: 'i-teaser',
    momentId: 'm-teaser',
    attribution: 'own',
    betType: 'teaser',
    teaserPoints: 6,
    legs: [
      { game: BUCS_DAL, selection: 'Cowboys -2.5', statedLine: -2.5 },
      { game: HOU_TEN, selection: 'Texans -1.5', statedLine: -1.5 },
    ],
    statedPrice: null,
    reasons: [
      { text: '"How about a Texas teaser … How does it lose?"' },
      { text: 'Cowboys activated guard Tyler Smith for tonight.', t: 4970 },
      { text: 'Texans: DeMeco Ryans takes over defensive play-calling.', t: 8052 },
    ],
    match: { status: 'matched', market: '6-pt NFL teaser' },
    lines: [L('draftkings', null, -120, 'event'), L('fanduel', null, -125, 'event')],
    tails: 158,
    fades: 22,
    comments: 11,
    myVote: 'tail',
  },
  {
    ...base,
    id: 'i-ferguson',
    momentId: 'm-props',
    attribution: 'own',
    betType: 'player_prop',
    legs: [{ game: BUCS_DAL, selection: 'Jake Ferguson Over 27.5 Rec Yds', statedLine: 27.5 }],
    statedPrice: null,
    reasons: [
      { text: 'Antoine Winfield is out for Tampa.' },
      { text: '"Jake Ferguson is going to catch passes over the middle tonight."' },
    ],
    match: { status: 'matched', market: 'Player receiving yards' },
    lines: [L('draftkings', 27.5, -115), L('fanduel', 28.5, -114), L('betmgm', 27.5, -110, 'none')],
    tails: 131,
    fades: 40,
    comments: 7,
  },
  {
    ...base,
    id: 'i-tucker',
    momentId: 'm-props',
    attribution: 'own',
    betType: 'anytime_td',
    legs: [{ game: BUCS_DAL, selection: 'Sean Tucker Anytime TD', statedLine: null }],
    statedPrice: null,
    reasons: [{ text: 'Todd Bowles says Sean Tucker needs to get the ball more.' }],
    match: { status: 'ambiguous', market: 'Anytime TD vs. first TD' },
    lines: [L('draftkings', null, 260), L('fanduel', null, 250)],
    tails: 76,
    fades: 35,
    comments: 4,
  },
  {
    ...base,
    id: 'i-dallas-lean',
    momentId: 'm-teaser',
    attribution: 'lean',
    betType: 'spread',
    legs: [{ game: BUCS_DAL, selection: 'Cowboys -8.5', statedLine: -8.5 }],
    statedPrice: null,
    reasons: [{ text: '"I do like the Cowboys. I would lay it with Dallas." — then picked the teaser instead.' }],
    match: { status: 'matched', market: 'Spread · full game' },
    lines: [L('draftkings', -8.5, -110), L('fanduel', -8.5, -108)],
    tails: 12,
    fades: 19,
    comments: 2,
  },
  {
    ...base,
    id: 'i-sea',
    momentId: 'm-seahawks',
    attribution: 'guest',
    guestName: 'Rob Pizzola',
    guestId: 'pizzola',
    betType: 'spread',
    legs: [{ game: SF_SEA, selection: 'Seahawks -3', statedLine: -3 }],
    statedPrice: 100,
    reasons: [
      { text: 'Seattle played a lot of man coverage on SF last year and the 49ers lack receivers to beat it.' },
      { text: 'Purdy had two 10th-percentile EPA games vs. this defense last year.' },
    ],
    match: { status: 'matched', market: 'Spread · full game' },
    lines: [L('draftkings', -3, -105), L('fanduel', -3, 100), L('betmgm', -3, -110, 'none')],
    tails: 64,
    fades: 30,
    comments: 5,
  },
  {
    ...base,
    id: 'i-under',
    momentId: 'm-seahawks',
    attribution: 'guest',
    guestName: 'Rob Pizzola',
    guestId: 'pizzola',
    betType: 'total',
    legs: [{ game: SF_SEA, selection: 'Under 47', statedLine: 47 }],
    statedPrice: null,
    reasons: [{ text: '"San Fran\'s offense is in for a world of trouble in this game."' }],
    match: { status: 'matched', market: 'Total · full game' },
    lines: [L('draftkings', 46, -110), L('fanduel', 46.5, -112)],
    tails: 41,
    fades: 17,
    comments: 2,
  },
  {
    ...base,
    id: 'i-bama',
    momentId: 'm-bama',
    attribution: 'guest',
    guestName: 'Danny Kanell',
    guestId: 'kanell',
    betType: 'spread',
    legs: [{ game: UGA_BAMA, selection: 'Alabama -1.5', statedLine: -1.5 }],
    statedPrice: null,
    reasons: [
      { text: 'Kirby Smart has struggled against Alabama, especially in Tuscaloosa.' },
      { text: "Bama's schedule has been tougher; Georgia's 51 ppg came against a light slate." },
    ],
    match: { status: 'matched', market: 'Spread · full game' },
    lines: [L('draftkings', -1.5, -110), L('fanduel', -1, -112)],
    tails: 88,
    fades: 73,
    comments: 14,
  },
  {
    ...base,
    id: 'i-ou',
    momentId: 'm-ou',
    attribution: 'guest',
    guestName: 'Danny Kanell',
    guestId: 'kanell',
    betType: 'spread',
    legs: [{ game: OU_TEX, selection: 'Oklahoma +7.5', statedLine: 7.5 }],
    statedPrice: null,
    reasons: [{ text: '"I don\'t trust Arch in this offense." Expects a lower-scoring game.' }],
    match: { status: 'matched', market: 'Spread · full game' },
    lines: [L('draftkings', 7.5, -105), L('fanduel', 7, -110)],
    tails: 52,
    fades: 34,
    comments: 6,
  },
  {
    ...base,
    id: 'i-oregon-lean',
    momentId: 'm-oregon',
    attribution: 'lean',
    betType: 'spread',
    legs: [{ game: UCLA_ORE, selection: 'Oregon', statedLine: null }],
    statedPrice: null,
    reasons: [{ text: 'Agreed with Danny Kanell; noted Dante Moore was tipping plays before.' }],
    match: { status: 'unmatched' },
    lines: [],
    tails: 6,
    fades: 3,
    comments: 0,
  },
  {
    id: 'i-femi',
    handicapperId: 'abebefe',
    momentId: 'm-femi',
    attribution: 'own',
    betType: 'total',
    legs: [{ game: HOU_TEN, selection: 'Over 41.5', statedLine: 41.5 }],
    statedPrice: -110,
    reasons: [{ text: '[Sample reason for design only.]' }],
    match: { status: 'matched', market: 'Total · full game' },
    lines: [L('draftkings', 41.5, -110), L('fanduel', 41, -108)],
    linesAreSample: true,
    tails: 23,
    fades: 9,
    comments: 1,
    result: 'pending',
  },
  {
    id: 'i-cody',
    handicapperId: 'codybrown',
    momentId: 'm-cody',
    attribution: 'own',
    betType: 'spread',
    legs: [{ game: SF_SEA, selection: '49ers +2.5', statedLine: 2.5 }],
    statedPrice: -110,
    reasons: [{ text: '[Sample reason for design only.]' }],
    match: { status: 'matched', market: 'Spread · full game' },
    lines: [L('draftkings', 2.5, -110), L('fanduel', 2.5, -112)],
    linesAreSample: true,
    tails: 11,
    fades: 4,
    comments: 0,
    result: 'pending',
  },
];

// Two of Cody Brown's real parlays (fixtures/parlays.ts): one to come, one graded.
ideas.push(codyRbs, codyMnf);

export const ideaById = (id: string) => ideas.find((i) => i.id === id)!;

/** Graded copies, to design won/lost states. */
export const gradedSamples: BetIdea[] = [
  { ...ideaById('i-ferguson'), id: 'g-ferguson', result: 'won' },
  { ...ideaById('i-tucker'), id: 'g-tucker', result: 'lost' },
];

// ---- moments ---------------------------------------------------------------------

const m = (id: string, t: number, text: string, ideaIds: string[]): Moment => ({
  id,
  handicapperId: 'kostos',
  source: { kind: 'youtube', episodeId: episode.id, t },
  postedAt: at(t),
  text,
  ideaIds,
});

export const moments: Moment[] = [
  m('m-broncos', 4088, 'Sean Payton will call the plays starting this Sunday on the road at the Chargers. If you’ve bet the Broncos to achieve anything of significance this year, this is a very welcome piece of news.', []),
  m('m-seahawks', 5229, 'Rob Pizzola: “I have bet both side and total in this game. I’ve bet the Seahawks and I’ve bet the under. Under was at 47, Seahawks minus 3 plus 100-ish.”', ['i-sea', 'i-under']),
  m('m-ravens', 5774, 'I like the Ravens as well. In fact, in my award-winning sports betting minute … I recorded one picking the Ravens plus 3 and a half on Sunday night.', ['i-ravens']),
  m('m-bama', 6373, 'Danny Kanell: “I think their defense is probably the part that doesn’t get discussed enough … So, I do like Alabama and lay the points.”', ['i-bama']),
  m('m-ou', 6653, 'Danny Kanell: “I don’t trust Arch in this offense … in a closer, lower-scoring game, I like Oklahoma to cover this one with the seven and a half.”', ['i-ou']),
  m('m-oregon', 7008, 'I like Oregon as well. Dante Moore was tipping plays, right? And since then, Oregon’s been pretty good.', ['i-oregon-lean']),
  m('m-whitesox', 10642, 'Let’s go with the White Sox. I bet them in every game this postseason. They let me down yesterday. I feel like the White Sox win tonight and advance to the ALCS.', ['i-whitesox']),
  m('m-teaser', 10658, 'I do like the Cowboys. I would lay it with Dallas. How about a Texas teaser with Dallas and the Houston Texans? Dallas minus 2 and a half, Houston minus one and a half. How does it lose?', ['i-teaser', 'i-dallas-lean']),
  m('m-props', 10714, 'Antoine Winfield’s out. Jake Ferguson is going to catch passes over the middle tonight … Jake Ferguson over 27 and a half receiving yards. And Sean Tucker anytime touchdown for Tampa.', ['i-ferguson', 'i-tucker']),
  {
    id: 'm-femi',
    handicapperId: 'abebefe',
    source: { kind: 'x', url: 'https://x.com/FemiAbebefe' },
    postedAt: '2026-10-08T15:30:00Z',
    text: '[Sample post for design only — not a real post from this account.]',
    ideaIds: ['i-femi'],
    isSample: true,
  },
  {
    // Captured from a Discord notification on the owner's Mac (ROAR Capture): no link to the message.
    id: 'm-cody',
    handicapperId: 'codybrown',
    source: { kind: 'discord', channel: 'nfl-picks' },
    postedAt: '2026-10-08T21:05:00Z',
    text: '[Sample Discord message for design only — not a real post.] 49ers +2.5 (-110) 2u. Bet link: https://tail.link/…',
    ideaIds: ['i-cody'],
    isSample: true,
  },
];

moments.push(codyRbsMoment, codyMnfMoment);

export const momentById = (id: string) => moments.find((x) => x.id === id)!;

// ---- takes & replies (sample) -----------------------------------------------------------

export const takes: Take[] = [
  { id: 't-sam', ideaId: 'i-ravens', authorId: 'sam', action: 'tail', postedAt: '2026-10-08T13:02:00Z', text: 'Got +3.5 at -110 before it dipped to 3 at a couple books. Hook matters here.', reactions: { '🔥': 6, '💰': 3 } },
  { id: 't-dana', ideaId: 'i-ravens', authorId: 'dana', action: 'fade', postedAt: '2026-10-08T13:10:00Z', text: 'Backup QB on the road in prime time? Fading. Atlanta’s offense is rolling.', reactions: { '😬': 4 } },
  { id: 't-tony', ideaId: 'i-ravens', authorId: 'tony', action: 'tail', postedAt: '2026-10-08T13:21:00Z', text: 'Nick and Pizzola on the same side is enough for me.', reactions: { '🫡': 2 } },
  { id: 't-pete', ideaId: 'i-ferguson', authorId: 'pete', action: 'tail', postedAt: '2026-10-08T14:05:00Z', text: 'Adding this to a SGP with the Tucker TD.', reactions: { '💰': 1 } },
  { id: 't-me-teaser', ideaId: 'i-teaser', authorId: 'me', action: 'tail', postedAt: '2026-10-08T14:01:00Z', reactions: {}, private: true },
];

export const replies: Reply[] = [
  { id: 'r1', parent: { kind: 'take', id: 't-sam' }, authorId: 'dana', postedAt: '2026-10-08T13:14:00Z', text: 'Hook won’t matter if Atlanta wins by a touchdown.', reactions: { '🤡': 1 } },
  { id: 'r2', parent: { kind: 'take', id: 't-sam' }, authorId: 'tony', postedAt: '2026-10-08T13:25:00Z', text: 'Grabbed +3.5 at FanDuel, thanks for the heads up.', reactions: {} },
  { id: 'r3', parent: { kind: 'moment', id: 'm-props' }, authorId: 'sam', postedAt: '2026-10-08T14:06:00Z', text: 'Winfield out is a real edge for Ferguson over the middle.', reactions: { '🧠': 2 } },
  { id: 'r4', parent: { kind: 'moment', id: 'm-ravens' }, authorId: 'pete', postedAt: '2026-10-08T12:40:00Z', text: 'Is the betting-minute pick his strongest of the day?', reactions: {} },
  { id: 'r5', parent: { kind: 'take', id: 't-sam' }, authorId: 'sam', postedAt: '2026-10-08T14:03:00Z', text: '@you grab +3.5 before it’s gone. @TheKostos had it first.', reactions: {} },
];

export const takeById = (id: string) => takes.find((x) => x.id === id)!;

// ---- feed ----------------------------------------------------------------------------

export const feed: FeedItem[] = [
  { kind: 'moment', id: 'f-props', momentId: 'm-props', pinned: true },
  { kind: 'take', id: 'f-take-me', takeId: 't-me-teaser' },
  { kind: 'moment', id: 'f-cody-rbs', momentId: 'pm-cody-rbs' },
  { kind: 'moment', id: 'f-teaser', momentId: 'm-teaser' },
  { kind: 'moment', id: 'f-whitesox', momentId: 'm-whitesox' },
  { kind: 'engine', id: 'f-eng-1', postedAt: '2026-10-08T13:30:00Z', text: 'Ravens +3.5 is gone at BetMGM (now +3). DraftKings, FanDuel and Caesars still have the hook.', ideaId: 'i-ravens' },
  { kind: 'take', id: 'f-take-sam', takeId: 't-sam' },
  { kind: 'take', id: 'f-take-dana', takeId: 't-dana' },
  { kind: 'moment', id: 'f-ou', momentId: 'm-ou' },
  { kind: 'moment', id: 'f-bama', momentId: 'm-bama' },
  { kind: 'moment', id: 'f-ravens', momentId: 'm-ravens' },
  { kind: 'moment', id: 'f-seahawks', momentId: 'm-seahawks' },
  { kind: 'moment', id: 'f-broncos', momentId: 'm-broncos' },
  { kind: 'moment', id: 'f-femi', momentId: 'm-femi' },
];

/** Mid-show: the episode is live and moments are still arriving. */
export const liveFeed: FeedItem[] = [
  { kind: 'live', id: 'f-live', episodeId: episode.id, listeners: 2318 },
  { kind: 'moment', id: 'f-bama', momentId: 'm-bama' },
  { kind: 'moment', id: 'f-ravens', momentId: 'm-ravens' },
  { kind: 'moment', id: 'f-seahawks', momentId: 'm-seahawks' },
  { kind: 'moment', id: 'f-broncos', momentId: 'm-broncos' },
];

/** After the show, a few minutes past the last bet. */
// ---- Ken Barkley on You Better You Bet ---------------------------------------------------
// REAL: the three times Nick Kostos talks about Ken (co-founder, former co-host) across the
// saved Sep 28 – Oct 9 captions, as `pnpm appearances` stored them: the episodes, the
// seconds and the caption quotes. He wasn't on air on any of them.

const ybyb = (id: string, videoId: string, title: string, startedAt: string, durationSec: number): Episode => ({
  id, handicapperId: 'kostos', title, videoUrl: `https://www.youtube.com/watch?v=${videoId}`, startedAt, durationSec,
});

export const showEpisodes: Episode[] = [
  ybyb('ep-092826', 'R1zXJfDubDk', 'You Better You Bet with Nick Kostos LIVE | September 28, 2026', '2026-09-28T12:43:19Z', 11789),
  ybyb('ep-100526', 'UAbiEyhtMIk', 'You Better You Bet with Nick Kostos LIVE | October 5, 2026', '2026-10-05T12:56:05Z', 11029),
  ybyb('ep-100626', 'pEKDT1T_cHU', 'You Better You Bet with Nick Kostos LIVE | October 6, 2026', '2026-10-06T12:54:57Z', 11091),
];
const showEp = (id: string) => showEpisodes.find((e) => e.id === id)!;

export const appearances: Appearance[] = [
  {
    id: 'ap-ken-100626', handicapperId: 'kenbarkley', episode: showEp('ep-100626'), t: 4175, kind: 'mentioned',
    quote: '…sport where Ken Barkley, our mutual friend, who used to do you better, you bet with me, right? Coined the phrase, and I don\'t know if he made it up or someone else made it up, the knife edge, right? When you get to the ends of these games and it\'s…',
  },
  {
    id: 'ap-ken-100526', handicapperId: 'kenbarkley', episode: showEp('ep-100526'), t: 8010, kind: 'mentioned',
    quote: '…mutual friend Ken Barkley, former co-host. I\'m trying to find it here. I texted Ken at 1:45 yesterday Eastern. Is there a world where where I win all my bets today at 1:45 because just just absolutely ridiculous. All right. Uh you better Joe Forenb on…',
  },
  {
    id: 'ap-ken-092826', handicapperId: 'kenbarkley', episode: showEp('ep-092826'), t: 8885, kind: 'mentioned',
    quote: '…our friend Ken Barkley yes last night about this former co-host on You Better You Bet. I was saying like and I bet the Chiefs yesterday just like why why did the Dolphins get like bet into oblivion? And Ken\'s right. He\'s like early in the season bad teams get bet.',
  },
];

/**
 * SAMPLE (design only — Ken hasn't called a bet on the show yet): a guest pick said on the
 * Oct 8 show and credited to his profile, and the on-air clip it would come with. Not in
 * `ideas` / `moments`, so the prototype's feed and records never show it.
 */
export const kenSample = {
  moment: {
    id: 'm-ken-sample', handicapperId: 'kostos', source: { kind: 'youtube', episodeId: episode.id, t: 9120 }, postedAt: at(9120),
    text: '[Sample for design only — not something Ken said.] Ken Barkley: “I like the Texans laying the one and a half in Tennessee.”', ideaIds: ['i-ken-sample'], isSample: true,
  } satisfies Moment,
  idea: {
    ...base, id: 'i-ken-sample', momentId: 'm-ken-sample', attribution: 'guest', guestName: 'Ken Barkley', guestId: 'kenbarkley', betType: 'spread',
    legs: [{ game: HOU_TEN, selection: 'Texans -1.5', statedLine: -1.5 }], statedPrice: null,
    reasons: [{ text: '[Sample reason for design only.]' }],
    match: { status: 'matched', market: 'Spread · full game' }, lines: [L('draftkings', -1.5, -110), L('fanduel', -1.5, -112)],
    tails: 0, fades: 0, comments: 0,
  } satisfies BetIdea,
  appearance: {
    id: 'ap-ken-sample', handicapperId: 'kenbarkley', episode, t: 9100, kind: 'on_air',
    quote: '[Sample for design only.] …joining us now, the co-founder of this very show, Ken Barkley. Ken, good morning. What do you like on Sunday?…',
  } satisfies Appearance,
};

export const NOW = new Date('2026-10-08T14:10:00Z').getTime();
/** During the show, right after the Alabama segment. */
export const LIVE_NOW = new Date('2026-10-08T12:47:00Z').getTime();

// ---- inbox (sample) -------------------------------------------------------------------
// The four kinds `pnpm notify` writes (engine/src/notify.ts), in its words, and a mention (the
// database writes those when someone @mentions you: r5 above). Newest first;
// today (Oct 8, US Eastern) and yesterday, so the Inbox shows its day groups.

export const notices: Notice[] = [
  { id: 'n0', kind: 'mention', title: '@sharpsidesam mentioned you', body: '@you grab +3.5 before it’s gone. @TheKostos had it first.', postedAt: '2026-10-08T14:03:00Z', ideaId: 'i-ravens', thread: { kind: 'take', id: 't-sam' } },
  { id: 'n1', kind: 'new_call', title: 'Kostos called 3 bets.', body: 'White Sox ML · 6-pt teaser: Cowboys -2.5 + Texans -1.5 · Jake Ferguson Over 27.5 Rec Yds. See the reasoning and current lines.', postedAt: '2026-10-08T14:00:00Z', handicapperId: 'kostos' },
  { id: 'n2', kind: 'new_call', title: 'Kostos called Ravens +3.5.', body: 'See the reasoning and current line.', postedAt: '2026-10-08T13:35:00Z', handicapperId: 'kostos', ideaId: 'i-ravens' },
  { id: 'n3', kind: 'line_moved', title: 'Line moved: Ravens +3.5 is +3 (-105) at BetMGM.', body: 'It was +3.5 (-110). See the current line.', postedAt: '2026-10-08T13:30:00Z', ideaId: 'i-ravens', handicapperId: 'kostos', read: true },
  { id: 'n4', kind: 'daily', title: 'The Daily ROAR', body: 'Yesterday: 9 calls from the handicappers you follow. 6 calls finished — 4 won, 2 lost.', postedAt: '2026-10-08T11:00:00Z', read: true },
  { id: 'n5', kind: 'result', title: 'Final whistle. Here’s how your calls finished.', body: '3 calls you tailed: 2 won, 1 lost.', postedAt: '2026-10-08T02:30:00Z', read: true },
  { id: 'n6', kind: 'result', title: 'Final whistle: Jake Ferguson Over 27.5 Rec Yds won.', body: 'You tailed Kostos. See how the call finished.', postedAt: '2026-10-07T23:50:00Z', ideaId: 'i-ferguson', handicapperId: 'kostos', read: true },
];

export { gameFeeds, feedIdFor, firstPlayOf } from './games';
