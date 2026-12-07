# Launch ads and posters

Eight static pieces, 4:5 (2160 × 2700 px). Four launch ads, one per product story: the call, the line, tail or fade, the record. Four posters on the hard states: a parlay graded leg by leg, a line that moved, a reading the engine was unsure of, a guest's pick.

Each ad is three layers:

1. **Backdrop** (`bg-*.jpg`): abstract brush art generated with Higgsfield. No people, no text, no devices.
2. **Phone** (`*.webp`): a real story from the Storybook, captured with `web/scripts/capture-hub-screens.mjs` and rendered on an iPhone 18 Pro with ls.graphics (same recipe as `web/src/docs/hub/devices/README.md`, 2000 px long edge).
3. **Logo and type**: the ROAR wordmark, Inter and JetBrains Mono, laid out in `ad.html`.

Nothing in the interface is redrawn by AI, so every number on a screen is the app's own.

## What is real and what is ideal

The ads show the interface at its fullest. The picks, quotes, timestamps and book prices are real.
The votes, comments and takes are illustrative, because the beta was small.

| Ad | Story | Real | Illustrative |
| --- | --- | --- | --- |
| The call | `screens-feed-bet-idea--idea-not-voted` | The pick, the quote, the timestamps | Votes, comment count |
| The line | `screens-feed-bet-idea--idea-real-ideal`, scrolled | The number said on air (+6.5) and the three book prices (+7.5) | The two takes |
| Tail or fade | `screens-feed-bet-idea--idea-real-ideal-tailed` | The pick, the quote, the prices | The vote split |
| The record | `screens-cappers-profile--profile-record-real` | 143 published picks read from the database on Dec 6, 2026 | Nothing |

The four posters (`roar-ad-edge-*.jpg`) use the library's design fixtures: picks and quotes from a real show, with illustrative votes, prices and alerts.

| Poster | Story |
| --- | --- |
| A parlay, leg by leg | `screens-feed-bet-idea--idea-parlay-missed-by-one` |
| A line that moved | `screens-top-bar-inbox--inbox` |
| A reading the engine was unsure of | `screens-account-review-queue--idea` |
| A guest's pick | `screens-feed-bet-idea--idea-guest` |

`teaser-real.webp` is a spare render (a real two-leg teaser, graded lost) for the edge-case posters.

## Rebuild

With `pnpm install` done in `web/`:

```bash
cd web
node ../collateral/ads/render.cjs "$PWD/../collateral/ads" call line tailfade record edge-parlay edge-line-moved edge-review edge-guest
```

To change copy or layout, edit the `ADS` table in `ad.html`.
