# Concepts

Design explorations that live only in Storybook (`Explorations/…`). They are not in the prototype until approved.
When a concept is approved, it is promoted to `src/screens/` + the prototype (`App.tsx`) + the screen manifest, and the sync test then covers it.

## What is here

- `auth/`: the log-in and sign-up flows (Oct 9). Never deleted.
- `signals/`: the Signals concept (Oct 20), taken from the local branch `signals-mockup`, which was never merged.
- **Restored concepts**, kept as a record: `cappersRecord/`, `hotStreak/`, `sortFilter/`, `boardFollowing/`, `boardFilters/` and `recordDrilldown/`. Each was built to compare options, and deleted by the commit that shipped the winner. They were brought back from the git history (Dec 6, 2026) so the options can be seen beside what shipped. The header comment of each file names the commit it was taken from.

## Rules for restored concepts

- They are copies of the screen or component **as it stood that day**. Most of these options were exploration props on the real screen (`recordStyle`, `streakStyle`, `listStyle`, the Board's `toolbar`…), which the shipping commit removed; the copy keeps the prop so every option still runs.
- A helper the app no longer has stays private to the concept (`hotStreakParts.tsx`, `sortFilterParts.tsx`, `recordParts.tsx`). `boardShared/ConceptBoardScreen.tsx` is the Oct 31 Board, shared by the two Board rounds.
- App code never imports from `src/concepts`, and a concept never changes app code to fit. Nothing here reaches the real build.
- Stories are titled `Explorations/<Name> (<Mon D>)`, one story per option named with its letter, in date order in `.storybook/preview.tsx`. The story file's description says which option shipped, and only what a commit message or `src/app/changelog.ts` records.
- An icon used only by a concept still has to be listed in `src/docs/icons.ts` (the sync test counts every file outside `src/docs`).
