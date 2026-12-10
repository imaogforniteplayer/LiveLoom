# Setting up accounts (Supabase) and the TikTok helper

LiveLoom's website runs entirely in the browser. Accounts are the only part that needs a service: a
[Supabase](https://supabase.com) project stores each person's overlays and rules and checks their limits.
Everything else (reading chat, drawing overlays, the Studio) runs in browser tabs, so there is nothing to
host and nothing to pay for beyond the Supabase plan you choose.

**Status:** all of this was written and tested against a **fake** Supabase and a Postgres test database.
It has not been tried against a real Supabase project, or with real Twitch, Google or TikTok sign-in apps.
Work through the steps in order and expect to fix small things.

## 1. The Supabase project

You need a project (it only needs to exist). Its address and public key go in `public/config.js` (copied to
`docs/config.js` by `npm run build:site`):

```js
window.LIVELOOM_CONFIG = {
  supabaseUrl: 'https://YOUR-PROJECT.supabase.co',
  supabaseAnonKey: 'the anon (public) key',
  tiktok: false,
};
```

Only the **anon / publishable** key belongs here. It is meant to be public: what a signed-in or anonymous
visitor may do is decided by the row level security in the database, not by hiding the key. **Never put a
`service_role` or secret key in this file.** LiveLoom refuses to start accounts if it finds one. Without this
file the site works exactly as before, with no accounts, keeping everything in one browser.

## 2. The database

Run `supabase/migrations/0001_*.sql` and then `0002_accounts_and_cloud_overlays.sql` (SQL editor, or
`supabase link` then `supabase db push`). Then run `supabase/seed.sql` if you want the starter data.

What `0002` does:

- Every overlay has a secret **link key**. An overlay link is only `overlay.html#o=<id>&k=<key>&m=<mode>`;
  the page asks the database for that one design with the function `get_overlay`, which only answers when
  the key matches (the key is stored hashed). Nobody can list or guess other people's designs.
- **Account levels are enforced by the database**, not by hidden buttons: a _basic_ account (email only)
  may have 3 overlays and 10 rules and no custom CSS; a _connected_ account (signed in with Twitch, Google
  or TikTok) may have 25 overlays, 100 rules and custom CSS. Changing the limits means editing the
  functions `private.overlay_limit` and `private.rule_limit`.
- `workspaces` keeps each person's rules, commands, wheel, rewards, chat safety and gear. Points, history
  and uploaded pictures stay in the browser.

## 3. Sign-in settings (Supabase dashboard, Authentication)

1. **URL configuration.** Site URL: your site, for example `https://imaogforniteplayer.github.io/liveloom/`.
   Add the same address to **Redirect URLs**. Platform sign-in sends people back to exactly this address,
   and Supabase refuses any address that is not listed.
2. **Allow manual linking** (Sign In / Providers, or "Auth settings"): needed for the **Connect** buttons on
   the Account page, which add a platform to an email account.
3. **Email.** Email sign-up works with Supabase's own mailer, which allows only a few emails an hour. For a
   public launch set up your own SMTP. If "Confirm email" is on (the default), new people must click the
   link in their email before they can sign in; the sign-in screen says so.

## 4. Sign in with Twitch, YouTube and TikTok

LiveLoom uses each platform's own sign-in page through Supabase (OAuth with PKCE). LiveLoom never sees a
streaming password. For each platform you create an app on the platform's developer site, with this as the
OAuth redirect address (Supabase shows the exact value on the provider's page):

`https://YOUR-PROJECT.supabase.co/auth/v1/callback`

then paste the app's client id and secret into Supabase (Authentication, Sign In / Providers).

- **Twitch**: built into Supabase. Create an app at <https://dev.twitch.tv/console>.
- **YouTube**: YouTube sign-in is Google sign-in (Supabase's **Google** provider). Create an OAuth client in
  Google Cloud, switch on the YouTube Data API v3 and add the scope
  `https://www.googleapis.com/auth/youtube.readonly` to the consent screen. Google may require an app
  review before people outside your test users can use that scope.
- **TikTok**: not built into Supabase, so it needs a **custom OAuth2 provider** with the identifier
  `tiktok` (TikTok Login Kit, <https://developers.tiktok.com>). TikTok reviews apps before real users can
  sign in, may not return an email address, and its response may not fit what Supabase expects. This part
  is the least certain. When it works, set `tiktok: true` in `config.js` to show the button.

Signing in with a platform proves the account is yours and unlocks the connected level. It does **not**
give LiveLoom live data from that platform: TikTok has no public live-event feed, Twitch chat is read
without sign-in, and YouTube live reading is not built.

## 5. LiveLoom Helper (TikTok LIVE on your own computer)

TikTok offers no official way to read live events from a web page. LiveLoom Helper is a small program you
run on the computer you stream from. It watches the TikTok user name you type, notices when you go live
(checking about every 30 seconds), and passes chat, gifts, likes, follows, shares and the viewer count to
LiveLoom in your browser. Nothing runs on a server, so there is nothing to pay for. The helper and a
LiveLoom tab (or an overlay link) have to stay open while you stream.

```bash
cd helper
npm install
npm install tiktok-live-connector   # the open-source library that reads TikTok LIVE; see its licence
node liveloom-helper.mjs
```

- It listens only on `127.0.0.1` and only accepts pages from `https://imaogforniteplayer.github.io` and
  `localhost`. Add another site with `LIVELOOM_ORIGINS=https://your.site node liveloom-helper.mjs`.
- It is **unofficial**. It reads TikTok's own live feed with a third-party library, which TikTok can change
  or block at any time, and TikTok's rules may not allow it. Use it at your own risk.
- It was tested against a **simulated** stream only. The field names it reads follow the library's
  documentation and have not been checked against a real LIVE.
- Safari does not let a secure page talk to `127.0.0.1`. Use Chrome, Edge or Firefox. Whether an OBS Browser
  Source allows it has not been tested.

## 6. Checks

```bash
npm run test:db        # migrations, row level security and the limits, on a throwaway PostgreSQL
npm test               # includes the fake Supabase tests and the helper tests
npm run build:site && npm run test:accounts   # sign-in, limits and links in a real browser
```
