# ROAR

**Follow the call.** ROAR is the voices of sports betting, with every call captured and followed through.
(The repo, package and URLs still say `handicap-follower`; the product is ROAR. Brand: `brand-final/BRAND.md`.)

Follow a handicapper and see every bet they name — on their show or on X — with the
transcript quote, their reasoning, the line at every sportsbook, and one tap into
DraftKings or FanDuel. Tail or fade with everyone else and talk it through.

This repo is the **prototype**: the full mobile experience runs on fixture data from a real
episode (*You Better You Bet with Nick Kostos LIVE*, Oct 8, 2026). Prices, other users, votes
and comments are sample data. Nothing is saved or sent.

## Where to see it

| What | Local | Hosted |
| --- | --- | --- |
| The app (real log-in) | — | https://www.roarbet.app (Vercel project `roar`) |
| Clickable prototype (sample data) | `pnpm prototype` → http://localhost:5317, with no Clerk key in `.env.local` | not hosted |
| Storybook | `pnpm storybook` → http://localhost:6006 | https://roar-storybook.vercel.app (Vercel project `roar-storybook`, behind a Vercel login) |

The prototype's frame and "Prototype controls" exist only in a build with no Clerk key; the real
site is the phone layout at every width, and `pnpm build` fails if the controls ever end up in a
build that has a key (`web/scripts/check-real-build.mjs`). The old github.io address only
redirects to www.roarbet.app (since 2026-10-22: it was public, on Clerk's test log-in, and had
Storybook with it).

Every screen has a link, e.g. `…/#/inbox`, `…/#/idea/i-ravens`, `…/#/thread/take/t-sam`.
On a phone, Share → Add to Home Screen for an app-like icon.

## Storybook, the prototype and the hosted link stay in sync

They are the same code. `web/src/prototype/manifest.ts` lists every screen; the prototype's
"Jump to" panel and Storybook's **Prototype** section read from it, and
`web/src/prototype/sync.test.ts` fails if a screen is missing a story or a route. Pull-request
checks run that test and every story render before anything merges.

## Develop

```bash
cd web
pnpm install
pnpm prototype        # clickable prototype on :5317 (also on your Wi-Fi, for phones)
pnpm storybook        # component + screen library on :6006
pnpm test             # sync test + render every story
pnpm build            # the real site's build (what Vercel runs), with the prototype check
```

## Log-in and sign-up

Passwordless (Clerk): enter a phone number or email. An existing account gets a one-time code;
a new one goes name → birthday (21+, nothing is created before this passes) → @handle → code.
Then a 4-digit PIN locks the app on that device (asked on every open and after 5 minutes away;
5 wrong tries logs you out). Profiles, birthdays and the bcrypt'd PIN live in Supabase
(`supabase/migrations/20261009200000_handles_birthdays.sql`).

Without a Clerk key (Storybook, the hosted prototype) the same flow runs on demo data: any 6-digit
code except 000000, @nick and @kostos are taken, (201) 555-0188 is a returning account, and any PIN
works after a reload except 0000.

## Layout

- `web/src/screens` — full screens (feed, bet idea, comments, profile, search, login …)
- `web/src/components` — shared pieces (bet cards, takes, replies, composer …)
- `web/src/domain` — types and pure helpers (formatting, best line, insights)
- `web/src/fixtures` — design data; real transcript content is marked as such
- `web/src/prototype` — prototype-only state, routing, test controls, feedback
- `episodes/` — source transcripts the engine will read
- `references/` — design reference flows

An independent prototype — not affiliated with or endorsed by Nick Kostos, Femi Abebefe,
Westwood One, DraftKings, FanDuel or TheRundown.
