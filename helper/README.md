# LiveLoom Helper

Reads a TikTok LIVE on **your own computer** and hands the events to LiveLoom in your browser. See
[`docs/SETUP.md`](../docs/SETUP.md#5-liveloom-helper-tiktok-live-on-your-own-computer) for what it is, the
risks and how to run it.

```bash
npm install
npm install tiktok-live-connector
node liveloom-helper.mjs
```

It is unofficial, listens only on `127.0.0.1:47321`, accepts only allowed website origins, and has only
been tested against a simulated stream. `npm test` in the project root runs its tests.
