# Architecture

**Browser version (the main one, `docs/`).** `src/web/local/backend.ts` answers the same requests as the
Node server, inside the page, using `src/core` and browser storage. Overlay links (`src/core/overlays/link.ts`)
hold the whole design after the `#` when no account is set up. With accounts (`public/config.js` names a
Supabase project), a link holds only the overlay id and a secret key; `overlay.html` reads the design
through the `get_overlay` function (the key is stored as a hash) and re-reads it every 15 seconds.
`overlay.html` gets events from a Twitch chat reader (`src/web/local/twitchWatch.ts`), from LiveLoom
Helper on the streamer's PC (`src/web/local/helper.ts`, TikTok, unofficial), from the Studio tab over a
BroadcastChannel, or from the demo simulator. Everything runs in the streamer's open browser tab, so
hosting costs nothing. OBS (`obsBrowser.ts`) and Discord are called directly from the page.

Accounts (`src/web/cloud/`): a small fetch client for Supabase Auth (email, and OAuth with PKCE for
Twitch, Google and an optional custom TikTok provider) and PostgREST, without supabase-js. Account level
(basic or connected) and its limits are enforced in Postgres (`supabase/migrations/0002_*`), so a browser
cannot skip them. Only the public anon key is in the page; no secret key is ever shipped. No streaming
account password is ever collected: sign-in happens on each platform's own page. The diagram below is
the desktop copy.

```
platform payload ─ adapters ─┐
                             ├─> EventEngine ─> Runtime subscribers (stats, points, games, bot, automations)
demo simulator ──────────────┘                          │ effects and state
                                      Node server (HTTP + WebSocket)
                                        ├─ Studio app  (/app)
                                        ├─ browser sources (/o/<secret>)
                                        └─ integrations (server only, live events only)
                                             Twitch EventSub + chat · OBS WebSocket · Discord/webhook POST
```

Integrations sit **outside** `src/core`. The runtime only emits `outbound` and `chat` effects; the
server decides whether anything is sent. The runtime never emits them for demo events.

| Folder       | Rule                                                                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core`   | Pure TypeScript. No network, files or DOM. Moves unchanged into Next.js or a worker.                                                                                       |
| `src/server` | Local transport, security checks, JSON storage, password lock and the Twitch, OBS and outbound clients. To be replaced by Next.js routes, Supabase and a realtime service. |
| `src/web`    | React interface and overlay renderer.                                                                                                                                      |
| `supabase`   | Target schema and policies.                                                                                                                                                |

Decisions:

- Next.js, shadcn/ui, Framer Motion and the Supabase client were requested but could not be installed
  when 0.1.0 was written. React, esbuild, Tailwind and plain CSS animation stand in.
- Automations and overlays are stored as JSON documents, not one row per trigger or element.
- Add a platform by extending `PLATFORM_IDS`, adding its capability entry and writing an adapter that
  returns a `UniversalEvent`. The database `platforms` table needs the same id.

Secrets and the browser:

- The state sent to the browser (`snapshot()`) lists destinations by name and host only, OBS as
  "has a password", and Twitch by login and status. Tokens, passwords and addresses stay in the server.
- Overlays receive display data only (`live()`), never rules, points transactions or viewer ids.
- Outbound destinations are checked twice: the address when it is saved, and the resolved IP when it is
  used (private ranges refused, connection pinned to the checked address, no redirects).
