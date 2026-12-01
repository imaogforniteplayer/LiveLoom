# LiveLoom

**Everything Behind Your Stream.**

Version 0.1.0 is an early, single-user build that runs on your own computer. It works entirely on
**demo events**. It does not connect to any streaming platform yet.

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

1. Open **Studio**.
2. Send single events (gift, comment, likes, follow, share, subscription, membership, custom) or start
   the continuous simulator.
3. Demo events use the same engine as live events and are always labelled. Demo and live statistics,
   points, cooldowns and giveaways are kept apart.

## Add an overlay to OBS

Open **Overlays**, edit a design, select **Copy browser source address**, then add a Browser source in
OBS with that URL and the overlay's width and height. OBS must run on the same computer.
This has been tested in Chromium, **not inside OBS itself**.

## What works

| Area | Included |
| --- | --- |
| Events | Universal schema, validation, de-duplication, simulator, CSV export |
| Studio | Feed with filters, search, pause and clear; reconnecting socket |
| Automations | Several triggers, conditions and actions; cooldowns; priority; test; duplicate; import/export; history |
| Actions | Alert (with optional https image/GIF), sound, speech, points, counter, wheel spin, subathon time |
| Overlays | Drag, resize, rotate, layers, lock, hide, snapping, guides, undo/redo, zoom, autosave, preview, templates, export, secret source URLs |
| Widgets | Text, shape, image, counter, goal, recent viewer, top gifters, chat, ticker, alert, countdown, subathon, likeathon, wheel |
| Games | Wheel, keyword giveaway, subathon timer, likeathon |
| Tools | Browser text-to-speech queue, chat command **preview**, viewer points |
| Website | Home, platform support, OBS setup; light and dark themes |

## Not built

Accounts and sign-in, Supabase connection, live platform connections, sending chat messages,
moderation, marketplace, gear pages, pricing and billing, admin dashboard, Points Drop, viewer
challenges, reward redemption screens, room codes, OBS WebSocket control, Discord and webhook actions,
video elements, daily/weekly charts, stored stream history, PWA install, and several public pages
(Features, Integrations, About, Help, Contact, Register, Sign in). Overlay JSON can be exported but
not imported.

## Platforms

See the **Platforms** page, generated from `src/core/platforms/capabilities.ts`. Entries describe what
platforms offer, with sources and a check date; unconfirmed items say so. Translators exist for some
Twitch, Kick and YouTube payloads. They are tested against hand-written samples, not real traffic.
**Trovo closed on 30 June 2026** and is not supported.

## External credentials

None are needed. Live platforms, accounts, billing and hosted voices will each need credentials when
built. Keep them in `.env` (ignored by git). `.env.example` lists the variables:
`LIVELOOM_PORT`, `LIVELOOM_DATA_DIR`. Load them with your shell or `node --env-file=.env`.

## Security model of this build

- The server listens on `127.0.0.1` only, checks Host and Origin, requires JSON for changes, limits
  request size and rate, and sends a Content Security Policy.
- There is **no sign-in**. Any program or user on this computer can reach it. Do not expose it through
  a proxy, tunnel or public host.
- Overlay URLs contain a random secret. It can be replaced from the editor.
- Data is stored unencrypted in `data/state.json`.

## Data and limits

Rules, overlays, games, commands and points persist. The event feed (latest 500), statistics, custom
counters and run history reset on restart. Countdown widgets restart when the browser source reloads.
Alert sounds play from sources that contain a visible alert box.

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

Linting is not set up yet. Without registry access, use `node scripts/link-offline-deps.mjs` and
`tsc -p tsconfig.offline.json` (loose React types).

## Deployment

This build is for local use and **must not be deployed publicly**. Deployment instructions belong to
the accounts milestone. See `docs/ROADMAP.md`.
