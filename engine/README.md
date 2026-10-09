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
```

- **extract** (`src/extract.ts`) reads a transcript (YouTube captions in
  `../episodes/captions/` or a saved `.md`) and writes every bet said on air: who, own /
  guest / lean, bet type, legs, quote, timestamp `t`, reasons and a confidence.
- **match** (`src/match.ts`) finds each leg's game on TheRundown (fixing home/away if the
  transcript had it backwards) and prices it at DraftKings, FanDuel, BetMGM and Caesars:
  closing prices for finished games, current main lines otherwise. Parlay legs are priced
  by the market their selection implies (ML / spread / total / prop). It retries on HTTP 429.
  Props without a mapped market (receptions, sacks, first TD…) stay `ambiguous`.
- **load** (`src/load.ts`) writes `episodes`, `moments` (one per distinct `t`),
  `bet_ideas`, `bet_legs`, `idea_reasons`, `line_snapshots` and one `ingest_jobs` row.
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
  - **Idempotent:** re-loading an episode deletes its moments (cascading to ideas, legs,
    reasons and snapshots) and inserts fresh rows. Inputs are validated first; on a
    PostgREST error the episode's rows are removed and a `failed` ingest job is recorded.

Load everything that has been matched:

```bash
for f in out/*.matched.json; do pnpm load "${f%.matched.json}.bets.json"; done
```

## After the games: grade, and fix old prices

```bash
pnpm grade --dry-run   # TheRundown scores + play-by-play → what each idea would be graded
pnpm grade             # writes bet_legs.result, bet_ideas.result / graded_at (only rows that change)
pnpm rematch --dry-run # stored spread/total lines the old matcher got wrong, and their fix
pnpm rematch           # re-prices only those book lines (replaces those line_snapshots rows)
pnpm test              # unit tests (node --test)
```

- **grade** (`src/grade.ts`) uses the same rules as the app's live tracker
  (`web/src/domain/game.ts`): spread / total at the stated line (push on the number),
  moneyline (tie = push), rec / rush / pass yards from counted plays, anytime TD = the
  player is `scorer` on a touchdown play. Teasers and parlays: any lost leg loses; a
  pushed or void leg drops out. Anything it can't grade for certain stays `pending` and
  the reason is printed (period bets, team totals, receptions, a player missing from the
  play-by-play, no stated line with books on different numbers…).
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
   sources are listed and skipped — X ingestion isn't built yet. Which tab and which hosts
   each show has is in `YOUTUBE_SHOWS` in `sources.ts`.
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

### Turning on the schedule (owner)

The workflow is `workflow_dispatch` only, and a **dry run** unless the repository variable
`INGEST_ALLOW_SPEND` is exactly `true`. Its job summary shows the same table as the
terminal. To turn it on:

```bash
R=girardjustin1/handicap-follower
gh secret set THERUNDOWN_API_KEY        -R $R   # each prompts for the value; nothing is echoed
gh secret set ANTHROPIC_API_KEY         -R $R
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
- Re-loading an episode (`pnpm load` on the same video) deletes and re-inserts its ideas,
  so reviews of that episode are lost (the log keeps them, keyed by the old idea ids).

## Other scripts

- `pnpm check-keys` — checks each API key works (statuses only).
- `pnpm test` — unit tests (`src/*.test.ts`, `node --test`).
- `pnpm e2e-auth` — signs a throwaway Clerk user in against Supabase's access rules.
