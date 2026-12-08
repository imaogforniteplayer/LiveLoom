# LiveLoom

**Everything Behind Your Stream.**

Version 0.2.0 is an early, single-user build that runs on your own computer. Demo mode works with no
setup. It can also connect to **Twitch** and **OBS Studio** and post to **Discord** and web addresses,
but those four connections have only been tested against simulated servers, not real ones (see
[What has and has not been tested](#what-has-and-has-not-been-tested)).

## The website

The website (home, features, platforms, pricing, help and a **try-it-in-your-browser demo**) is a static
build in `docs/`, made for GitHub Pages. It cannot run the Studio, because the Studio needs the local
server. The demo runs the real event engine inside the page, labelled as demo, and saves nothing.
After changing the interface, run `npm run build:site` and commit `docs/`. In GitHub, set Pages to
deploy from the `main` branch, folder `/docs` (a root `index.html` also forwards to `docs/`).
`npm run test:site` checks the built site in a browser.

## Run it

Needs Node.js 22 or newer.

```bash
npm install
npm run build
npm start          # http://127.0.0.1:4317
```

`npm run dev` builds once and restarts the server when server or core files change. Re-run
`npm run build` after interface changes.

No lock file is committed yet: this build was made without registry access. Commit the
`package-lock.json` that your first install creates, then change CI from `npm install` to `npm ci`.

## Use demo mode

1. Open **Studio**, send demo events or start the simulator.
2. Demo events use the same engine as live events and are always labelled. Demo and live statistics,
   points, cooldowns, giveaways, drops and challenges are kept apart. **Demo events never send
   anything outside LiveLoom** (no Discord, webhook, OBS or chat messages).

## Add an overlay to OBS

Open **Overlays**, edit a design, select **Copy browser source address**, then add a Browser source in
OBS with that URL and the overlay's width and height. OBS must run on the same computer.
This has been tested in Chromium, **not inside OBS itself**.

## What works

| Area         | Included                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Events       | Universal schema, validation, de-duplication, simulator, CSV export                                                                                                                  |
| Studio       | Feed with filters, search, pause and clear; reconnecting socket                                                                                                                      |
| Automations  | Triggers, conditions, cooldowns, priority, test, duplicate, import/export, history                                                                                                   |
| Actions      | Alert, sound, speech, points, counter, wheel spin, subathon time, **Discord message, webhook post, OBS scene switch, chat message** (the last four only for live events)             |
| Overlays     | Drag, resize, rotate, layers, snapping, undo/redo, autosave, templates, export and **import**, secret source URLs                                                                    |
| Widgets      | Text, shape, image, **video loop**, counter, goal, recent viewer, top gifters, chat, ticker, alert, countdown, subathon, likeathon, wheel                                            |
| Games        | Wheel, giveaway, subathon, likeathon, **Points Drop**, **viewer challenges**                                                                                                         |
| Points       | Chat, follow, subscription and gift earnings; **levels**; **rewards you define; redeem from Rewards or with `!redeem` in chat; refunds**. All maths runs on the server.              |
| History      | Daily and weekly totals and archived sessions, kept per source (demo or live)                                                                                                        |
| Library      | 48 original, procedurally drawn decorations (backdrops, frames, badges and more), search, filter, sort, favourites, collections, download, **your own uploads** (checked by content) |
| Gear         | A list you fill in yourself. Sample rows are labelled. LiveLoom never adds prices, links or specifications.                                                                          |
| Integrations | Twitch sign-in and event connection, OBS WebSocket, Discord and webhook destinations, a secret local trigger address for your own tools                                              |
| Settings     | Optional password lock, **chat safety** (hides blocked words and links in viewer text), **health** panel, backup download (no secrets)                                               |
| Website      | Home, features, platforms, pricing (nothing is for sale), about, help, contact, OBS setup; light and dark themes                                                                     |

## Connections: what is real

- **Twitch** (official). Sign in with your own Twitch application's client id using Twitch's device-code
  page. LiveLoom never sees your Twitch password. It subscribes to chat, follows, subscriptions, gifted
  subscriptions, Bits and raids over EventSub WebSocket, shows which subscriptions Twitch accepted, and
  can post chat messages as you. Tokens are stored in `data/state.json` on this computer only and are
  never sent to the browser.
- **OBS Studio**: obs-websocket v5 (OBS 28 or newer). Only switches to scenes OBS lists. The password
  stays on this computer.
- **Discord and webhooks**: https addresses on the public internet only. The address is treated like a
  password: stored on this computer, never shown again, never in backups. Private network addresses,
  redirects and mass mentions are refused. At most 20 sends a minute per destination.
- **Everything else** (TikTok, YouTube, Kick, Instagram, Facebook, X, LinkedIn): **not connected**.
  Translators for some YouTube and Kick payloads exist but there is no sign-in or live connection.
  TikTok LIVE has no official events API that was found, and no unofficial connector is included.

## What has and has not been tested

Tested automatically (`npm test`, `npm run test:e2e`, `npm run test:db`):

- All core logic, the local server and its security checks, the browser interface in Chromium including
  phone width, and the database migration with its row level security on PostgreSQL 16.
- The Twitch connector against a **fake Twitch** (sign-in polling, scopes, subscriptions, reconnect
  messages, silent connections, token refresh, chat sending, revoking). The fake follows Twitch's
  documentation, but **it has never talked to the real Twitch.**
- The OBS client against a **fake obs-websocket server** that checks the SHA-256 password challenge.
  **It has never controlled a real OBS.**
- Discord and webhook sending against injected network functions. **Nothing real was posted.**

Also run on GitHub Actions (Ubuntu, Node 22, a real `npm install` and the official React and `ws` types):
typecheck, unit tests, build, browser tests and the database tests all passed on 8 December 2026.

Not tested: real Twitch, real OBS, real Discord, overlays inside OBS, a real Supabase project, ESLint
(not set up), Windows or macOS.

Try Twitch on a quiet test stream first, and tell us what you see.

## Not built

Accounts, Supabase connection, cloud sync, subscriptions and billing (Stripe), admin dashboard,
marketplace with admin uploads and licensing workflow, room codes, real chat-room moderation (chat safety only masks text inside LiveLoom), other live
platform connections, a text-to-speech service (the browser's own voices only), PWA
install, ESLint, and the move to Next.js, shadcn/ui and Framer Motion (they could not be installed
here). Pricing says plainly that nothing is for sale.

## Platforms

See the **Platforms** page, generated from `src/core/platforms/capabilities.ts`. Entries describe what
platforms offer, with sources and a check date (1 December 2026); unconfirmed items say so.
**Trovo closed on 30 June 2026** and is not supported.

## External credentials

None are needed for demo mode. For Twitch you create your own application on the Twitch developer
console and paste its client id into Integrations (a client id is not a secret; no client secret is
used). Keep any other credentials in `.env` (ignored by git). `.env.example` lists the variables:
`LIVELOOM_PORT`, `LIVELOOM_DATA_DIR`.

## Security model of this build

- The server listens on `127.0.0.1` only, checks Host and Origin, requires JSON for changes, limits
  request size and rate, and sends a Content Security Policy.
- By default there is **no sign-in**: any program or user on this computer can reach it. Turn on the
  **password lock** in Settings if others use this computer. It uses scrypt, a session cookie
  (HttpOnly, SameSite Strict), and slows repeated wrong guesses. Overlay URLs keep working because each
  has its own random secret. Do not expose LiveLoom through a proxy, tunnel or public host.
- Secrets (Twitch tokens, OBS password, destination addresses, password hash, overlay tokens) live
  unencrypted in `data/state.json` (file mode 600). They are never sent to the browser or put in
  backups. Anyone who can read that file can use them.
- Uploads: PNG, JPEG, GIF or WebP up to 2 MB, identified from their bytes. SVG is refused. Files are
  served with a sandboxing Content Security Policy.
- Chat messages sent by rules are stripped of leading `/`, `.` and `!` so a viewer cannot make the bot
  run a platform command.

## Data and limits

Rules, overlays, games, commands, points, rewards, challenges, history, gear and uploads persist. The
event feed (latest 500), live statistics, counters and run history reset on restart (stream sessions
are archived into history when you reset the session). Countdown widgets restart when the browser source
reloads. Alert sounds play from sources that contain a visible alert box.

## Database

`supabase/migrations/` holds the planned Supabase schema with row level security. The app does **not
use it yet**. `npm run test:db` applies it to a throwaway PostgreSQL (16 tested) with a small stand-in
for Supabase's `auth` schema. It has not been run against a real Supabase project. To try it there:
`supabase init`, `supabase link`, `supabase db push`, then run `supabase/seed.sql` in the SQL editor.

## Checks

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e      # needs: npx playwright install chromium
npm run test:db       # needs PostgreSQL
npm run format:check
```

Without registry access, use `node scripts/link-offline-deps.mjs` and `tsc -p tsconfig.offline.json`
(loose React and `ws` types in `tooling/offline-types`; delete them once a real install works).

## Deployment

This build is for local use and **must not be deployed publicly**. Nothing in this repository deploys
or publishes anything. See `docs/ROADMAP.md`.

## Install as an app

Your browser may offer to install LiveLoom as a window of its own (a web app manifest is served).
It still runs from the local server, so start LiveLoom first. There is no offline mode.
