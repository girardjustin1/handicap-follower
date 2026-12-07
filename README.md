# ROAR

[![Two iPhones: Nick Kostos's profile, and a handicapper's record by league and bet type](collateral/readme-hero.jpg)](https://girardjustin1.github.io/handicap-follower/?path=/docs/start-here-overview--docs)

**Every pick. On record.** ROAR follows sports handicappers across YouTube and X, captures every
bet they call, prices it against the live line and grades it at the final whistle.

Designed and directed by Justin Girard, built with Claude Code as the engineering partner.
74 releases to an invite-only friends beta, Oct 9 to Nov 25, 2026.

**[Open the design library →](https://girardjustin1.github.io/handicap-follower/?path=/docs/start-here-overview--docs)**

## Start here

| You have | Read |
| --- | --- |
| 60 seconds | [ROAR in 60 seconds](https://girardjustin1.github.io/handicap-follower/?path=/docs/start-here-in-60-seconds--docs) |
| 5 minutes | [Overview](https://girardjustin1.github.io/handicap-follower/?path=/docs/start-here-overview--docs) |
| 15 minutes | [The problem](https://girardjustin1.github.io/handicap-follower/?path=/docs/case-study-the-problem--docs) · [Strategy](https://girardjustin1.github.io/handicap-follower/?path=/docs/case-study-strategy--docs) · [Design decisions](https://girardjustin1.github.io/handicap-follower/?path=/docs/case-study-design-decisions--docs) |
| 30 minutes | [The engine](https://girardjustin1.github.io/handicap-follower/?path=/docs/case-study-the-engine--docs) · [Process](https://girardjustin1.github.io/handicap-follower/?path=/docs/case-study-process--docs) · [Results and learnings](https://girardjustin1.github.io/handicap-follower/?path=/docs/case-study-results-learnings--docs) |

Not sure where to begin? [How to read this](https://girardjustin1.github.io/handicap-follower/?path=/docs/start-here-how-to-read-this--docs) · [About the project](https://girardjustin1.github.io/handicap-follower/?path=/docs/start-here-about-the-project--docs)

## The design system

| Section | What is in it |
| --- | --- |
| Foundations | [Brand](https://girardjustin1.github.io/handicap-follower/?path=/docs/foundations-brand--docs) · [Colors](https://girardjustin1.github.io/handicap-follower/?path=/docs/foundations-colors--docs) · [Typography](https://girardjustin1.github.io/handicap-follower/?path=/docs/foundations-typography--docs) · [Icons and spacing](https://girardjustin1.github.io/handicap-follower/?path=/docs/foundations-icons-spacing--docs) · [Sports art](https://girardjustin1.github.io/handicap-follower/?path=/docs/foundations-sports-art--docs) · [Collateral](https://girardjustin1.github.io/handicap-follower/?path=/docs/foundations-collateral--docs) |
| Components | [App chrome](https://girardjustin1.github.io/handicap-follower/?path=/story/components-app-chrome--bottom-nav-all-tabs) · [Bets](https://girardjustin1.github.io/handicap-follower/?path=/story/components-bets--bet-idea-cards) · [Social](https://girardjustin1.github.io/handicap-follower/?path=/story/components-social--vote) |
| Screens | [Every screen and its states](https://girardjustin1.github.io/handicap-follower/?path=/docs/reference-screen-tracker--docs) |
| Flows | [How the screens connect](https://girardjustin1.github.io/handicap-follower/?path=/docs/reference-flow-map--docs) · [Sign up](https://girardjustin1.github.io/handicap-follower/?path=/docs/flows-sign-up--docs) · [Tail a bet](https://girardjustin1.github.io/handicap-follower/?path=/docs/flows-tail-a-bet--docs) |
| Explorations | [Designs that were built and compared](https://girardjustin1.github.io/handicap-follower/?path=/docs/explorations-about--docs) |
| Prototype | [The clickable app, on sample data](https://girardjustin1.github.io/handicap-follower/?path=/story/prototype-open-on-a-screen--feed) |
| Roster | [All 53 handicappers and their profiles](https://girardjustin1.github.io/handicap-follower/?path=/docs/reference-handicappers--docs) |

Looking for one thing? [Everything in the Storybook](STORYBOOK.md) lists every page and story group with a link.

## How it is built

[System overview](https://girardjustin1.github.io/handicap-follower/?path=/docs/architecture-system-overview--docs) · [Technology](https://girardjustin1.github.io/handicap-follower/?path=/docs/architecture-technology--docs) · [AI and guardrails](https://girardjustin1.github.io/handicap-follower/?path=/docs/architecture-ai-guardrails--docs) · [Quality and release](https://girardjustin1.github.io/handicap-follower/?path=/docs/architecture-quality-release--docs)

## In this repository

| Folder | What it is | Read |
| --- | --- | --- |
| [`web/`](web) | The app, the prototype and the Storybook: one React codebase | [web/README.md](web/README.md) |
| [`engine/`](engine) | Turns shows and posts into priced, graded picks | [engine/README.md](engine/README.md) |
| [`supabase/`](supabase) | Database, security rules and scheduled jobs | [supabase/README.md](supabase/README.md) |
| [`brand-final/`](brand-final) | The brand: name, voice, wordmark | [BRAND.md](brand-final/BRAND.md) |
| [`collateral/ads/`](collateral/ads) | Launch ads and how they are made | [README.md](collateral/ads/README.md) |
| [`web/src/docs/hub/devices/`](web/src/docs/hub/devices) | Phone renders and their recipe | [README.md](web/src/docs/hub/devices/README.md) |

Also: [Roadmap](ROADMAP.md) · [What shipped, release by release](web/src/app/changelog.ts)

## Status

The friends beta ended on Nov 25, 2026 to stop its running costs, and the engine last ran on
Dec 6, 2026. The app at [roarbet.app](https://www.roarbet.app) still holds every call and record
(invite-only login).

---

The repository is named `handicap-follower`; the product is ROAR. This is an independent personal
project, not affiliated with or endorsed by any handicapper, show, league, team, sportsbook or
data provider named in it. Names, photos, logos and records belong to their owners and are shown
for portfolio purposes.
