# Where to resume

0.2.0 covers parts of phases 1 to 8 and 10, plus a first database migration. Accounts, billing, the
marketplace business side and the admin dashboard are not started.

## Next, in order

1. **Verify on a machine with registry access:** `npm install`, strict `npm run typecheck` (never run
   with official React or `ws` types), all tests, commit the lock file, delete `tooling/offline-types`,
   add ESLint.
2. **Real-world checks nobody has done yet:** an overlay inside OBS (Windows, macOS); the Twitch
   connector on a quiet test channel (does every subscription show as accepted, does chat sending
   work, does a reconnect survive a real Twitch maintenance reconnect); OBS scene switching; a real
   Discord webhook.
3. **Move to Next.js App Router.** Keep `src/core`; port `src/web` pages; replace `src/server`.
4. **Supabase:** create a project, push migrations, add registration, sign-in, reset and verification,
   then replace `Store` with repositories. Regenerate overlay tokens and store only their hashes. Move
   integration secrets to encrypted columns or a secrets store, never plain JSON.
5. **Realtime service** for socket connections (long-running; not a serverless function). The Twitch
   and OBS connectors move there too.
6. **More connectors:** YouTube (OAuth, live chat polling or streaming), Kick (webhooks need a public
   HTTPS endpoint and signature checks).
7. Marketplace with admin uploads, licences and moderation; subscriptions in Stripe **test mode**;
   admin dashboard; video overlay element; a hosted text-to-speech option.

## Open questions

- TikTok LIVE: no official events API was found. Decide whether an optional, clearly disclosed
  unofficial connector is acceptable after a terms, licence and security review.
- Instagram, Facebook, X and LinkedIn capabilities need confirming against developer access.
- Marketplace artwork: who makes it, and under which licence? The built-in library is drawn by code
  and has no third-party artwork.
- Check the LiveLoom name and logo for trademark conflicts before public use.
- Contact details for the Contact page: none were given, so none are shown.
