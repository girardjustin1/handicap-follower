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
- [ ] Turn on the scheduled workflow (needs GitHub secrets + spend approval)
- [ ] Refresh lines on a schedule (line snapshots, "line moved" notices)
- [x] Grade bets won/lost after each game from TheRundown (`pnpm grade`)
- [x] Owner-only review queue for `needs_review` bets (`pnpm make-admin <email>` after signing up)
- [ ] Optional: X posts from @TheKostos and @FemiAbebefe
- [ ] Optional: live in-game polling for the Game screen
- [ ] Spend caps and a daily cost log (TheRundown data points, Claude, Whisper)

## 3. Beta setup
- [ ] Set the GitHub Actions variables so the hosted site uses real Clerk + Supabase
- [ ] Check that Clerk dev login works on girardjustin1.github.io
- [ ] Invite-only sign-up (Clerk allowlist or restricted sign-up)
- [ ] A "21+ · for fun, not betting advice" note at sign-up
- [ ] Feedback button saves notes to Supabase so I can read them
- [x] Code-only login (email or phone), birthday 21+, @handle, PIN app lock, 30-day sessions
- [ ] Installable on phones (web app manifest + icons)

## 4. Polish
- [x] ROAR rebrand: wordmark, Welcome screen, brand voice
- [x] Account & settings, Saved, new global nav
- [ ] Notifications for new bets, line moves and results
- [ ] Accessibility pass on every screen

## Not doing (public-launch only)
Custom domain, Clerk production instance, sportsbook affiliate deals, state geofencing,
licensing handicappers' content, comment moderation tools, native iOS app.
