# Where to resume

0.3.0 moved the product into the browser (static site, in-page Studio, overlay links). 0.4.0 adds accounts
on Supabase (email, Twitch, Google/YouTube, optional TikTok), overlays stored in the account with
database-enforced limits, the LiveLoom Helper for TikTok LIVE, and overlay v2 (new elements, wording,
looks, gradients, glow, custom CSS). Billing, the marketplace business side and the admin dashboard are
not started.

## Next, in order

1. **Tidy up:** GitHub Actions has now run `npm install`, the typecheck with the official React and `ws`
   types, all tests and the database job successfully. Still to do: commit `package-lock.json` and
   switch CI to `npm ci`, delete `tooling/offline-types` and `tsconfig.offline.json`, add ESLint.
2. **Real-world checks nobody has done yet:** an overlay link inside OBS and other link-based apps; the Twitch chat reader on a quiet real channel; Safari and Firefox; OBS from the page; the Twitch
   connector on a quiet test channel (does every subscription show as accepted, does chat sending
   work, does a reconnect survive a real Twitch maintenance reconnect); OBS scene switching; a real
   Discord webhook.
3. **Move to Next.js App Router.** Keep `src/core`; port `src/web` pages; replace `src/server`.
4. **Supabase, finish the job:** migrations 0001 and 0002 are applied and sign-in works in code, but the
   dashboard steps (redirect URL, manual linking, Twitch and Google apps, optional TikTok provider, email
   settings) are the owner's, and the real flow has only been tested against a fake. Still to build:
   password reset and email verification screens, account deletion, and moving integration secrets
   to encrypted columns or a secrets store, never plain JSON.
5. **Realtime service** for socket connections (long-running; not a serverless function). The Twitch
   and OBS connectors move there too.
6. **More connectors:** YouTube (OAuth, live chat polling or streaming), Kick (webhooks need a public
   HTTPS endpoint and signature checks).
7. Marketplace with admin uploads, licences and moderation; subscriptions in Stripe **test mode**;
   admin dashboard; a hosted text-to-speech option.

## Open questions

- TikTok LIVE: no official events API was found. LiveLoom Helper (`helper/`) reads LIVE events through the
  user-installed `tiktok-live-connector` and is labelled unofficial. It has only been tested against a
  simulated stream. A terms, licence and security review is still open, as are TikTok app review for
  TikTok sign-in and the field names the real library sends.
- Overlays not built, seen in other tools' lists: Spotify and SoundCloud now playing and song requests
  (they need those services' own sign-in, so "now playing" is typed by hand), 3D and themed packs, a
  text-to-speech service, points leaderboard and reward shop overlays (they need extra live data), and
  other mini-games beyond the simple plinko. TikFinity's own pages do not list their overlays, so full
  parity with it cannot be checked.
- Gifting simulator: everything is a labelled simulation by design (Epic offers no way to send real gifts, friend requests or read a wallet from an app). The shop feed's address and answer format were checked against its live answer, but the cosmetics catalogue search, automatic refresh and artwork loading were only tested against recorded answers. The self-hosted server's overlay links update over WebSockets, but a real OBS browser source and real TikTok or Twitch viewers typing `!friend` and `!gift` were not tested from here. Ideas not built: shared accounts with live cloud sync between devices, per-viewer wallets, a sound-file picker, and per-overlay resolution presets.
- Instagram, Facebook, X and LinkedIn capabilities need confirming against developer access.
- Marketplace artwork: who makes it, and under which licence? The built-in library is drawn by code
  and has no third-party artwork.
- Check the LiveLoom name and logo for trademark conflicts before public use.
- Contact details for the Contact page: none were given, so none are shown.
