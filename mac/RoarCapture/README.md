# ROAR Capture

A menu-bar app (no Dock icon) that keeps the **Discord notifications this Mac already shows**
for the pick channels you choose, so `pnpm discord-import` (engine) can turn them into ROAR
bet ideas. It is for channels you can read but don't run (no bot possible).

What it does **not** do: log in to Discord, control or automate Discord, read Discord's app
storage or cache, or call Discord's API. It only reads notifications macOS has put on screen
(or, with Full Disk Access, macOS's own notification database).

## Build and install

Needs Xcode 27 (Swift 6.4). From this folder:

```bash
scripts/build-app.sh             # → build/RoarCapture.app (release, ad-hoc signed, bundle id app.roarbet.capture)
scripts/build-app.sh --install   # …and copies it to /Applications (quits a running copy first)
open /Applications/RoarCapture.app
swift test                       # unit tests: title formats, filter, dedupe, store/CSV, plist + DB decoding, AX trees
```

**Signing and permissions.** macOS remembers Accessibility and Full Disk Access by the app's
signature. The build signs ad-hoc with a designated requirement of just the bundle id, so a
rebuild *should* keep the permission — but macOS may still ask again after a rebuild (this is
not verified yet). If capture stops after a rebuild: System Settings › Privacy & Security ›
Accessibility, select ROAR Capture, click **–**, then **+** and add `/Applications/RoarCapture.app`
again. For the most stable setup, sign with your Apple Development certificate:
`SIGN_IDENTITY=<SHA-1 from "security find-identity -v -p codesigning"> scripts/build-app.sh --install`.

## Grant permissions (one time)

1. **Accessibility (required).** On first launch macOS asks "ROAR Capture would like to control
   this computer using accessibility features" → **Open System Settings**. (Or menu bar icon ›
   **Grant Accessibility…**.) In Privacy & Security › Accessibility, turn **ROAR Capture** on
   (if it isn't listed: **+**, choose `/Applications/RoarCapture.app`, Open). The menu's status
   changes from "Needs permission" to "Capturing" within 2 seconds — no restart needed.
2. **Notifications (for the test only).** The first "Send test notification" asks "ROAR
   Capture would like to send notifications" → **Allow**. Style must be **Banners** (System
   Settings › Notifications › ROAR Capture).
3. **Full Disk Access (optional, strategy B).** Menu › **Grant Full Disk Access…** → turn on
   ROAR Capture → quit and reopen the app. Without it the menu says strategy B is "not readable".
4. **Discord.** In Discord, the server's notification setting must be **All Messages** for the
   pick channels (and not muted), and Discord must be allowed to show notifications
   (System Settings › Notifications › Discord › Allow, Banners).
5. **Launch at login**: toggle it in the menu (needs the app in /Applications).

## First real test

1. Menu › **Send test notification**. A banner "TestCapper (#nfl-picks, ROAR Test)" appears and
   "Last:" shows it within a couple of seconds (test notifications are kept for 2 minutes after
   you send one, and never reach the engine).
2. Headless: `/Applications/RoarCapture.app/Contents/MacOS/RoarCapture --self-test` exits 0
   ("PASS") or 1 with the exact reason. Run from Terminal, macOS checks **Terminal's**
   Accessibility permission, not the app's; to test the app's own permission run
   `open -W /Applications/RoarCapture.app --args --self-test` and read the log.
3. Wait for (or ask for) a real post in `#🏈-nfl-picks`, with Discord in the background (see
   *What isn't captured*). The menu's "Captured today" goes up; the log shows the raw strings.
4. `cd engine && pnpm discord-import --dry-run` lists it with its raw author / channel / server
   names. Check the author mapping in `engine/src/discord-sources.ts`, then
   `pnpm discord-import --spend --max-usd 0.5`; the ideas land in the review queue.

## What it captures

* **Strategy A — Accessibility (primary).** Watches Notification Center
  (`com.apple.notificationcenterui`) with an AXObserver plus a 1-second poll, and reads each
  banner — and the Notification Center list whenever it is open — off its accessibility tree:
  title, subtitle, body (and the posting app, when macOS says). Read only: nothing is clicked or
  dismissed. On macOS 27 a banner is `AXGroup` subrole `AXNotificationCenterAlert` with texts
  labelled `title` / `body` and **no app name**; a notification from an unknown app is kept only
  when its title has Discord's server-message shape ("Author (#channel, Server)") and the channel
  is in your list (stored as Discord with `app_inferred: title-shape` in `raw`).
* **Strategy B — notification database (needs Full Disk Access).** Every 30 s it looks for the
  `usernoted` SQLite database under `~/Library/Group Containers/group.com.apple.usernoted/`
  (found by its header, not a fixed path), copies it to a temp folder, finds Discord's records
  and decodes their plists (binary plist or NSKeyedArchiver). If the format is unknown or
  encrypted, the menu and log say so and A carries on.
* **Parsing.** Discord titles are parsed defensively — "Author (#channel, Server)",
  "Author (thread, #channel)", "#channel (Server)" + "Author: text", channel in the subtitle —
  and the raw strings and the shape recognised are stored with every row.
* **Channels.** By default it keeps channels whose name contains **nfl, nba, wnba, mlb or picks**
  (whole words; case, emoji and "#" ignored, so `#🏈-nfl-picks` matches). Edit the list in the
  menu. Notifications show channel names, not ids.
* **Dedupe.** sha256(app + title + body + minute) is unique, and the same app/title/body within
  15 minutes is one message (A and B seeing the same banner, or a banner seen on every poll).

## What isn't captured

* **Images** (bet-slip screenshots) — notifications carry text only.
* Messages in **muted** channels/servers, or when Discord's notification setting isn't All Messages.
* Messages in the channel you're **looking at** in Discord (Discord doesn't notify for the focused channel),
  and anything while a **Focus / Do Not Disturb** mode hides banners (strategy B can still see those).
* **Long messages may be cut short** — macOS / Discord truncate notification text.
* Edits and deletions after posting, reactions, embeds' contents.
* Anything while the Mac is asleep, logged out, or ROAR Capture isn't running (B can backfill
  what's still in the notification database).

## Privacy

Everything stays on this Mac in `~/Library/Application Support/ROAR Capture/messages.sqlite`
(menu › **Open data folder**) until `pnpm discord-import` syncs it to ROAR's Supabase project.
Only notifications from **selected channels** are stored; everything else is dropped in memory
(the log notes "skipped … channel not in the filter" with the title only). The log is
`~/Library/Logs/ROAR Capture/capture.log` (bodies truncated). **Export CSV…** writes the kept
rows of the selected channels.

## Troubleshooting

* **"Needs permission" won't go away** — see *Signing and permissions*; remove and re-add the app.
* **Nothing captured** — Menu › "Debug: log Notification Center trees", send a test notification,
  then Open log: the tree shows what macOS exposes. `RoarCapture --dump-ax` prints the current
  tree from Terminal. Check Focus mode, Discord's notification settings and the channel list.
* **Strategy B** — `RoarCapture --check-db` prints whether the database is readable.
* **Self-test says notifications aren't allowed** — System Settings › Notifications › ROAR
  Capture › Allow Notifications, style Banners.
* Reset settings: `defaults delete app.roarbet.capture`.
