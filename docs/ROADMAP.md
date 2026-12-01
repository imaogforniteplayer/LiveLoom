# Where to resume

0.1.0 covers parts of phases 1, 3, 4, 5 and 7, plus a first database migration.

## Next, in order

1. **Verify on a machine with registry access:** `npm install`, strict `npm run typecheck` (never run
   with official React types), all tests, commit the lock file, delete `tooling/offline-types`, add ESLint.
2. **Test an overlay inside OBS** on Windows and macOS.
3. **Move to Next.js App Router.** Keep `src/core`; port `src/web` pages; replace `src/server`.
4. **Supabase:** create a project, push migrations, add registration, sign-in, reset and verification,
   then replace `Store` with repositories. Regenerate overlay tokens and store only their hashes.
   Add storage buckets and policies, server-side admin checks and rate limits.
5. **Realtime service** for socket connections (long-running; not a serverless function).
6. **First live connector: Twitch** (OAuth, EventSub WebSocket, reconnect, token encryption), then
   YouTube and Kick (Kick webhooks need a public HTTPS endpoint and signature checks).
7. Marketplace and admin uploads, gear, analytics history, subscriptions in Stripe test mode.

## Open questions

- TikTok LIVE: no official events API was found. Decide whether an optional, clearly disclosed
  unofficial connector is acceptable after a terms, licence and security review.
- Instagram, Facebook, X and LinkedIn capabilities need confirming against developer access.
- Marketplace artwork: who makes it, and under which licence?
- Check the LiveLoom name and logo for trademark conflicts before public use.
