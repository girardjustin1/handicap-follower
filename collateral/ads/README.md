# Launch ads

Four static ads, 4:5 (2160 × 2700 px), one per product story: the call, the line, tail or fade, the record.

Each ad is three layers:

1. **Backdrop** (`bg-*.jpg`): abstract brush art generated with Higgsfield. No people, no text, no devices.
2. **Phone** (`*-real.webp`): a real story from the Storybook, captured with `web/scripts/capture-hub-screens.mjs` and rendered on an iPhone 18 Pro with ls.graphics (same recipe as `web/src/docs/hub/devices/README.md`, 2000 px long edge).
3. **Logo and type**: the ROAR wordmark, Inter and JetBrains Mono, laid out in `ad.html`.

Nothing in the interface is redrawn by AI, so every number on a screen is the app's own.

## Real data only

Every screen here is built on real data:

| Ad | Story | What is real |
| --- | --- | --- |
| The call | `screens-feed-bet-idea--idea-real-graded` | The pick, the quote, the timestamp, the grade, the vote count (0) |
| The line | `screens-feed-bet-idea--idea-real-spread`, scrolled | The number said on air (+6.5) and the three book prices (+7.5) |
| Tail or fade | `screens-feed-bet-idea--idea-real-spread` | The pick, the quote, the vote count (0) |
| The record | `screens-cappers-profile--profile-record-real` | 143 published picks read from the database on Dec 6, 2026 |

`teaser-real.webp` is a spare render (a real two-leg teaser, graded lost) for the edge-case posters.

## Rebuild

With `pnpm install` done in `web/`:

```bash
cd web
node ../collateral/ads/render.cjs "$PWD/../collateral/ads" call line tailfade record
```

To change copy or layout, edit the `ADS` table in `ad.html`.
