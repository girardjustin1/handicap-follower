# ROAR web

The app, the clickable prototype and the Storybook. They are one React codebase, so a screen
looks the same in all three. For what ROAR is, start at the [main README](../README.md).

## Where to see it

| What | Local | Hosted |
| --- | --- | --- |
| The app (real login) | not run locally | https://www.roarbet.app (Vercel project `roar`) |
| Clickable prototype (sample data) | `pnpm prototype` → http://localhost:5317, with no Clerk key in `.env.local` | not hosted |
| Storybook | `pnpm storybook` → http://localhost:6006 | https://girardjustin1.github.io/handicap-follower/ (GitHub Pages, rebuilt from `main` by `.github/workflows/pages.yml`) |

Every screen has a link, e.g. `…/#/inbox`, `…/#/idea/i-ravens`, `…/#/thread/take/t-sam`.
On a phone, Share → Add to Home Screen gives an app-like icon.

## Develop

```bash
pnpm install
pnpm prototype        # clickable prototype on :5317 (also on your Wi-Fi, for phones)
pnpm storybook        # component and screen library on :6006
pnpm test             # sync test + render every story
pnpm build            # the real site's build (what Vercel runs), with the prototype check
```

## Three rules the checks enforce

1. **Storybook, the prototype and the app stay in sync.** `src/prototype/manifest.ts` lists every
   screen. The prototype's "Jump to" panel and Storybook's **Prototype** section read from it, and
   `src/prototype/sync.test.ts` fails if a screen is missing a story or a route.
2. **The real site never ships the prototype tools.** The phone frame and "Prototype controls"
   exist only in a build with no Clerk key. `pnpm build` fails if they end up in a build that has
   one (`scripts/check-real-build.mjs`).
3. **Every story renders.** Pull-request checks run the sync test and every story before a merge.

Team logos and player headshots follow rule 2 as well: they show in the Storybook and the prototype, and the real site keeps its text team marks. The same check fails if one of those pictures reaches a real build.

## Where things are

| Folder | What |
| --- | --- |
| `src/screens` | Full screens, each with its stories |
| `src/components` | Shared pieces: bet cards, takes, replies, the top bar |
| `src/domain` | Types and pure helpers: formatting, best line, records |
| `src/live` | Reading and writing the database |
| `src/fixtures` | Design data. Real transcript content is marked as such |
| `src/prototype` | Prototype-only state, routing and test controls |
| `src/concepts` | Explorations that live only in Storybook ([README](src/concepts/README.md)) |
| `src/docs` | Foundations pages; `src/docs/hub` holds the case study, architecture and roster pages |
| `.storybook` | The Storybook shell: ROAR's logo, colours and navigation order |

## Scripts for the design library

| Script | What it does |
| --- | --- |
| `node scripts/build-roster.mjs` | Rebuilds the handicapper roster from the database (one read-only query) |
| `node scripts/capture-hub-screens.mjs` | Captures screens from stories for the phone renders ([recipe](src/docs/hub/devices/README.md)) |
| `node scripts/build-sports-art.mjs` | Picks the team logos and headshots the sample screens use from the local library (`sports-library/`, not in git) |

Numbers quoted on the front pages live in one file, `src/docs/hub/facts.ts`, each with the day it was counted.

## Log-in and sign-up

Passwordless (Clerk): enter a phone number or email. An existing account gets a one-time code;
a new one goes name → birthday (21+, nothing is created before this passes) → @handle → code.
Then a 4-digit PIN locks the app on that device (asked on every open and after 5 minutes away;
5 wrong tries logs you out). Profiles, birthdays and the bcrypt'd PIN live in Supabase
(`../supabase/migrations/20261009200000_handles_birthdays.sql`).

Without a Clerk key (Storybook, the prototype) the same flow runs on demo data: any 6-digit
code except 000000, @nick and @kostos are taken, (201) 555-0188 is a returning account, and any PIN
works after a reload except 0000.
