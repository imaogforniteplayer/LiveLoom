# LiveLoom

**Everything Behind Your Stream.**

Version 0.4.0 is an early build. **It runs in the browser**: open the website and the Studio runs inside
the page, with no install and no server to pay for. With accounts switched on (a Supabase project, see
[`docs/SETUP.md`](docs/SETUP.md)) you sign in to make overlays and links; without it everything stays in
one browser. Overlays are **links** that you paste into OBS or any app that shows a web link. A desktop copy that runs on your own computer (Node.js) is
still in this repository, but the website is the main way to use LiveLoom.

Demo mode works with no setup. In the browser it can read a **Twitch** channel's public chat, switch
**OBS Studio** scenes and post to **Discord** and web addresses, but those connections have only been
tested against simulated servers, not real ones (see
[What has and has not been tested](#what-has-and-has-not-been-tested)).

## Accounts, TikTok and the overlay editor (new in 0.4.0)

- **Accounts.** With `public/config.js` pointing at a Supabase project, the app needs a sign-in (email, or
  Twitch, YouTube/Google or TikTok through their own sign-in pages). Designs and rules are saved to the
  account; each overlay link is just an id and a key, and picks up design changes within about 15 seconds.
  Basic accounts get 3 overlays and 10 rules; accounts connected to a platform get 25, 100 and custom CSS.
  The **database** enforces the limits. Setup: [`docs/SETUP.md`](docs/SETUP.md).
- **TikTok LIVE.** Type your user name; **LiveLoom Helper** (`helper/`, run on your own computer) notices
  when you go live and feeds events to the page. Unofficial, and only tested against a simulated stream.
- **Overlays.** New pieces: gift feed, gift counter, viewer count, coin jar, gift fireworks, camera frame,
  top likers, and "latest" for follows, gifters, sharers, likers and chatters. Every piece has editable text,
  wording with `{placeholders}`, fonts, weights, gradients, glow, frosted blur, accent colours, one-click
  looks, and (connected accounts) custom CSS. Three new templates: Gifts and fireworks, Top supporters,
  Camera frame and counters. **Also added:** emoji rain, top gift, top streak (biggest combo), top 3
  podium, goal ring, team battle, gift auction, king of the throne, chat poll, boss HP bar and a socials
  card, plus two templates (Boss fight, battle and poll; Throne, auction and gift stars). Polls and battles
  count each viewer's latest first chat word; auctions count gifts sent while the overlay is open. These imitate the kinds of overlays other tools offer; no other product's
  designs or assets are used.
- **45 overlay pieces, each with several designs.** Newest 13: last-N lists, activity log, stopwatch, clock,
  stats panel, hype meter, chat quiz, plinko, giveaway status, scene card (starting soon / be right back),
  now playing (typed by hand), scoreboard and new-viewer spotlight. Every piece has 2 to 5 **designs**
  (for example a goal can be a bar, segments, a slim line or a pill; a poll can be bars, columns or pills),
  picked with one click in the editor and kept when you save. Six more whole-overlay looks (12 in all) and
  two more templates (Stream stats and activity; Quiz, plinko and giveaway). Every piece's text, font,
  colours, size and position stay editable, and connected accounts can add custom CSS. Not built: Spotify or
  SoundCloud now playing and song requests (they need those services' sign-in), text-to-speech, 3D or
  themed packs, a points shop; plinko is a simple visual and not a copy of any other tool's game.
- **Fortnite Live Gifting Simulator** (the Simulator page). A fan-made simulation, **not connected to
  Fortnite or Epic Games**, and every screen and overlay says so. Nothing is ever bought, gifted or
  requested on a real Epic account, and it never asks for an Epic password or token.
  - _Wallet:_ a simulated V-Bucks balance (starts at 50,000) you can add to, remove from, set and reset,
    with a starting balance, an option to hide or animate it, and an admin testing override that allows a
    negative balance. Balance, transaction history and purchases are saved and survive a refresh.
  - _Purchases and gifts:_ a purchase checks the item exists and is not already owned, checks the balance,
    asks you to confirm, takes the price off, writes it to the transaction history and plays an animation.
    A gift picks a friend (with search), shows the item, price and remaining balance, asks you to confirm,
    deducts, plays the gift-box animation and records it in the gift history. Items the feed marks as not
    giftable are refused.
  - _Shop data:_ items, prices, rarity, descriptions, bundle contents, sections, artwork and the shop's reset
    time come from the **unofficial community feed** at [fortnite-api.com](https://fortnite-api.com) (not
    run by Epic Games; pictures belong to Epic Games; attribution is shown). It is asked only when you press
    the button or turn on automatic updates (every 5 to 180 minutes, and shortly after the shop changes), the
    last good answer is saved and used if the feed is down, and the Simulator has a searchable cosmetics
    catalogue (you type the price, because the catalogue has none). The feed's address and answer format
    were checked against its live answer, but the catalogue search was not tested against the real service.
    You can also type items by hand. Choose which sections show on the overlay.
  - _Friends:_ add a friend by display name, simulate them accepting, accept or decline viewers' requests,
    remove, block and unblock, search, online/away/offline status, editable profiles (name and picture),
    recently added, and demo profiles so everything can be tried without a stream.
  - _Viewers:_ with the shop open they type `!friend YourFortniteName` to ask to be a simulated friend and
    `!gift 1` to join the gift queue (who may join, how far followers and subscribers move up, and gifts per
    friend are settings); you press "Send simulated gift". "Pick a random viewer" chooses one name. Chat comes
    from the platforms already connected to LiveLoom; nothing is scraped. Test mode has buttons for every
    flow, so nothing needs a livestream.
  - _Six overlays,_ each with its own link (templates "Gifting simulator: item shop / V-Bucks balance / gift
    animation / friend requests / recent gifts / viewer selection", or all together): item shop, balance
    (animated), gift animation (disappears when done; duration, message, sound, recipient and deduction
    are settings), friend requests, recent gifts and viewer selection. Each has several designs and every
    colour, size and position is editable in the overlay editor, including a transparent background.
  - _Limits:_ the page keeps the state, so overlays update live on the self-hosted build (links work inside
    OBS) or, on the website, through the Studio link in a window of the same browser. Sounds are a short
    chime made in the browser. The look follows the in-game shop (sunburst, red cards, tags, a wide card)
    with original styling; it does not copy Epic's logo, fonts or art. See `docs/SIMULATOR.md` for the OBS
    setup steps.

## The website (the browser version)

The whole product is a static build in `docs/`, made for GitHub Pages. The Studio's engine runs inside
the page and keeps everything in **that browser's storage** (so another browser or device starts fresh,
and clearing site data erases it; Settings has a backup download, a restore and an erase button; a backup holds designs, rules, commands, the wheel, rewards, chat safety and gear, not points, history or uploaded pictures).

**Overlay links.** In Overlays, select **Overlay link** on a design, choose where it gets its events and
copy the link. The design is stored inside the link (after the `#`, which is never sent to any website),
so it keeps working when LiveLoom is closed. After editing a design, create the link again. A link never
holds a password, token or webhook address. (With accounts, the design is kept in the account instead and
the link holds only an id and a key. Anyone with the link can see that one overlay.) The choices:

- **A Twitch channel**: the overlay page reads that channel's public chat itself (chat, cheers,
  subscriptions, gifts, raids). No sign-in. Follows are not available (Twitch only sends them to a
  signed-in app) and nothing can be sent to chat. Your rules, commands and wheel are copied into the link.
- **A TikTok LIVE**: the overlay page asks LiveLoom Helper on the same computer to watch the user name
  (unofficial, see above).
- **This LiveLoom tab**: mirrors the Studio live and follows edits. Browsers keep each app's data
  apart, so it only works in a window of the same browser, **not inside OBS's own Browser Source**
  (capture that window instead).
- **Sample events**: to check the look.

Points, levels and rewards live in the browser, so anyone with access to that browser can change them.
They are friendly scores, not anything of value.

After changing the interface run `npm run build:site` and commit `docs/`. In GitHub, set Pages to deploy
from the `main` branch, folder `/docs` (a root `index.html` also forwards to `docs/`).
`npm run test:site` drives the built site in a browser.

## Run the desktop copy (optional)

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

Open **Overlays**, edit a design, select **Overlay link**, create the link and copy it, then add a
Browser source in OBS with that URL and the overlay's width and height. (The desktop copy instead gives
a private address that only works on the same computer.) This has been tested in Chromium, **not inside
OBS itself or any other app**.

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

- **In the browser**, Twitch is read through its public chat feed (IRC over WebSocket, official and
  documented) with no sign-in. OBS is reached from the page at `ws://localhost` (Chrome, Edge and
  Firefox allow it, Safari does not). Discord confirms each message; other web addresses are sent
  without a readable reply, so "sent" there means sent, not confirmed. Addresses and the OBS password
  are kept in the browser's storage and are never put in overlay links. Chat replies, follows and the
  secret trigger address need the desktop copy.
- **Twitch** (desktop copy, official). Sign in with your own Twitch application's client id using Twitch's device-code
  page. LiveLoom never sees your Twitch password. It subscribes to chat, follows, subscriptions, gifted
  subscriptions, Bits and raids over EventSub WebSocket, shows which subscriptions Twitch accepted, and
  can post chat messages as you. Tokens are stored in `data/state.json` on this computer only and are
  never sent to the browser.
- **OBS Studio**: obs-websocket v5 (OBS 28 or newer). Only switches to scenes OBS lists. The password
  stays on this computer.
- **Discord and webhooks**: https addresses on the public internet only. The address is treated like a
  password: stored on this computer, never shown again, never in backups. Private network addresses,
  redirects and mass mentions are refused. At most 20 sends a minute per destination.
- **TikTok LIVE**: no official events API was found. LiveLoom Helper (optional, on your own computer, using
  the open-source `tiktok-live-connector` that you install yourself) reads TikTok's own live feed. Unofficial,
  can break or be blocked, and has only been tested against a simulated stream.
- **Everything else** (YouTube, Kick, Instagram, Facebook, X, LinkedIn): **not connected**.
  Translators for some YouTube and Kick payloads exist but there is no live connection.

## What has and has not been tested

Tested automatically (`npm test`, `npm run test:e2e`, `npm run test:db`):

- All core logic, the local server and its security checks, the browser interface in Chromium including
  phone width, and the database migration with its row level security on PostgreSQL 16.
- The Twitch connector against a **fake Twitch** (sign-in polling, scopes, subscriptions, reconnect
  messages, silent connections, token refresh, chat sending, revoking). The fake follows Twitch's
  documentation, but **it has never talked to the real Twitch.**
- The browser engine, the Twitch chat reader (including its chat parser and reconnects), the browser OBS
  client, Discord sending and overlay links, in unit tests and in Chromium end-to-end tests
  (`npm run test:site`) against a **fake Twitch chat**, a **fake OBS** and an intercepted Discord
  address. Overlay links were opened as separate pages in desktop Chromium.
- The OBS client against a **fake obs-websocket server** that checks the SHA-256 password challenge.
  **It has never controlled a real OBS.**
- Discord and webhook sending against injected network functions. **Nothing real was posted.**

Also run on GitHub Actions (Ubuntu, Node 22, a real `npm install` and the official React and `ws` types):
typecheck, unit tests, build, browser tests and the database tests all passed on 8 December 2026.

The accounts code was tested against a **fake Supabase** (sign-up, sign-in, PKCE, linking, limits, overlay
links) and the database rules on a throwaway PostgreSQL. The TikTok helper was tested against a **fake
TikTok connection**.

Not tested: a real Supabase project, real Twitch, Google and TikTok sign-in apps, a real TikTok LIVE, real Twitch (chat feed or sign-in), real OBS, real Discord, overlay links inside OBS or any other app (TikTok LIVE Studio and similar), Safari and Firefox, a real Supabase project, ESLint
(not set up), Windows or macOS.

Try Twitch on a quiet test stream first, and tell us what you see.

## Not built

Subscriptions and billing (Stripe), admin dashboard,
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

`supabase/migrations/` holds the Supabase schema with row level security. `0002` is used by accounts (overlays,
link keys, account levels, workspaces); the rest is planned. `npm run test:db` applies it to a throwaway PostgreSQL (16 tested) with a small stand-in
for Supabase's `auth` schema. It has not been run against a real Supabase project. To try it there:
`supabase init`, `supabase link`, `supabase db push`, then run `supabase/seed.sql` in the SQL editor.

## Checks

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e      # desktop copy; needs: npx playwright install chromium
npm run test:site     # the browser version, after npm run build:site
npm run test:accounts # sign-in, limits and links against a fake Supabase
npm run test:db       # needs PostgreSQL
npm run format:check
```

Without registry access, use `node scripts/link-offline-deps.mjs` and `tsc -p tsconfig.offline.json`
(loose React and `ws` types in `tooling/offline-types`; delete them once a real install works).

## Deployment

The browser version is the static `docs/` folder, served by GitHub Pages from `main`. It has no server and
no secrets. The desktop copy **must not be deployed publicly**. See `docs/ROADMAP.md`.

## Install as an app

The desktop copy serves a web app manifest so a browser may offer to install it. It still runs from the
local server. The website has no install step and no offline mode.
