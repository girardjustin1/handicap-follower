# Roadmap: ROAR friends beta

The goal is a small, invite-only beta for friends. There is no public launch. The beta uses the
existing GitHub Pages site, the Clerk development instance (fine for under 100 users), and the
current Supabase project.

## Done
- [x] Screens designed in Storybook; clickable prototype local + hosted on GitHub Pages
- [x] Real login: Clerk email + password + emailed code, device trust
- [x] Profiles and follows saved in Supabase (RLS by Clerk user)
- [x] Engine: transcript → bets (Claude) → TheRundown lines → Supabase (235 bets from 11 episodes)
- [x] Game screen with real TheRundown plays, line history and bet grading (fixture data)

## 1. Real data in the app
- [x] Feed, bet ideas, moments and lines read from Supabase instead of fixtures (confirmed ideas only)
- [x] Tail/fade votes, takes, replies and reactions saved to Supabase; counts update live (Realtime)
- [x] Board and Game screens built from real bets (full live page only for games with a saved TheRundown feed)
- [x] Inbox from the `notifications` table (nothing sends alerts yet)
- [x] Storybook keeps running on fixtures (no network)

## 2. Engine runs by itself
- [x] **Fix:** `lineForBook` priced the wrong side; stored rows re-priced (`pnpm rematch`)
- [x] `pnpm ingest` finds new streams → captions/Whisper → extract → match → load, with a spend gate + budget cap
- [x] Scheduled on the owner's Mac (launchd, 7 AM / 7 PM): ingest → grade → refresh-lines → notify, $2/run cap
- [x] Refresh lines on a schedule (line history + line-moved alerts)
- [x] Grade bets won/lost after each game from TheRundown (`pnpm grade`)
- [x] Owner-only review queue for `needs_review` bets (`pnpm make-admin <email>` after signing up)
- [ ] Optional: X posts from @TheKostos and @FemiAbebefe
- [ ] Optional: live in-game polling for the Game screen
- [ ] Spend caps and a daily cost log (TheRundown data points, Claude, Whisper)

## 3. Beta setup
- [x] Live at https://www.roarbet.app on Vercel (main → production, a preview per PR); Storybook stays on GitHub Pages
- [x] Clerk production instance on roarbet.app (email + phone codes, Pro plan); Supabase trusts https://clerk.roarbet.app
- [x] Sign-up stays open to anyone with the link (owner's choice)
- [x] 21+ birthday gate at sign-up; "opinions, not advice · bet responsibly" on profiles
- [x] Feedback button saves notes to Supabase (owner-only list)
- [x] Code-only login (email or phone), birthday 21+, @handle, PIN app lock, 30-day sessions
- [x] Installable on phones (manifest + the ROAR R icon), share banner for every link

## 4. Polish
- [x] ROAR rebrand: wordmark, Welcome screen, brand voice
- [x] Account & settings, Saved, new global nav
- [x] In-app alerts for new calls, line moves, results and The Daily ROAR
- [ ] Push notifications to phones
- [ ] Accessibility pass on every screen

## Not doing (public-launch only)
Custom domain, Clerk production instance, sportsbook affiliate deals, state geofencing,
licensing handicappers' content, comment moderation tools, native iOS app.
