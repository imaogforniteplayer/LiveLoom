# Architecture

```
platform payload ─ adapters ─┐
                             ├─> EventEngine ─> Runtime subscribers (stats, points, games, bot, automations)
demo simulator ──────────────┘                          │ effects and state
                                      Node server (HTTP + WebSocket)
                                        ├─ Studio app  (/app)
                                        └─ browser sources (/o/<secret>)
```

| Folder | Rule |
| --- | --- |
| `src/core` | Pure TypeScript. No network, files or DOM. Moves unchanged into Next.js or a worker. |
| `src/server` | Local transport, security checks and JSON storage. To be replaced by Next.js routes and Supabase. |
| `src/web` | React interface and overlay renderer. |
| `supabase` | Target schema and policies. |

Decisions:

- Next.js, shadcn/ui, Framer Motion and the Supabase client were requested but could not be installed
  when 0.1.0 was written. React, esbuild, Tailwind and plain CSS animation stand in.
- Automations and overlays are stored as JSON documents, not one row per trigger or element.
- Add a platform by extending `PLATFORM_IDS`, adding its capability entry and writing an adapter that
  returns a `UniversalEvent`. The database `platforms` table needs the same id.
