# engine

Turns a show into bet ideas in Supabase. Node 25 runs the `.ts` files directly; keys come
from `../.env` (`ANTHROPIC_API_KEY`, `THERUNDOWN_API_KEY`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`). Scripts print statuses and counts, never keys.

## Pipeline: extract → match → load

```bash
cd engine
pnpm extract <transcript> [--aired YYYY-MM-DD] [--dry-run]   # Claude API (costs money) → out/<videoId>.bets.json
pnpm match out/<videoId>.bets.json        # TheRundown (~1–9k data points) → out/<videoId>.matched.json
pnpm load  out/<videoId>.bets.json        # Supabase (secret key) — reads the .matched.json beside it
pnpm load  out/<videoId>.bets.json --dry-run   # what a (re)load would change; writes nothing
```

- **extract** (`src/extract.ts`) reads a transcript (YouTube captions in
  `../episodes/captions/` or a saved `.md`) and writes every bet said on air: who, own /
  guest / lean, bet type, legs, quote, timestamp `t`, reasons and a confidence.
- **match** (`src/match.ts`) finds each leg's game on TheRundown (fixing home/away if the
  transcript had it backwards) and prices it at DraftKings, FanDuel, BetMGM and Caesars:
  closing prices for finished games, current main lines otherwise. Parlay legs are priced
  by the market their selection implies (ML / spread / total / prop). Every TheRundown
  request of a process (this client, the live-games poller, the Edge Functions' client)
  waits its turn at one gate, 220 ms apart (`rundownGate` in
  `supabase/functions/_shared/rundown-client.ts`): the Pro plan refuses more than 5 a
  second per key. Processes sharing the key each have their own gate, so a refused call
  (HTTP 429) is still retried; the ledger line of a call that was refused first carries
  `retries`.
  A prop whose team or opponent the extractor didn't know ("Unknown") is found by its
  player instead: the day's games whose prop markets (`markets/participants`, free) list
  that player — exactly one game, or the leg stays unmatched (none / several are never
  guessed). TheRundown's teams replace the extractor's (rosters change).
  Player props are read by `src/props.ts` (see *Player props* below); a prop no market
  prices (sacks, "most receiving yards", a longest completion, an either/or) stays `ambiguous`.
- **load** (`src/load.ts`) writes `episodes`, `moments` (one per distinct `t`),
  `bet_ideas`, `bet_legs`, `idea_reasons`, `line_snapshots` and one `ingest_jobs` row.
  - Teams: TheRundown's names, with display abbreviations (`DISPLAY_ABBR` in `match.ts`:
    Raiders `LV` not `LAS`, Notre Dame `ND`, Ohio State `OSU`, `UNC`, Miami `MIA`). A team
    the show didn't name (the extractor's "Unknown") is stored as **null**, not a made-up
    `UNK`; the app shows it as TBD.
  - Handicapper comes from the channel in `episodes/captions/index.tsv` (Kostos →
    `kostos`, All In Sports → `allin`); episodes not in the index use the transcript title.
  - `started_at` is `release_timestamp` from `episodes/captions/starts.tsv` (live-stream
    start), else `timestamp`. A moment's `posted_at` is `started_at + t`.
  - `review_status` is `confirmed` when confidence ≥ 0.75 and the bet is not a lean,
    otherwise `needs_review`. `match_status` is `matched` when every leg found its game and
    at least one book priced it, `ambiguous` if any leg found its game but not a price,
    else `unmatched`.
  - A guest who is also a seeded handicapper (matched by exact name, e.g. Rob Pizzola,
    Danny Kanell, Femi Abebefe) gets `guest_handicapper_id`. Non-host leans keep the
    speaker in `guest_name`.
  - Inputs are validated first. On a PostgREST error only the rows this run inserted are
    removed (never ideas that were already there) and a `failed` ingest job is recorded.

### Re-loading an episode (upsert)

`pnpm load` on an episode that is already in Supabase **updates it in place**; it never
deletes and re-inserts. A reload of an unchanged file writes nothing ("0 change(s)").

- **Matching.** Each bet in the file is paired with a stored idea of the same episode by
  moment `t` + bet type + normalized selection(s) (+ who), compared with the extraction *as
  it was loaded* — so an idea the owner fixed in the review queue still matches (the first
  `review_log` row's `before` is the original). Looser passes then pair a bet whose type
  or line changed (same `t`, same games) and one whose `t` moved by ≤ 90 s.
- **Kept ideas keep their ids** (idea, moment and leg ids), so takes, replies, reactions,
  saves, notifications and `review_log` rows still point at them. `review_status`, the
  reviewer's edits (selection, stated line, price, bet type, attribution, guest) and
  `result` / `graded_at` are kept.
- **A material change** — bet type, attribution / guest, a selection, a stated line or
  price, teaser points, the number of legs or a leg's game — replaces the old extraction,
  puts the idea back to `needs_review`, resets its grade to `pending`, drops the changed
  legs' old prices, and adds a `review_log` row (`actor_id = 'engine:load'`, action
  `edit`) whose note says what changed. That row's `after` is the new baseline, so the
  same file loaded again is a no-op.
- **Everything else** from the file is synced in place: team names / abbreviations,
  kickoff, TheRundown event and market ids, confidence, reasons, moment text.
- **Prices are not re-added.** Once a leg is priced, its `line_snapshots` belong to
  `rematch` (fixes) and `refresh-lines` (history); a reload never puts the file's older —
  possibly wrongly priced — snapshot back. Only a leg that was never priced (no
  snapshots, no participant) takes the file's prices, e.g. after a re-match found its game.
- **Removed bets** are deleted, and moments left with no ideas. The plan lists each with
  its takes / notifications / saves (moments: replies / reactions / saves). Deleting an
  idea with takes, or a moment with replies or reactions, is **refused** (exit 2, nothing
  written) unless `--force`.
- `--dry-run` prints the plan — counts, every changed / removed idea and why, every leg
  field it would change — and writes nothing.

Load everything that has been matched:

```bash
for f in out/*.matched.json; do pnpm load "${f%.matched.json}.bets.json"; done
```

## Before the games: `pnpm refresh-lines`

```bash
pnpm refresh-lines --dry-run     # what moved (prints the moves; writes nothing)
pnpm refresh-lines               # insert the changed prices; write out/line-moves-<time>.json
pnpm refresh-lines --hours 24    # window (default 72 h)
pnpm refresh-lines --force       # also games checked < 2 h ago
```

- **Which bets:** confirmed, ungraded ideas (their ungraded legs) with a TheRundown event
  whose game starts in the next N hours.
- **Pricing:** the same as `match` for upcoming games — TheRundown's current main lines,
  the selected team's own participant, the stated line with its sign if a book offers it,
  else that book's main line.
- **Writes** one new `line_snapshots` row (`captured_at` = now) per leg and book whose line
  or price differs from that book's newest row (or that had none). Older rows stay as
  history. The app reads the newest row per book (`current_lines` for single bets, newest
  per leg + book for parlays / teasers), and so do `grade` and `rematch` now.
- **Line moves** (a changed book that had a price before) are printed and, on a real run,
  written to `out/line-moves-<time>.json` — `{ generated_at, window_hours, events_checked,
  events_skipped, datapoints, snapshots_inserted, moves: [{ idea_id, leg_id, book, from:
  {line, price}, to: {line, price}, selection, sport, matchup, starts_at, captured_at }] }`
  — for `pnpm notify` to turn into alerts. refresh-lines never writes notifications.
- **TheRundown budget:** one call per game (spread / moneyline / total together; props in
  a second call), a game checked < 2 h ago is skipped (`out/cache/refresh-lines/state.json`),
  and a response from the last 15 min is reused (`out/cache/refresh-lines/responses/`), so a
  dry run followed by a real run pays once. The first run (13 games, 27 legs) cost 158
  data points.

## During the games: the cloud poller, and `pnpm live-games` as its backup

The cloud polls: the Supabase Edge Function `live-games` (supabase/functions/live-games),
called by pg_cron every 2 minutes. The Mac's launchd job is the backup. Both run one
implementation, `supabase/functions/_shared/live-core.ts`, which the engine imports as is.

```bash
pnpm live-games --once --backup  # what launchd runs every 2 minutes: polls only if the cloud is quiet
pnpm live-games --once           # one pass now (unless the cloud holds the lease)
pnpm live-games --dry-run        # one pass: fetch and print what would be written (still billed)
pnpm live-games                  # keep polling every 2 minutes until nothing is live or near kickoff
pnpm live-games --event <id>     # one pass for one board event, whatever its kickoff (backfill / test)
pnpm live-games --event <id> --force  # … even if already final here (≈ 3 points: one event read)
```

- **Which games:** TheRundown events of confirmed ideas' legs, from 30 min before kickoff
  until final (or cancelled / postponed); dropped 8 h after kickoff. Finals are never polled again.
  Nothing due → no TheRundown call.
- **Writes** `games` (status, score, period, clock, down & distance, quarter scores, venue,
  TV) and `game_plays` (football play-by-play), upserted on their keys — idempotent. The app
  reads them (signed-in users) and follows Realtime; the Board shows live / final chips.
- **TheRundown budget:** plays are fetched with `after_sequence=<last stored>`, billed one
  point per new play and nothing when there are none. Outside football only the newest play
  is fetched (`limit=1`, for the score; not stored). The event (3 points) is read the first
  time, every 10 min, at a new period or an end-of-period / end-of-game play. One NFL game
  ≈ its plays (TB @ DAL: 184) + ~25 event reads ≈ 250–300 points; a 10-game Sunday ≈ 3,000.
  On the Mac, per-call costs go to `out/cache/rundown/ledger.jsonl`, per run to
  `out/live-games/runs.jsonl`, per game day to `out/live-games/day-YYYY-MM-DD.json`; in the
  cloud, each pass's summary is in the function log and `live_poller.last_pass`.
- **Republished games:** after a game ends TheRundown can republish its whole play-by-play
  under new sequence numbers (FSU @ LOU: 1–172 came back as 173–345; a forced re-read paid
  176 points for copies). Now a forced re-read of a final reads the event only (3 points);
  a new play repeating a stored one on (quarter, clock, team, type, text) is dropped, not
  written, and logged ("dropped N copies"); a fetch of nothing but copies — of a final game, or at least
  `REPUBLISH_MIN_COPIES` (20) of them — sets `live_game_state.plays_stopped_at` and that
  game's plays are not fetched again (event reads still move its score). A smaller re-send
  during a live game is dropped and plays keep being polled.
- **State is in the database** (migration `20261010180000_cloud_live_scores.sql`, service role
  only): `live_game_state` per event (last play sequence, last event read, error backoff
  2 → 30 min) and `live_poller` (the lease, `heartbeat_at` = the cloud's last successful
  pass, `mac_heartbeat_at`, `next_wake`, `last_pass`). Lost state restarts after the newest
  stored play.
- **Never two pollers at once:** a pass claims the `live_poller` lease (`live_poll_claim`,
  atomic) and on finishing keeps it 60 s more (`live_poll_release`). The interval
  (`LIVE_INTERVAL_MS`), the 5-minute healthy window (`CLOUD_HEALTHY_MS`) and the hold live
  in live-core.ts; a test checks the cron schedule, the plist and the gate against them.
- **The backup rule:** each Mac run reads `heartbeat_at`. A successful cloud pass in the last
  5 minutes → exit, no TheRundown call. Quiet longer → poll as the cloud would, from the same
  state. When the cloud comes back and finds the Mac holding the lease, the Mac stands aside
  for one run and the cloud takes over. A cloud pass without the TheRundown key never counts
  as healthy.
- **Cloud auth:** the function runs with verify_jwt off; pg_cron sends `x-live-games-token`, a
  random secret made inside the database and kept in Vault (`live_games_cron_token`), checked
  by `live_poll_check_token`. The function URL is in Vault too. `THERUNDOWN_API_KEY` is an
  Edge Function secret (Dashboard → Edge Functions → Secrets).
- **Schedule (Mac):** `~/Library/LaunchAgents/com.roar.live-games.plist` runs
  `~/Library/Application Support/ROAR/live-games-run.sh` every 120 s in the runner worktree.
  Versioned copies: `engine/launchd/` (edit there, copy to Application Support). It exits
  at once (no node, no API) unless `next-wake` has passed or is > 30 min old, takes a lock,
  runs `--once --backup`, and logs to `~/Library/Logs/ROAR/live-games-YYYY-MM-DD.log`. A
  runner from before the cloud poller has no `--backup`: then `live-games-gate.mjs` (installed
  beside the script) checks the heartbeat and holds the lease around the old engine's pass.

## Fixing stored team names: `pnpm fix-teams`

`pnpm fix-teams --dry-run` lists legs whose stored abbreviation isn't the display one
(`LAS` → `LV`, `NDAME` → `ND`, `OHST` → `OSU`, …) or whose team is a placeholder
("Unknown" / `UNK` → null); `pnpm fix-teams` fixes them. New loads already write them
right; run it after adding to `DISPLAY_ABBR`.

## After the games: grade, and fix old prices

```bash
pnpm grade --dry-run   # TheRundown scores + play-by-play → what each idea would be graded
pnpm grade             # writes bet_legs.result, bet_ideas.result / graded_at (only rows that change)
pnpm rematch --dry-run # stored spread/total lines the old matcher got wrong, and their fix
pnpm rematch           # re-prices only those book lines (replaces those line_snapshots rows)
pnpm rematch --props --dry-run   # never-priced props (receptions, N+ ladders, 2+ TDs…) it can price now
pnpm rematch --props             # price them (see Player props)
pnpm test              # unit tests (node --test)
```

- **grade** (`src/grade.ts`) uses the same rules as the app's live tracker
  (`web/src/domain/game.ts`): spread / total at the stated line (push on the number),
  moneyline (tie = push), rec / rush / pass yards from counted plays, anytime TD = the
  player is `scorer` on a touchdown play, and every prop in *Player props* below. Teasers
  and parlays: any lost leg loses; a pushed or void leg drops out. Anything it can't grade
  for certain stays `pending` and the reason is printed (period bets, team totals, sacks, a
  player missing from the play-by-play or box score, no stated line with books on
  different numbers…).
- **rematch** (`src/rematch.ts`) finds two kinds of bad stored line: *wrong side* (the
  stated line with its sign flipped, or the opposite sign of every other book when no
  line was said) and *off market* (an alternate more than 3 points from most other
  books, or a spread priced beyond ±200). A book at the stated line is never flagged.
- **match** prices the stated line only with its sign ("Eagles -3" is never priced at the
  Eagles +3); if a book doesn't offer it, that team's main line is used and
  `line_source: 'main'` says so. Books that flag no main line use the line nearest the
  other books' main.
- Closing lines and finished games are cached in `out/cache/rundown/` (re-runs cost no
  data points); `ledger.jsonl` there records each call's data points.

## Player props (`src/props.ts`)

One parser for the engine and the app: `web/src/domain/props.ts` is a byte-for-byte copy
(`props.test.ts` fails if they differ — edit the engine's and `cp` it). `parseProp(selection,
sport)` → `{ player, players, stat, op: over | under | atLeast, value, market, sport }`.

| Selection (real examples) | Stat | TheRundown market |
| --- | --- | --- |
| "CeeDee Lamb Over 5.5 Receptions", "DeVonta Smith 5+ Receptions" | receptions | 58 `player_receptions` |
| "Chris Olave 70+ Receiving Yards" | rec yds | 57 `player_receiving_yards` |
| "Jalen Hurts 20+ Rushing Yards" | rush yds | 53 `rushing_yards` |
| "… Over 266.5 Passing Yards" | pass yds | 51 `passing_yards` |
| "Jaylen Warren 100+ Rushing + Receiving Yards" | rush + rec yds | 299 `player_rushing_receiving_yards` |
| "Rome Odunze 20+ Yard Longest Reception" | longest reception | 962 `player_longest_reception` |
| "Aaron Rodgers Under 35.5 Longest Completion" | longest completion | — no market (graded only) |
| "Tyler Shough Over 35.5 Pass Attempts", completions, "Braelon Allen Over Rushing Attempts" | attempts | 300 / 296 / 959 |
| "Dak Prescott Over 1.5 Passing TDs" | passing TDs | 52 `passing_touchdowns` |
| "Sean Tucker Anytime TD" | TDs ≥ 1 | 55 `touchdowns` (yes-market) |
| "Derrick Henry To Score 2+ Touchdowns" (3+, 4+) | TDs ≥ N | 286 / 287 / 1543 (yes-markets) |
| "Kyle Pitts First Touchdown Scorer" | first TD | 49 `first_touchdown` (yes-market) |
| "D'Andre Swift or DeVonta Smith Anytime TD" | either scores | — no market (graded only) |
| "Nick Pivetta Over 4.5 Strikeouts" (MLB) | pitcher Ks | 19 `pitcher_strikeouts` |
| "Manny Machado 1+ Hits + Runs + RBIs" (MLB) | H + R + RBI | 966 `hits_runs_rbis` (hits 12, runs 17, RBIs 18, total bases 11) |
| "Paige Bueckers 15+ Points", "Angel Reese 12+ Rebounds" (NBA / WNBA) | points / rebounds | 29 / 35 (assists 39, 3-pointers 38, PRA 93, P+R 297, P+A 99, R+A 298, blocks 98, steals 34, turnovers 33) |

Not priceable (no TheRundown market): sacks ("Will Anderson Jr. Over Sacks" — only the
yes/no 1542 `player_to_record_a_sack`), "Most Receiving Yards in Game", longest completion,
either/or TDs.

**How TheRundown expresses them** (checked on real NFL, MLB and WNBA events, 2026-09-28 →
10-11, `GET /events/{id}/markets` and `/closing`): a player prop's participant is the player
(`TYPE_PLAYER`, joined on `participant.id`), and each line's value carries the side, `"Over
5.5"` / `"Under 5.5"`. The closing snapshot keeps every rung each book posted — main lines
(`is_main_line`) and the ladder. **"N+" is the `Over (N − 0.5)` rung of the same market**
(DeVonta Smith 5+ receptions = `Over 4.5`, Chris Olave 70+ = `Over 69.5`); there are no
separate milestone markets except the touchdown ones (286 / 287 / 1543), which are
yes-markets: one line with no value, the price is the bet. Ladder rungs are mostly at
FanDuel and Caesars; DraftKings and BetMGM often post only main lines.

**Pricing.** Over / Under: that side at the stated number, else the book's main line
(`line_source: 'main'`, as for spreads). "N+": **only** the `Over (N − 0.5)` rung — a book
without it stays unpriced, never priced at another rung (`propTarget`, `lineForBook(…, exact)`).
Yes-markets: their one line. Player names match without accents, dots or Jr./III
("Jeremy Pena" = "Jeremy Peña", "Luther Burden" = "Luther Burden III").

**Grading.** NFL from the play-by-play, counted plays only (a play wiped out by a penalty is
type `penalty`): receptions = `pass_reception` / `passing_touchdown` plays with the player as
`receiver`; longest reception / completion = the most yards on one of those (as receiver /
passer); rush + rec = both yardages; pass attempts also count `pass_incompletion` and
interceptions (sacks don't); N+ TDs = touchdown plays with the player as `scorer`; first TD =
the scorer of the game's first touchdown play. MLB and NBA / WNBA from TheRundown's player
box score, `GET /api/v2/events/{id}/players/stats?stats_ids=…&player_ids=…` (our key has
game, history and live stats access; filtered to the props' stats and players it costs a few
data points; final, complete boxes are cached on disk). "N+" wins at N or more (no push);
Over / Under push on the number; no line said → graded only when every stored book line
agrees. A player not in the play-by-play / box score, or a missing box-score row, stays
`pending` (never read as a zero).

**Backfilling old bets: `pnpm rematch --props [--dry-run]`.** Legs of `ambiguous` ideas that
were never priced and that props.ts can now price: one call per game and market (closing
prices once started — cached on disk, so a dry run then a real run pays once; current prices
otherwise), first `line_snapshots` rows inserted, the leg's market and participant ids set,
the idea `matched` once every leg has a price. `load` keeps a market id (and market label)
found this way when a reload's file has none. The first run (2026-10-09, 54 legs over 24
games) priced 49 legs (168 book lines) for 4,468 (dry run) + 901 (real run, current prices
again) data points; `pnpm grade` then graded 52 legs for 808.

## Alerts: `pnpm notify`

Writes the app's Inbox (`notifications`, service role). Run it after ingest and grade.

```bash
pnpm notify --dry-run              # what it would send; writes nothing
pnpm notify                        # since the last full run (24h on the very first)
pnpm notify --since 24h            # or 90m, 3d, an ISO time
pnpm notify --only-user user_…     # one Clerk user only — use this for tests
pnpm notify --no-daily             # skip The Daily ROAR
pnpm notify --line-moves <file|dir>  # default: out/line-moves-*.json (refresh-lines)
```

| kind | who gets it | words |
| --- | --- | --- |
| `new_call` | followers of the handicapper (and of a seeded guest) when an idea is **confirmed** — ungraded, not a lean, with a game still to start | "Kostos called Ravens +3.5." / "See the reasoning and current line." Several at once → "Kostos called 3 bets." |
| `result` | everyone who tailed it, when it's graded | "Final whistle: Ravens +3.5 won." Several at once → "Final whistle. Here's how your calls finished." + counts |
| `line_moved` | everyone who tailed it, from `out/line-moves-*.json` (optional) | "Line moved: Ravens +3.5 is +3 (-115) at BetMGM." / "It was +3.5 (-110). See the current line." |
| `daily` | each user who follows someone, once per US-Eastern day, only if there's something to count | "The Daily ROAR" / "Yesterday: 12 calls from the handicappers you follow. 8 calls finished — 5 won, 3 lost." |
| `mention` | **not written by notify**: a database trigger on `takes` / `replies` writes one row per ROAR user @mentioned in a public take or a reply (not the author), with `thread` = `take:<id>` / `moment:<id>` | "@tony mentioned you" / the post's first 140 characters |

- **Idempotent.** Each row has a `dedupe_key` (unique per user + kind) and `covers` (every
  idea / move / date a grouped row speaks for); anything already covered is never sent
  again, so overlapping windows and re-runs send 0.
- **Window.** `bet_ideas.confirmed_at` (kept by a trigger), `graded_at`, and the line-moves
  file's `generated_at`. Each run is a row in `notify_runs`; the next full run starts 10
  minutes before the last finished one. `--only-user` runs are tracked separately and never
  move the full-run cursor.
- Counts and copy only come from the database — nothing is estimated.

**In the scheduled script** (`~/Library/Application Support/ROAR/engine-run.sh`, owner's
machine — not in this repo), add one line after `pnpm -s grade` (it already runs in
`$RUNNER/engine`):

```bash
pnpm -s notify || echo "notify exited $?"
```

The runner checkout must include this commit (and the `alerts` migration must be applied).

## Lock-screen alerts: `pnpm push`

Sends the Inbox rows `notify` just wrote as Web Push to every device that turned
notifications on (app: Account › Notifications → `push_subscriptions`), honoring each
person's switches (`profile_settings.push_new_call / push_results / push_line_moves /
push_daily / push_mentions`; daily is off by default). It also sends the `mention` rows the
database writes on its own; a mention opens its thread (`#/thread/take/<id>`), each one its
own alert (tag `mention:<id>`). Uses the `web-push` library with the VAPID keys in
the repo-root `.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`); the app
gets the public key as `VITE_VAPID_PUBLIC_KEY`.

```bash
pnpm push --dry-run                      # what it would send; writes nothing
pnpm push                                # every row not pushed yet
pnpm push --only-user user_…             # one Clerk user only — use this for tests
pnpm push --max-age 6h                   # older unpushed rows are marked done, not sent (default 6h)
pnpm push --test --only-user user_…      # a sample alert to that person's devices (no Inbox row)
```

- **Idempotent.** Each row is claimed (`notifications.pushed_at`) before it's sent, so a
  re-run (or two at once) sends nothing new. `push_devices` records how many devices it
  reached (0: kind switched off, no device, or too old).
- A device only gets alerts written after it was turned on.
- **Pruning.** A 410 from the push service deletes the subscription. A 404 does too, unless
  the device is minutes old (FCM can 404 a brand-new registration). Any other failure is
  counted, and the device is deleted after 10 in a row.
- Lock-screen copy is the Inbox copy without the closing period: "Kostos called Ravens
  +3.5" / "See the reasoning and current line." A tap opens the same place the Inbox does.

**In the scheduled script**, add one line right after the notify line:

```bash
pnpm -s push || echo "push exited $?"
```

The runner checkout needs this commit, `pnpm install` in `engine/` (adds `web-push`), the
three `VAPID_*` lines in its `.env`, and the `push_notifications` migration.

## Automation: `pnpm ingest`

One command finds new episodes on the followed channels and pushes each through
captions → extract → match → load. `.github/workflows/ingest.yml` runs the same command
on GitHub Actions.

```bash
cd engine
pnpm ingest                         # dry run (default): what's new and what it would cost
pnpm ingest --run                   # free steps for real (captions, match, load); refuses paid ones
pnpm ingest --spend --max-usd 3     # everything, including Claude extract and Whisper, up to $3
pnpm ingest --only QMPmuMBylD8      # one video (even if it's older than the window)
pnpm ingest --since 7d              # window: 14d default; also 48h, 2w, YYYY-MM-DD
pnpm test                           # discovery, dedupe and budget tests (node:test)
```

**How it works** (`src/ingest.ts`, with `sources.ts`, `discover.ts`, `budget.ts`, `whisper.ts`):

1. **Sources** come from Supabase `handicapper_sources` (project `onrsnvfdrmdabdfpbmfv`
   only — any other `SUPABASE_URL` is refused). YouTube: Kostos `@TheKostos/streams`,
   All In Sports `@Cousins_AllIn/videos` (weekly; its Shorts are skipped for now). X
   sources: see *Picks posted on X* below. Which tab and which hosts each show has is in
   `YOUTUBE_SHOWS` in `sources.ts`.
2. **Discover**: `yt-dlp --flat-playlist` on the latest 15 of each channel (`--limit`).
   Anything already in `episodes.external_id`, or whose latest `ingest_jobs` row is `done`
   or `permanent_failure`, is skipped. The rest get a full metadata lookup (free) for the
   exact air time; anything before `--since` is dropped.
3. **Captions**: English auto-captions as json3 into `episodes/captions/<id>.en(-orig).json3`
   (free), plus the video's `index.tsv` / `starts.tsv` rows. A stream that is live, still
   processing, or under 6 hours old without captions is `waiting_for_captions` — tried
   again next run. A finished one with no captions is `needs_whisper` (paid, `--spend`
   only): the audio is fetched and transcribed by Whisper into `<id>.whisper.json3`.
4. **Extract → match → load**: the same CLIs as by hand — `extract.ts <captions> --aired
   <ET date> --host "<hosts>"`, `match.ts out/<id>.bets.json`, `load.ts out/<id>.bets.json`.
   Each step is recorded on the video's `ingest_jobs` row (`stage`, `failed_step`,
   `attempts`, `error`, `est_cost_usd`, `cost_usd`, tokens). A failure on one video never
   stops the others; after 3 failures a video is marked `permanent_failure` and skipped
   until that flag is cleared. Re-running continues where it stopped: the next step is
   whatever is missing (caption file → `out/<id>.bets.json` → `.matched.json` → episode).

A dry run spends nothing and writes nothing to Supabase. It does fetch captions (free) and
count tokens with Anthropic's token counter (free), so its estimates come from the real
transcript and a later `--spend` run is ready to go.

**The budget cap.** Paid steps are refused unless `--spend` (or `INGEST_ALLOW_SPEND=1`) is
given. With it, every paid call is checked first: *spent so far this run + this call's
estimate* must stay within `--max-usd` (default **$2.00**), or the video is left `queued`
for the next run. Episodes go oldest first, so a backlog clears in air order. Estimates use
claude-opus-5-5 pricing ($4 / MTok input, $20 / MTok output; thinking bills as output):
input tokens are counted exactly; output tokens are the input × the mean output/input
ratio of that show's past runs (`out/*.bets.json` and `ingest_jobs` token columns), or
× 0.4 when there is no history (above the highest ratio seen). Whisper is $0.006 a minute.
After each call the real cost (from the API's usage) replaces the estimate. The cap is
checked *before* a call, so one call can come in a little over its estimate; it can never
start a call the cap doesn't cover.

**What it costs.** The October batch was 10 episodes for $3.52 (≈ $0.35 each): a
three-hour Kostos stream is $0.30–0.54 (mean $0.37), an All In Sports weekly show ≈ $0.25.
A normal week (five Kostos streams + one All In) is about **$2**, ≈ $9 a month. A show that
needs Whisper adds about $1.10 per three hours of audio. TheRundown uses ~1–9k data
points per episode.

### Picks posted on X (`src/x.ts`)

`pnpm ingest` reads the X accounts first (`--sources x` for only X, `--sources youtube` to
skip it; `--only <videoId>` skips X). Only the accounts in `X_ACCOUNTS` (x.ts) are read —
@TheKostos (19860307) and @FemiAbebefe (1898745205); other X sources are listed and skipped.

1. **Read** (`X_BEARER_TOKEN`, no Claude spend): `GET /2/users/:id/tweets` with
   `since_id = handicapper_sources.cursor` (the first read uses the `--since` window),
   `exclude=retweets,replies` (the account's own threads still come back), up to 100 posts
   per account per run, newest kept if there are more. Long posts are read whole
   (`note_tweet`), t.co links expanded, links to the post's own media dropped. HTTP 429 waits
   for `x-rate-limit-reset` (≤ 15 min, twice); 5xx backs off. One call per account when
   nothing is new.
2. **Extract** (paid, `--spend` only, under `--max-usd`): one request per account for all
   its new posts — extract.ts's model and settings (claude-opus-5-5, effort high, structured
   output, server-side fallbacks) and its bet schema with `post_id` in place of `t`. Posts
   that name no bet produce nothing. **Quote posts are kept**: the quoted text is context,
   and a bet in it counts only if the owner adopts it ("tailing", "love this").
   **Photos** are not sent at first; when a post's words point to a pick in its photo the
   model lists it in `image_checks`, and a second small request reads just those photos
   (≤ 8; ~1.6k tokens each). Its worst case is reserved against the cap before the first
   request. Videos are not transcribed. Output: `out/x/<slug>-<newest post id>.bets.json`
   (a *batch*; a post in any batch file is never sent to Claude again).
3. **Match + load**: `match.ts` on the batch, then each post that names a bet becomes one
   **X moment** — `source_kind 'x'`, no episode (the schema already allows it), `t_seconds`
   null, `external_id` = post id, `post_url` = `https://x.com/<handle>/status/<id>`,
   `posted_at` = the post's `created_at`, text = the post — with its ideas planned by
   load.ts exactly like an episode's: confirmed at confidence ≥ 0.75 and not a lean, else
   needs_review; a reload is the same upsert (ids, review decisions and grades kept; an
   unchanged batch is 0 changes).
4. **Cursor**: moves to the newest post read once every post read is loaded (or already
   a moment). Each batch is an `ingest_jobs` row (`source_kind 'x'`, `external_id` = batch
   id) with its tokens and real cost; a batch that fails 3 times is `permanent_failure`.

Estimates: input tokens counted exactly (including the schema, ~1.5k); output = the mean
ratio of past X batches, never below 4k tokens. The first real run (2026-10-09, last 3 days:
32 + 31 posts, no bets in them) cost $0.047 — about $0.02–0.03 per account per run.

#### Cody Brown is checked in the cloud (`x-checks`)

The code above lives in `supabase/functions/_shared/` (x-core, claude-core, match-core,
load-core, notify-core, push-core; x.ts, extract.ts, match.ts, load.ts, notify.ts and push.ts
re-export it), so the `x-checks` Edge Function runs the same pass as the Mac:
`_shared/x-check.ts` `xCheckPass` — read since the cursor → Claude only if there are new
posts → match → load → `new_call` Inbox rows → (function only) Web Push for unsent rows.

- **When:** `X_CHECK_SCHEDULE` in x-check.ts — Cody every 15 min at :03/:18/:33/:48 from
  8:33 AM to 5:03 PM ET, plus hourly at :03 from 7 AM to 11 PM ET. pg_cron calls the function
  at `X_CHECK_CRON` (`3,18,33,48 * * * *`, UTC) and the function decides from the ET clock,
  so EDT/EST need nothing. Femi and Kostos stay on the Mac's nine runs.
- **Caps** (`X_CHECK_CAPS`): Claude ≤ $0.50 per pass and ≤ $3 per ET day across cloud passes;
  TheRundown ≤ 6,000 data points per pass and ≤ 20,000 per day (`x_check_spend`). Claude
  calls are checked on their estimate before they're made; TheRundown stops making calls once
  the pass cap is spent. Over a cap → skipped and logged, the cursor stays.
- **One at a time, one cursor:** `x_check_state` holds a lease per account
  (`x_check_claim` / `x_check_release`); both sides use `handicapper_sources.cursor` under it.
  Extractions are kept in `x_batches`, so a post goes to Claude once even if matching or
  loading has to retry.
- **The Mac as backup:** `pnpm ingest` skips Cody while the cloud is healthy — a cloud tick in
  the last 35 min (`X_CHECK_LEASE.cloudHealthyMs`) and no `failing_since`. A due cloud pass
  that fails, hits a cap or lacks a key sets `failing_since`; a quiet cloud stops ticking.
  Either way the Mac's next run checks Cody with the same pass, under this run's `--max-usd`.
- **Function call:** `POST /functions/v1/x-checks` with `x-x-checks-token` (Vault
  `x_checks_cron_token`). `{}` = the cron call; `{"dry_run": true}` = read X and count tokens
  only (no Claude, TheRundown or writes); `{"slug": "codybrown", "force": true}` = a real pass
  now. Secrets: `X_BEARER_TOKEN`, `ANTHROPIC_API_KEY`, `THERUNDOWN_API_KEY`, and for push
  `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- Migration `20261010210000_cloud_x_checks.sql` (service role only) creates the job paused.

### Picks posted in Discord (`src/discord-import.ts`)

> **Off since Oct 20:** the owner dropped Discord as a source (Cody Brown's picks come from X only).
> `discord-import` is no longer in `engine-run.sh`, and the imported Discord post was removed
> (migration `20261020170000_remove_discord_picks.sql`). The code stays, unscheduled.

Discord channels the owner can read but doesn't run (Cody Brown's server, no bot possible)
reach ROAR through **ROAR Capture**, a menu-bar app on the owner's Mac (`mac/RoarCapture`,
see its README) that keeps the Discord notifications macOS already shows. It never logs in
to Discord or calls its API. `pnpm discord-import` takes it from there:

```bash
pnpm discord-import --dry-run                 # what it would sync / extract / load, and the cost; writes nothing
pnpm discord-import                           # free steps for real: sync rows, load stored extractions
pnpm discord-import --spend --max-usd 0.5     # also extract new messages with Claude (cap; default $0.50)
pnpm discord-import --db <file> --dry-run     # another SQLite file, e.g. the fixture below
pnpm discord-import --since 3d                # window on captured_at (default 14d) …
pnpm discord-import --cutoff 2026-09-28       # … never before this date (US Eastern; default DISCORD_CUTOFF)
pnpm discord-import --host <slug>             # file unmapped authors under this handicapper (tests)
```

1. **Read** `~/Library/Application Support/ROAR Capture/messages.sqlite` read-only
   (`node:sqlite`). Only rows whose channel name matches `DISCORD_CHANNELS` in
   `src/discord-sources.ts` (Cody Brown's nfl / nba-wnba / mlb / soccer / other *picks*
   channels, by name words — notifications show names, not ids), captured after the cutoff.
   ROAR Capture's own test notifications are skipped. Every run prints each **raw author /
   channel / server name** it saw and who it maps to, so the mapping can be checked.
2. **Sync** each row into `captured_messages` (unique `hash` from the app; service role only;
   migrations `discord_source_kind` + `captured_messages`). The engine keeps its own state there —
   the app's database is never written.
3. **Extract** (paid, `--spend`): one request for all new messages (≤ 60), x.ts's short-post
   path — same model, settings and bet schema, a message id in place of a post id. The result
   is stored on each row (`bets`, `image_check`), so a message is never sent twice. Slip
   images are never in a notification; a message whose pick is only in its image is listed in
   `image_check` and produces no bet.
4. **Match** with `match.ts` (`out/discord/<batch>.matched.json`; stored on the row as `matched`).
   A stored message that isn't loaded yet and has a leg that didn't find its game is
   **matched again** on later runs from its stored extraction (no Claude), capped by
   `--max-datapoints` (default 3,000; the estimate is printed first, and a dry run never
   calls TheRundown).
5. **Load** one moment per message with a bet: `source_kind 'discord'`, `external_id
   'discord:<hash>'`, no post URL, `source_label` = `#channel`, `posted_at` = delivered time
   (or captured time). Attribution (`discord-sources.ts`): an author mapped to a handicapper
   ("Cody", "Cody Brown", "CodyBrownBets" → `codybrown`) is that handicapper's own bet; anyone
   else is the channel host's (`codybrown`) **guest**, `guest_name` = the author. **Every
   Discord idea starts `needs_review`.** A channel with no host and an unmapped author leaves
   the row `needs_mapping` (extraction kept, nothing loaded). Re-runs are the same idempotent
   upsert as X (0 changes when nothing is new). Grade, notify and push treat these ideas like
   any other once reviewed. A bet that can't load (a leg with no team and no game found) is
   skipped and noted on the row's `error`; the message's other bets still load.

Cost: the fixture run (3 messages) was 2,785 input / 938 output tokens, **$0.03**. The
estimate floors output at 4k tokens (~$0.09 for a small batch).

Fixture (fake people and picks): `sqlite3 /tmp/roar-fixture.sqlite < src/fixtures/discord/messages.sql`.

**In the scheduled script** (`~/Library/Application Support/ROAR/engine-run.sh`), after the
ingest line (needs this commit in the runner worktree and both migrations — applied):

```zsh
echo "--- discord-import"
pnpm -s discord-import --spend --max-usd 0.5 || echo "discord-import exited $?"
```

### Turning on the schedule (owner)

The workflow is `workflow_dispatch` only, and a **dry run** unless the repository variable
`INGEST_ALLOW_SPEND` is exactly `true`. Its job summary shows the same table as the
terminal. To turn it on:

```bash
R=girardjustin1/handicap-follower
gh secret set THERUNDOWN_API_KEY        -R $R   # each prompts for the value; nothing is echoed
gh secret set ANTHROPIC_API_KEY         -R $R
gh secret set X_BEARER_TOKEN            -R $R   # X posts (x.ts)
gh secret set OPENAI_API_KEY            -R $R
gh secret set SUPABASE_URL              -R $R   # https://onrsnvfdrmdabdfpbmfv.supabase.co
gh secret set SUPABASE_SERVICE_ROLE_KEY -R $R   # the sb_secret_… key
# optional — only if YouTube asks the runner to "sign in to confirm you're not a bot":
gh secret set YTDLP_COOKIES -R $R < cookies.txt   # a Netscape cookies.txt export

gh workflow run ingest.yml -R $R                    # try a dry run; read the job summary
gh variable set INGEST_ALLOW_SPEND --body true -R $R  # allow spending (cap: max_usd input, $2 default)
```

Then uncomment `schedule` in `.github/workflows/ingest.yml` (11:00 and 23:00 UTC) and
merge it to `main`. To stop spending at any time: `gh variable delete INGEST_ALLOW_SPEND -R $R`.

On Actions, captions and `engine/out` are kept between runs in the Actions cache (so a
paid extraction that failed to load is never paid for twice), and each run's outputs and
`.tsv` rows are uploaded as an artifact for 14 days — the runner doesn't commit them back.

## Review queue admins: `pnpm make-admin`

The app's review queue (Account → Review queue, `#/review`) lets an admin confirm, fix or
reject the bet ideas `load` marked `needs_review`. Admins are rows in `public.admins`
(Clerk user ids); nobody can read or write that table from the app — only this script,
with the secret key.

```bash
pnpm make-admin you@example.com            # or a phone: "(201) 555-0100" / +12015550100 / a user_… id
pnpm make-admin --list                     # who's an admin (name · email/phone · Clerk id)
pnpm make-admin --remove you@example.com
```

- It looks the person up in Clerk (`CLERK_SECRET_KEY`), so **sign up in the app first**;
  if there's no account yet it says so and changes nothing.
- Reload the app afterwards: the Account page asks `is_admin()` when it opens.
- Every review action is audited in `public.review_log` (who, when, `before` / `after`
  snapshots of the editable fields). Read it with the secret key, e.g.
  `GET /rest/v1/review_log?order=created_at.desc`. Undo in the app restores `before`.
- Re-loading an episode (`pnpm load` on the same video) keeps its ideas' ids and review
  decisions; an idea whose extraction materially changed goes back to `needs_review`
  with an `engine:load` row in `review_log` saying why (see *Re-loading an episode*).

## Other scripts

- `pnpm check-keys` — checks each API key works (statuses only).

### The scheduled run on the owner's Mac

Versioned copies of both scripts live in `engine/launchd/` (edit there, then copy to
`~/Library/Application Support/ROAR/`):

- `engine-run.sh` (launchd `com.roar.engine`, 9 times a day): ingest, grade, refresh-lines,
  notify, push.
- `captions-run.sh` (launchd `com.roar.captions`, every 15 minutes, quiet 1–8 AM):
  `ingest --spend --max-usd 2 --x-daily-usd 10`, then `notify --no-daily` and `push`. A show
  is imported within ~15 minutes of YouTube publishing its captions (a live stream gets them
  some time after it ends), and an X post within ~15 minutes of going up, instead of waiting
  for the next full run. Same one-time cost per episode or batch; listing channels is free.

`--x-daily-usd 10` (both scripts): X extraction stops for the day (US Eastern) once that
day's X batches have cost $10 (their `ingest_jobs.cost_usd`); the next morning it picks up
the posts that waited. YouTube keeps each run's `--max-usd` cap.

Both take `engine.lock`, so they never run at once. The full run waits up to 20 minutes for
the watcher; the watcher skips its turn while a full run is going. A YouTube rate limit
(HTTP 429) is not a strike against a video (`failureRecord`): it is simply tried again, and
captions are asked for one track at a time if both at once is refused (`CAPTION_TRIES`).

A show can skip the wait for YouTube's captions: `whisperAfterMin` in `YOUTUBE_SHOWS`
(src/sources.ts) sends a stream to Whisper that many minutes after it ends, even while YouTube
is still processing it (`post_live`). Nick Kostos's show is set to 10: YouTube took ~13 hours
to caption his 3-hour streams, so his picks landed overnight. The audio is the low-bitrate
track fetched 8 fragments at a time (`fetchAudio`): ~5 minutes for a 3-hour stream still in
processing, ~$1.10 of Whisper.

Install or update the watcher:

```zsh
cp engine/launchd/{engine-run.sh,captions-run.sh} ~/Library/Application\ Support/ROAR/
cp engine/launchd/com.roar.captions.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.roar.captions.plist
```

`~/Library/Application Support/ROAR/engine-run.sh` (launchd `com.roar.engine`) runs
`ingest` then `grade` in the `engine-runner` worktree. To keep prices current and feed
line-move alerts, add this after the `grade` line (the script is not in the repo; edit it
by hand once this is merged and the runner worktree is moved to it):

```zsh
echo "--- refresh-lines"
pnpm -s refresh-lines || echo "refresh-lines exited $?"
```

It is cheap to run every time: games checked in the last 2 hours are skipped.
- `pnpm test` — unit tests (`src/*.test.ts`, `node --test`).
- `pnpm e2e-auth` — signs a throwaway Clerk user in against Supabase's access rules.


### make-admin and the Clerk instances
`pnpm make-admin <email-or-phone>` looks people up in the **production** Clerk instance (`CLERK_SECRET_KEY_PROD` in `.env`, the www.roarbet.app accounts). Add `--dev` for an account on the development instance (localhost and Vercel previews), which uses `CLERK_SECRET_KEY`.
