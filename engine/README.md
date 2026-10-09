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

## Other scripts

- `pnpm check-keys` — checks each API key works (statuses only).
- `pnpm e2e-auth` — signs a throwaway Clerk user in against Supabase's access rules.
