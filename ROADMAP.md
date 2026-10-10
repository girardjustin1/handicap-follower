# Roadmap: ROAR friends beta

The goal is a small, invite-only beta for friends. There is no public launch. The app is live at
https://www.roarbet.app (Vercel), with Clerk production on roarbet.app and the current Supabase
project. Storybook stays on GitHub Pages.

## Done
- [x] Screens designed in Storybook; clickable prototype local + hosted
- [x] Game screen with real TheRundown plays, line history and bet grading

## 1. Real data in the app
- [x] Feed, bet ideas, moments and lines read from Supabase (confirmed ideas only)
- [x] Tail/fade votes, takes, replies and reactions saved to Supabase; counts update live (Realtime)
- [x] Board and Game screens built from real bets
- [x] Inbox from the `notifications` table
- [x] Storybook keeps running on fixtures (no network)

## 2. Engine runs by itself
- [x] **Fix:** `lineForBook` priced the wrong side; stored rows re-priced (`pnpm rematch`)
- [x] `pnpm ingest` finds new streams → captions/Whisper → extract → match → load, with a spend gate + budget cap
- [x] Scheduled on the owner's Mac (launchd, fixed ET check times): ingest → discord-import → grade → refresh-lines → notify → push
- [x] Refresh lines on a schedule (line history + line-moved alerts)
- [x] Grade bets won/lost after each game from TheRundown (`pnpm grade`)
- [x] Owner-only review queue for `needs_review` bets (`pnpm make-admin <email>` after signing up)
- [x] X posts from @TheKostos, @FemiAbebefe and @CodyBrownBets
- [x] Discord picks through ROAR Capture (Mac menu-bar app) → `pnpm discord-import`
- [x] Live in-game polling (`pnpm live-games`, every 2 min during games): Board and Game screen update live
- [x] Live scores from the cloud: Supabase polls every 2 minutes, with the owner's Mac as backup
- [x] Player props priced and graded (receptions, yards, TDs, MLB, NBA/WNBA); games found by player name
- [x] Spend caps per run ($2 engine, $0.50 Discord, TheRundown data-point caps)
- [ ] Daily cost log the owner can see (TheRundown data points, Claude, Whisper)

## 3. Beta setup
- [x] Live at https://www.roarbet.app on Vercel (main → production, a preview per PR); Storybook stays on GitHub Pages
- [x] Clerk production instance on roarbet.app (email + phone codes, Pro plan); Supabase trusts https://clerk.roarbet.app
- [x] Sign-up stays open to anyone with the link (owner's choice)
- [x] 21+ birthday gate at sign-up; "opinions, not advice · bet responsibly" on profiles
- [x] Feedback button saves notes to Supabase (owner-only list)
- [x] Code-only login (email or phone), birthday 21+, @handle, PIN app lock, 30-day sessions
- [x] Installable on phones (manifest + the ROAR R icon), share banner for every link
- [x] PR checks: typecheck, lint, web + engine tests, story renders
- [x] App version + What's new on Account (release times in ET)
- [ ] Delete a user's Supabase data when their Clerk account is deleted (`account-cleanup` branch; parked)

## 4. Polish
- [x] ROAR rebrand: wordmark, Welcome screen, brand voice
- [x] Account & settings, Saved, new global nav
- [x] In-app alerts for new calls, line moves, results and The Daily ROAR
- [x] Push notifications to phones
- [x] @mentions in takes and replies: pick from the conversation, highlighted in posts, alerts in the Inbox and on phones (Mentions switch)
- [ ] Accessibility pass on every screen

## Not doing (public-launch only)
Sportsbook affiliate deals, state geofencing, licensing handicappers' content, comment
moderation tools, native iOS app.
