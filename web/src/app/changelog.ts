/**
 * What's new, one entry per Vercel deploy (newest first). Add an entry and bump
 * web/package.json's version in the same PR as the feature: minor for features, patch for fixes.
 * Set `releasedAt` to the merge time when it ships.
 */
export interface Release {
  version: string;
  /** When it went live (the merge to main), ISO UTC — shown in Eastern time. null = not released yet. */
  releasedAt: string | null;
  title: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '0.46.4',
    releasedAt: '2026-12-09T17:07:14Z',
    title: 'The browser tab says ROAR',
    items: [
      'The browser tab now reads “ROAR · Follow the call”, the same name a shared link shows, instead of “ROAR · Prototype”.',
    ],
  },
  {
    version: '0.46.3',
    releasedAt: '2026-12-07T00:42:35Z',
    title: 'Behind the scenes: guidance for the core components',
    items: [
      'Nothing changes in the app. The design library now explains its six core components: what each is for, its states and the rules for using it.',
    ],
  },
  {
    version: '0.46.2',
    releasedAt: '2026-12-07T00:01:51Z',
    title: 'Behind the scenes: more of the design story',
    items: [
      'Nothing changes in the app. The design library now has a 60-second summary and the early designs that were tried before each feature shipped.',
    ],
  },
  {
    version: '0.46.1',
    releasedAt: '2026-12-06T22:02:50Z',
    title: 'Behind the scenes: a new home for ROAR’s design library',
    items: [
      'Nothing changes in the app. The design library behind ROAR was rebuilt: why it was made, how it is built, and every handicapper it follows.',
    ],
  },
  {
    version: '0.46.0',
    releasedAt: '2026-11-25T14:50:26Z',
    title: 'ROAR is taking a break',
    items: [
      'ROAR is paused for now: no new picks, lines or results are coming in, and alerts are off.',
      'A notice under the top bar says so on every tab. Every call, record and streak up to Nov 25 is still here.',
    ],
  },
  {
    version: '0.45.1',
    releasedAt: '2026-11-13T19:49:52Z',
    title: 'Behind the scenes: steadier score and line updates',
    items: [
      'Nothing changes in the app. ROAR now paces its requests for scores and betting lines to stay inside our data provider’s limit, instead of being turned away and asking again.',
    ],
  },
  {
    version: '0.45.0',
    releasedAt: '2026-10-31T21:20:53Z',
    title: 'Tap a capper’s record to break it down',
    items: [
      'On a capper’s Insights tab, tap a league (like NFL) and By bet type recounts for that league alone: their NFL spreads, NFL props, NFL parlays.',
      'Or tap a bet type (like Player prop) and By league shows how their props do in each league.',
      'The row you picked is highlighted. Tap it again, or the ✕ chip, to see everything again.',
    ],
  },
  {
    version: '0.44.0',
    releasedAt: '2026-10-31T16:45:34Z',
    title: 'Board filters, like Cappers',
    items: [
      'The Board’s filters are now one row of chips, like on Cappers: Upcoming ▾ (or Live or Final, with counts), ★ Following, Bet type ▾ and the sports.',
      '★ Following is on to start, showing only the cappers you follow. Tap it off to see every capper’s bets on each game.',
      'With Following off, picks from cappers you don’t follow are outlined, with a + Follow button right on the pick.',
      'Bet type picks Straight, Props, Parlays or Teasers (any mix), the same choices as on Cappers.',
    ],
  },
  {
    version: '0.43.1',
    releasedAt: '2026-10-23T11:35:02Z',
    title: 'Hold The Phone panel photos',
    items: [
      'Danny (@GlueGuy_Sports) and Keyshawn Johnson now show their own photos and cover images from X.',
    ],
  },
  {
    version: '0.43.0',
    releasedAt: '2026-10-23T11:15:44Z',
    title: 'Hold The Phone, split by person',
    items: [
      'Hold The Phone’s panel now has a record per person: Gavin McHugh, Keyshawn Johnson, Danny and Loops. Every pick from the show is credited to whoever said it, so the show no longer has both sides of a game on one record.',
    ],
  },
  {
    version: '0.42.0',
    releasedAt: '2026-10-23T09:54:26Z',
    title: 'New capper: Calling Our Shot',
    items: [
      'Calling Our Shot (YouTube, 222K subscribers): a daily betting show with NBA and NFL picks, player props and a weekly parlay. Their last two weeks are in.',
    ],
  },
  {
    version: '0.41.0',
    releasedAt: '2026-10-23T09:46:00Z',
    title: 'Find the cold cappers, and filter open bets by type',
    items: [
      'Cappers › Sort › Coldest puts the longest current losing streak first. A new 🧊 Cold streak chip shows only cappers on 3 or more straight losses, with 🧊 on their card.',
      'A new Bet type chip next to Open bets: pick Straight, Props, Parlays or Teasers (any mix) to see only cappers with an open bet of that kind. Each card then counts just those, like “1 open parlay”.',
    ],
  },
  {
    version: '0.40.0',
    releasedAt: '2026-10-23T09:41:26Z',
    title: 'New cappers: IntelliPickz and PropKitchen',
    items: [
      'PropKitchen (@PropKitchen on X): a few NBA and NFL “PK Dish” props a day, plus DFS combos tracked as parlays. Their last two weeks are in.',
      'IntelliPickz (@IntelliPickz on X): a data-driven pick of the day for the NBA, NFL, NHL and MLB. Their last two weeks are in; their game simulations aren’t counted as bets.',
    ],
  },
  {
    version: '0.39.0',
    releasedAt: '2026-10-23T01:05:41Z',
    title: 'New cappers: Matty Betss and Just Gridiron',
    items: [
      'Matty Betss (@MattyBetss on X): UFC and NFL big-payout parlays, live bets and ladders. His last two weeks are in.',
      'Just Gridiron (YouTube): Peter Appel with pro bettors Corbie Craig and Adam Trigger, with NFL and college best bets, anytime-TD picks and Thursday and Monday night plays. The last week is in.',
    ],
  },
  {
    version: '0.38.0',
    releasedAt: '2026-10-22T22:34:52Z',
    title: 'Log in from any browser, code first',
    items: [
      'On a laptop or a wide browser window, ROAR is now the same app you see on a phone, as a column in the middle of the page. Before, it showed an internal design tool with a list of sample screens, and the log-in was pushed down the page.',
      'Signing up sends the text code right after you enter your number. Then you add your name, birthday and @handle.',
      'Log-in steps open only in order, so an old link can no longer land you on a code screen with no code. If you do reach a dead end, a Start again button takes you back to enter your number.',
      'The old GitHub Pages address now just sends you to www.roarbet.app, and your account details are no longer readable in the site’s code.',
    ],
  },
  {
    version: '0.37.0',
    releasedAt: '2026-10-22T22:00:22Z',
    title: 'Daft Previews on YouTube, and repeats really skipped',
    items: [
      'Daft Previews’ YouTube picks videos (NBA props, NFL games, WNBA parlays) now count alongside his X posts. His last two weeks are in.',
      'New capper: TJ Jordan (@thomasjordaniv on X). He posts his picks as slip screenshots, which ROAR now reads; his PrizePicks and other pick’em slips count as parlays.',
      'The same pick posted twice now counts once on every capper, as intended. The check had been silently skipped since Oct 20; 15 repeats from the last week were removed.',
    ],
  },
  {
    version: '0.35.3',
    releasedAt: '2026-10-21T20:30:53Z',
    title: 'Repeats never send an alert',
    items: [
      'When a capper posts the same pick again (like an SGP re-posted at halftime), the repeat is now caught before anyone is alerted, including for Cody Brown, whose posts are read in the cloud.',
    ],
  },
  {
    version: '0.35.2',
    releasedAt: '2026-10-21T14:44:32Z',
    title: 'Behind the scenes: scheduled streams wait quietly',
    items: [
      'A show that’s scheduled but hasn’t started yet (like tomorrow’s Early Edge) now just waits for its start time. Before, every import run marked it as an error until it aired.',
    ],
  },
  {
    version: '0.35.1',
    releasedAt: '2026-10-21T12:54:08Z',
    title: 'A parlay posted twice counts once',
    items: [
      'A parlay or SGP posted again with the same legs (like an update “at halftime”) now counts once: the first post stays. 4 such repeats from the last week were removed.',
    ],
  },
  {
    version: '0.35.0',
    releasedAt: '2026-10-21T02:54:19Z',
    title: 'Review queue: why you reject, and what it’s teaching',
    items: [
      'Rejecting a pick now offers one-tap reasons: Already played, Not a bet, Wrong game or line, Duplicate, Just a lean, Other. A reason is optional; it’s saved with your decision.',
      'A “Last week” card at the top of the queue shows how your reviews went: how much you kept at each engine confidence, by capper, and why you rejected. When you nearly always keep a confidence range, it suggests letting those picks publish on their own.',
    ],
  },
  {
    version: '0.34.4',
    releasedAt: '2026-10-21T02:36:37Z',
    title: 'Early Edge picks within the hour; repeats count once; no sideways scrolling',
    items: [
      'The Early Edge (weekdays at 10 AM ET) is now transcribed 10 minutes after the stream ends, so its picks show up around 11 AM instead of whenever YouTube’s captions arrive.',
      'The same pick posted twice (on X and YouTube, said again later in a show, or named by two hosts of one show) now counts once: the first one stays. 37 repeats from the last week were removed.',
      'Fix: pages like the Board could slide sideways on a phone when a pick’s name was long. Now they only scroll up and down.',
    ],
  },
  {
    version: '0.34.3',
    releasedAt: '2026-10-21T01:43:20Z',
    title: 'Leans show up without waiting for review',
    items: [
      'Leans (“I like it, but I’m not betting it”) now show in the app as soon as they’re found, labeled “lean”. As before, they never count on a record and never send an alert. The review queue now holds only real picks.',
    ],
  },
  {
    version: '0.34.2',
    releasedAt: '2026-10-21T01:27:30Z',
    title: 'SportsLine counts its whole crew; win posts aren’t picks',
    items: [
      'Picks from SportsLine’s network regulars (Will Brinson, Chip Patterson, A-Max, Meg Shapiro and others) now count on the SportsLine record. 46 earlier picks moved over, and new shows count them too. Cappers with their own ROAR profile still get their own credit.',
      'Posts that announce a win (“BLOWOUT WINNER 💰”, “we hit our lineup”) no longer count as new picks; 4 such picks were removed. Ladders (🪜) and stake lines (“💰 Risk 0.5U”) still count as the new bets they are.',
    ],
  },
  {
    version: '0.34.1',
    releasedAt: '2026-10-21T01:08:37Z',
    title: 'Fix: recaps of cashed bets aren’t new picks',
    items: [
      'A line marked ✅ or ❌ in an X post is a result of a bet already played (“Recap: ✅ Guardians ML”), so it’s no longer read as a new pick. New picks in the same post still count.',
      'We removed 138 picks that came from those result lines. They were mostly wins, so some cappers’ records dropped to what they really are.',
    ],
  },
  {
    version: '0.34.0',
    releasedAt: '2026-10-21T00:34:31Z',
    title: 'New cappers: SportsLine, John Hyslop (Slop), Prop Bet Guy and DK DFS',
    items: [
      'SportsLine (CBS Sports) is on the Cappers list, with picks from The Early Edge, NFL Picks for every game and the NFL Player Props show since last Thursday.',
      'Prop Bet Guy (@PropBetGuy on X), who bets player props for SportsLine, is on the list too. His picks from the last two weeks are in, and new ones arrive within about 15 minutes of his posts.',
      'John Hyslop (“Slop”, @sloprules) is on the list with his Slop’s Locks videos and X posts from the last two weeks: SGPs, parlays and his “Play of the Century”.',
      'DK DFS (DraftKings daily-fantasy breakdowns) is on the list from the last three weeks. Only the real bets he names count, not his fantasy lineup plays.',
    ],
  },
  {
    version: '0.33.1',
    releasedAt: '2026-10-20T22:08:31Z',
    title: 'Nick Kostos’s picks the same day',
    items: [
      'We now transcribe You Better You Bet ourselves about 10 minutes after each show ends, instead of waiting for YouTube’s captions. Those took about 13 hours, so his picks showed up overnight. Now they should show up about 30 minutes after the show.',
    ],
  },
  {
    version: '0.33.0',
    releasedAt: '2026-10-20T20:25:03Z',
    title: 'Half and quarter bets get graded; X picks show up faster',
    items: [
      'First-half, second-half and quarter bets, MLB first-five-innings bets and NHL first-period bets are now graded from each period’s score. Team totals (“Falcons Team Total Over 23.5”) are graded too, and the live tracker follows them.',
      'New picks posted on X now show up within about 15 minutes, along with their alerts. Before, they could take a few hours.',
      'On the Cappers list, “Open bets” and “On a streak” now sit right after Sort, so both show without swiping.',
    ],
  },
  {
    version: '0.32.0',
    releasedAt: '2026-10-20T19:37:04Z',
    title: 'Open bets on the Cappers list',
    items: [
      'A new “Open bets” filter on the Cappers list shows only cappers with a bet you can still make (not graded yet, and its game hasn’t started). Turn it on with “On a streak” to find who’s hot and has a bet coming up.',
      'Cards for cappers with open bets say how many and when the next one starts. Tap it to go to their profile.',
    ],
  },
  {
    version: '0.31.1',
    releasedAt: '2026-10-20T19:05:34Z',
    title: 'Fix: college picks on the right game',
    items: [
      'Some college picks were put on a different school’s game that shared the mascot (an Arizona State pick on a small-school “Devils” game). Those picks now go on the right game, and their results are worked out again.',
    ],
  },
  {
    version: '0.31.0',
    releasedAt: '2026-10-20T17:39:48Z',
    title: 'Full records for every capper',
    items: [
      'Records, win %, streaks and the Cappers list now count every pick a capper has made, not just their latest posts. Before, the app only saw the newest 200 posts, so most older picks were left out of the numbers.',
      'Opening a capper’s profile now loads their older posts and the picks they made as a guest on other shows.',
    ],
  },
  {
    version: '0.30.3',
    releasedAt: '2026-10-20T16:06:46Z',
    title: 'More picks find their game; Cody from X only',
    items: [
      'Totals that name the game (“Cowboys vs Packers Over 52.5”) and player props posted days before the game now find their game too.',
      'Cody Brown’s picks now come from his X posts only. We no longer import Discord, and the one Discord post we had is gone.',
    ],
  },
  {
    version: '0.30.2',
    releasedAt: '2026-10-20T15:32:51Z',
    title: 'Picks posted days early find their game',
    items: [
      'A pick that names one team — “Commanders +9”, “Penn State ML” — posted a few days before the game now finds that team’s next game (up to a week out), with its lines. Before, it was skipped.',
    ],
  },
  {
    version: '0.30.1',
    releasedAt: '2026-10-20T15:14:04Z',
    title: 'Fix: one unreadable pick no longer drops a capper’s posts',
    items: [
      'When a pick on X couldn’t be placed in a game (no teams named), we skipped that capper’s whole batch of posts. Now only that one pick is skipped, and the rest come in.',
    ],
  },
  {
    version: '0.30.0',
    releasedAt: '2026-10-20T15:03:21Z',
    title: 'Sort and filter cappers',
    items: [
      'The Cappers list has a row of filters at the top: sort by Hottest, Last 10, Win %, Most wins, Most active, Most followed or A–Z, and narrow it to cappers you follow, cappers on a streak, or a sport.',
      'Win % rankings only count cappers with 10 or more graded bets, so a lucky 2-0 can’t top the list. Your sort and filters stay put when you open a capper and come back.',
    ],
  },
  {
    version: '0.29.0',
    releasedAt: '2026-10-20T14:33:38Z',
    title: '17 new cappers',
    items: [
      'Seventeen cappers who post their picks on X, found through who Daft Previews follows: POTD Jay, Goated Gambler77, Henry Ettinger, Uzi, 772 Bets, Just A Bet Outside, Prop It Like It’s Hot, BlaiseBets, Gauntlet Gurus, ZR21, BigHatProps, Underdog Sports Analytics, Empire Elite Picks, A1 Fantasy Sports, Bet She Wins, Fading Caruso and Nate’s Algo Picks. Mostly NBA and NFL props.',
      'Their picks from the last two weeks are in, graded where the games are over.',
    ],
  },
  {
    version: '0.28.0',
    releasedAt: '2026-10-20T14:14:13Z',
    title: 'New: Daft Previews',
    items: [
      'Daft Previews (@daft_previews) is now a capper you can follow: NBA player props, with every bet tracked in public. Picks they post on X come in automatically.',
    ],
  },
  {
    version: '0.27.0',
    releasedAt: '2026-10-20T13:50:11Z',
    title: 'Streaks on the Cappers list',
    items: [
      'Every capper on the Cappers list now shows their last 10 bets: the hit rate, and one dash per bet (green won, red lost, grey push, newest on the right).',
      'A 🔥 on their photo means they’re on a streak: 3 or more wins in a row. Pushes don’t break a streak.',
    ],
  },
  {
    version: '0.26.0',
    releasedAt: '2026-10-14T21:27:56Z',
    title: 'Records up front on Insights',
    items: [
      'A capper’s Insights tab now shows their record by league and by bet type right away, losses in red and wins in green from a centre line, instead of the blue bars. No more tapping Record to see it.',
    ],
  },
  {
    version: '0.25.0',
    releasedAt: '2026-10-14T20:12:45Z',
    title: 'Records on the Cappers list',
    items: [
      'Each capper on the Cappers list now leads with their record and win rate, like “18-25-1 (42%) · 44 bets · mostly NFL”: the same record as their profile (their own picks; leans and guest picks left out).',
    ],
  },
  {
    version: '0.24.0',
    releasedAt: '2026-10-14T19:00:16Z',
    title: 'New: Hold The Phone',
    items: [
      'Hold The Phone (Gavin, Loops & Danny) is now a capper you can follow: their Monday NFL picks, Thursday and Monday night best bets, college Saturdays and the Sunday live call-in. Callers’ picks show as guest picks.',
    ],
  },
  {
    version: '0.23.4',
    releasedAt: '2026-10-14T18:23:31Z',
    title: 'More picks from X',
    items: [
      'Picks Drew Dinsick, Joe Fortenbaugh and Andy Molitor post on X now come in, like Cody’s and Femi’s.',
      'Fix: X posts with a photo (a bet slip, say) could stop an account’s posts from being read for days. They’re read again, and nothing was missed: the posts that waited had no picks.',
    ],
  },
  {
    version: '0.23.3',
    releasedAt: '2026-10-14T17:44:59Z',
    title: 'Shows land sooner',
    items: [
      'New episodes now show up within about 15 minutes of YouTube adding their captions, instead of waiting for the next scheduled check, which could be hours away. Live streams get their captions a while after they end, so they arrive then.',
      'When YouTube is busy and turns a request away, the episode is simply tried again. Before, three refusals in a row could make us skip a show for good.',
    ],
  },
  {
    version: '0.23.2',
    releasedAt: '2026-10-13T00:21:53Z',
    title: 'Behind the scenes',
    items: [
      'Groundwork for deleting your data when you delete your account: your takes, replies, reactions, follows, saves, notifications, devices and feedback. It isn’t switched on yet.',
    ],
  },
  {
    version: '0.23.1',
    releasedAt: '2026-10-13T00:16:00Z',
    title: 'Behind the scenes',
    items: [
      'Nothing changes in the app. The early parlay card designs from Oct 10 are kept in the design library for reference, under Archive.',
    ],
  },
  {
    version: '0.23.0',
    releasedAt: '2026-10-12T01:02:09Z',
    title: 'Your follows, everywhere',
    items: [
      'The Board, the Feed (Live, Following, Bet ideas, Trending) and game pages show bets only from the cappers you follow. A guest’s pick on someone’s show counts under the guest. A capper’s own profile still shows everything. Following nobody? Each screen points you to the Cappers list.',
      'Tap any capper’s photo or name — on the Board, the Live tab, a game, a bet, comments, Saved or Favorites — to open their profile. Back takes you to the screen you were on, on the same tab and scrolled to the same spot.',
      'New cappers: Drew Dinsick and Andy Molitor’s Deep Dive Podcast, Femi Abebefe and Marty Hurney’s The GM Shuffle, plus Joe Fortenbaugh. Guests on You Better You Bet now have their own profiles, with their past picks credited to them.',
      'Fix: a game’s bet trackers dropped to zero the moment it went final (49ers @ Seahawks). They now keep the game’s plays for half an hour after it ends.',
    ],
  },
  {
    version: '0.22.2',
    releasedAt: '2026-10-11T21:17:39Z',
    title: 'Clearer prop meters',
    items: [
      'The progress bars under player props on a game’s page end at the line, so the fill is how far there the bet is (12 of 40 yards fills 30%), with the numbers beside it: “12 / 40”. Past the line the bar keeps going, with the line still marked.',
    ],
  },
  {
    version: '0.22.1',
    releasedAt: '2026-10-11T21:08:47Z',
    title: 'Live only when it’s live',
    items: [
      'The Live tab on the Board and in the Feed only shows while a game is in progress. In the Feed it stays for half an hour after the last game ends, with how each bet finished.',
      'With nothing on, the Board opens on Upcoming and the Feed on Following.',
    ],
  },
  {
    version: '0.22.0',
    releasedAt: '2026-10-11T20:19:27Z',
    title: 'Live first, and how bets finished',
    items: [
      'Live is the first tab on the Board and in the Feed, and both open on it while games are on. When nothing’s on, they open on the next tab over (Upcoming, Following).',
      'A bet stays on the Feed’s Live tab for half an hour after its game ends, with its chart and a WON or LOST badge — so you see how it finished.',
      'A spread with no number said on air now gets its tracker too: it’s drawn at the line most books have, and shows each one (“+9.5/+10”).',
      'Long parlays fit: the preview keeps Done at the top and “Open the parlay” at the bottom, and the legs scroll in between. The Record and Pending sheets on a profile work the same way.',
    ],
  },
  {
    version: '0.21.2',
    releasedAt: '2026-10-11T20:04:09Z',
    title: 'Fix: a finished game’s page going blank',
    items: [
      'Opening Eagles @ Jaguars after the final whistle showed a blank screen. TheRundown lists a few players in that game without a name, and the check for “did this player play?” tripped over them. Fixed — the page, its bet trackers and grading now skip a nameless entry.',
    ],
  },
  {
    version: '0.21.1',
    releasedAt: '2026-10-11T19:39:00Z',
    title: 'One Follow button',
    items: [
      'The Follow button on a handicapper’s profile matches the one in the Cappers list: solid blue “Follow”, outlined “Following”.',
    ],
  },
  {
    version: '0.21.0',
    releasedAt: '2026-10-11T18:38:37Z',
    title: 'Live: every bet being played',
    items: [
      'The Feed’s Live tab now lists every open bet whose game is on right now, each with a mini tracker of how close it is — not just the shows that are on air.',
      'Rows are all the same size: who called it, the bet, the score and clock. A parlay shows the leg being played and “3-leg parlay” next to the name.',
      'Tap a row for a quick look: a bet slides up its full tracker; a parlay shows every leg, how many have hit and which are still to play. “Open the bet” takes you to its page.',
      'When a show is on, it stays at the top, with the bets in play under it.',
    ],
  },
  {
    version: '0.20.0',
    releasedAt: '2026-10-11T17:27:21Z',
    title: 'Watch a bet play out',
    items: [
      'A football bet’s page now has a live tracker: the bet’s number through the game against its line — the player’s yards for a prop, the combined score for a total, the team’s margin for a spread or moneyline.',
      'The tail’s side of the line is green and the fade’s is red, so you can see at a glance who’s winning right now. Touchdowns are marked on the line.',
      'An over or “150+” shows Hit the moment it’s cleared (it can’t un-hit); the grade still comes at the final whistle. Live, it shows the clock and the pace.',
      'It works for every single football bet on a game ROAR follows live — including the ones already on your feed from this weekend.',
    ],
  },
  {
    version: '0.19.2',
    releasedAt: '2026-10-11T15:41:00Z',
    title: 'Femi on Kostos’s show',
    items: [
      'Femi Abebefe’s profile has an “On the show” tab: ten clips from Nick Kostos’s streams where he’s on air or talked about, each linking to that second of the video.',
      'His guest picks on Kostos’s show count on his own record — now also when the captions only say “Femi” or misspell him (“Fe Me”, “Femy”).',
    ],
  },
  {
    version: '0.19.1',
    releasedAt: '2026-10-11T13:03:49Z',
    title: 'One share icon',
    items: [
      'One share icon everywhere — an arrow up out of an open tray — under posts, replies and threads and at the top of a profile, instead of the curved arrow and the closed box.',
    ],
  },
  {
    version: '0.19.0',
    releasedAt: '2026-10-11T12:40:47Z',
    title: 'Share a handicapper',
    items: [
      'The share button on a handicapper’s profile sends a link whose preview — in iMessage, Messenger, X, Slack and the rest — shows their photo, name and tagline, with their record, win % and number of calls.',
      'The record on the preview is the same one Insights shows, and it updates as picks are graded. Before anything is graded it shows a dash, never a guess.',
      'Opening the link takes you straight to their profile in ROAR.',
    ],
  },
  {
    version: '0.18.0',
    releasedAt: '2026-10-11T12:24:19Z',
    title: 'Colin Cowherd joins',
    items: [
      'Colin Cowherd is on ROAR. Every Friday on The Herd he makes five NFL picks against the spread — the Blazin’ 5 — and they show up on his profile and in the feed, with the best line at each book.',
      'This week’s five are in: Bears -1.5, Giants +3.5, Steelers, 49ers +3 and Rams -3.5 (Monday night).',
      'Only his Blazin’ 5 videos are read; the rest of The Herd is opinion, not bets.',
    ],
  },
  {
    version: '0.17.0',
    releasedAt: '2026-10-11T12:09:02Z',
    title: 'Where the record comes from',
    items: [
      'Tap Record on a handicapper’s Insights to see it by league and by bet type.',
      'Each row has a centre line: losses grow to the left in red, wins to the right in green, with the won-lost and win % beside it — so you can see a capper who wins spreads but gives it back on parlays.',
      'Rows with fewer than 10 graded bets are faded and marked “small sample”. Pushes don’t count toward win %, and pending bets aren’t in the record yet.',
    ],
  },
  {
    version: '0.16.0',
    releasedAt: '2026-10-10T23:08:38Z',
    title: 'Share a bet',
    items: [
      'The share arrow under a bet post works: it opens your phone’s share sheet with a link to that bet. On a laptop it copies the link.',
      'The link’s preview in iMessage, X, Slack and the rest shows a picture made for that bet: the handicapper, the bet, the game and kickoff, the price, and WON / LOST / PUSH once it’s graded.',
      'A post with several bets shares the first one. A bet still in review can’t be shared yet.',
      'Opening a shared link takes you straight to the bet in ROAR. The preview never shows the tail / fade split.',
    ],
  },
  {
    version: '0.15.0',
    releasedAt: '2026-10-10T22:49:27Z',
    title: 'Parlays, leg by leg',
    items: [
      'A parlay is one card instead of one long title: the leg count and the price up top, each leg as a chip, and Show legs for the full list.',
      'Each leg shows where it stands: won, lost, live with the game’s score, or still to play. “Lost by 1 leg” says when one leg cost the ticket.',
      'The Bet idea page has each leg’s price at every book, and what the legs come to multiplied, always marked as an estimate. Same-game parlays say the book’s own price will differ.',
      'When the handicapper posted a bet link with the parlay, the card has a button for it.',
      'Lists like the Board, Saved and Search show a parlay in one short line.',
    ],
  },
  {
    version: '0.14.1',
    releasedAt: '2026-10-10T22:36:31Z',
    title: 'Cleaner post footer',
    items: [
      'Under each post: comments, ♡ and share on the left; 👍 tails and 👎 fades together on the right.',
      'Tail and fade counts stay hidden until you vote on the bet (or voting closes), like the split on the bet page.',
      'One ♡ per post: it saves the bet when the post has one.',
    ],
  },
  {
    version: '0.14.0',
    releasedAt: '2026-10-10T22:05:31Z',
    title: 'Ken Barkley on the show',
    items: [
      'Ken Barkley’s profile has an On the show tab: every time he’s on You Better You Bet or Nick talks about him, with what was said and a tap to watch from that second.',
      'When Ken calls a bet on Nick’s stream, it goes on Ken’s profile and record, marked “Said on You Better You Bet” with a link to the moment.',
      'Leans said by a guest no longer count in that guest’s record, the same as the host’s leans.',
    ],
  },
  {
    version: '0.13.1',
    releasedAt: '2026-10-10T18:16:51Z',
    title: 'Faster picks from Cody',
    items: ['Cody Brown’s X is checked every 15 minutes during the day (hourly mornings and evenings), from the cloud, so his picks and alerts arrive within minutes.'],
  },
  {
    version: '0.13.0',
    releasedAt: '2026-10-10T15:04:00Z',
    title: 'Ken Barkley joins',
    items: ['Ken Barkley (@LockyLockerson), pro bettor and You Better You Bet co-founder, is on Cappers — his X posts are checked for picks.'],
  },
  {
    version: '0.12.0',
    releasedAt: '2026-10-10T13:57:00Z',
    title: 'Mention alerts',
    items: [
      'When someone @mentions you in a take or a reply, you get an alert in your Inbox, and on your phone if notifications are on.',
      'Tapping a mention alert opens the conversation.',
      'Account → Notifications has a Mentions switch (on by default).',
      '@handles in takes and replies stand out in blue. A handicapper’s @handle opens their profile.',
    ],
  },
  {
    version: '0.11.0',
    releasedAt: '2026-10-10T11:42:18Z',
    title: 'Better comment box',
    items: [
      'Type @ (or tap it) to mention someone in the conversation: the handicapper and everyone who took a side or replied.',
      'The $ button is gone.',
      'Tapping a comment box no longer zooms the page on iPhone.',
    ],
  },
  {
    version: '0.10.0',
    releasedAt: '2026-10-10T10:45:01Z',
    title: 'See who you follow',
    items: ['Feed and profiles: a blue ✓ on a handicapper’s avatar means you follow them; + means you don’t yet.'],
  },
  {
    version: '0.9.1',
    releasedAt: '2026-10-10T10:02:34Z',
    title: 'Live scores from the cloud',
    items: [
      'Live scores keep updating every 2 minutes even when the owner’s Mac is asleep or off.',
      'Finished games no longer show their plays twice.',
    ],
  },
  {
    version: '0.9.0',
    releasedAt: '2026-10-10T09:30:18Z',
    title: 'Fresher times and scores',
    items: [
      'Inbox: new-call alerts show when the handicapper published the pick (the stream moment, X post or Discord message), not when the alert went out.',
      'Scores refresh when you come back to the app, open a game or pull to refresh, so a finished game shows Final.',
    ],
  },
  {
    version: '0.8.2',
    releasedAt: '2026-10-10T02:00:08Z',
    title: 'No more sideways scrolling',
    items: ['Game screen no longer scrolls left and right on phones.'],
  },
  {
    version: '0.8.1',
    releasedAt: '2026-10-10T01:49:44Z',
    title: 'Small fixes',
    items: ['What’s new shows the right release time for v0.8.0.'],
  },
  {
    version: '0.8.0',
    releasedAt: '2026-10-10T01:34:02Z',
    title: 'Player props',
    items: [
      'Prop calls (receptions, yards, touchdowns, strikeouts, points and more) now show book prices and get graded.',
      'Cody Brown’s record fills in: most of his prop calls are now graded.',
      'Discord picks find the right game by player name, even when the team isn’t named.',
    ],
  },
  {
    version: '0.7.0',
    releasedAt: '2026-10-10T01:11:57Z',
    title: 'Live scores',
    items: [
      'Board: Live and Final pills show the score.',
      'Game screen: score, clock, down and distance, quarter scores and play-by-play update while you watch.',
    ],
  },
  {
    version: '0.6.0',
    releasedAt: '2026-10-10T01:02:34Z',
    title: 'Version tracking',
    items: [
      'Account shows which ROAR you’re on: version, build and date.',
      'Tap it for What’s new — every release, newest first.',
    ],
  },
  {
    version: '0.5.0',
    releasedAt: '2026-10-10T00:19:52Z',
    title: 'Live board, open calls, Cody Brown',
    items: [
      'Board: Upcoming · Live · Final pills.',
      'Feed shows calls with no outcome yet; Trending ranks them by engagement; new bets arrive live.',
      'Pull to refresh on Feed and Board.',
      'Profiles: tap Pending to see ungraded calls; Share opens your phone’s share sheet.',
      'Cody Brown (@CodyBrownBets) joins, with his picks since Sep 28.',
      'Push notifications (Account › Notifications), X posts, WNBA.',
    ],
  },
  {
    version: '0.4.0',
    releasedAt: '2026-10-09T22:20:50Z',
    title: 'Alerts, installable app, share banner',
    items: [
      'Inbox alerts for new calls, results, line moves and The Daily ROAR.',
      'Add ROAR to your Home Screen with the R icon; a share banner on every link.',
      'Saved items follow your account; votes lock at kickoff; feedback is saved.',
    ],
  },
  {
    version: '0.3.0',
    releasedAt: '2026-10-09T21:27:02Z',
    title: 'ROAR',
    items: [
      'The ROAR brand, Welcome screen and voice.',
      'Code-only login with email or phone, birthday 21+, @handle and a PIN.',
      'Real bets, lines and grades for signed-in friends; Account & settings; new navigation.',
    ],
  },
  {
    version: '0.2.0',
    releasedAt: '2026-10-09T17:43:08Z',
    title: 'Game screen and real login',
    items: ['Game screen with score, plays and line history.', 'First real Clerk login and the bet engine.'],
  },
  {
    version: '0.1.0',
    releasedAt: '2026-10-09T16:12:29Z',
    title: 'First prototype',
    items: ['Clickable prototype and Storybook, published together.'],
  },
];

/** "Oct 9, 2026 · 8:19 PM ET" */
export const fmtReleased = (iso: string) =>
  `${new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })} · ${new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })} ET`;
