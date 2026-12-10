#!/usr/bin/env node
// LiveLoom Helper. Run it on the computer you stream from, then use LiveLoom in your browser.
//   npm install            (once, in this folder)
//   npm install tiktok-live-connector   (once: the library that reads TikTok LIVE, see README)
//   node liveloom-helper.mjs
import { startHelper, VERSION } from './src/server.mjs';

const origins = [
  'https://imaogforniteplayer.github.io',
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
  ...(process.env.LIVELOOM_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^https:\/\/[\w.-]+(:\d+)?$/.test(s)),
];

async function makeConnection(username) {
  const lib = await import('tiktok-live-connector');
  const Connection = lib.TikTokLiveConnection ?? lib.WebcastPushConnection;
  if (!Connection) throw new Error('unsupported connector version');
  return new Connection(username);
}

const helper = startHelper({ origins, makeConnection, log: (m) => console.log(m) });
console.log(`LiveLoom Helper ${VERSION} is running on ws://127.0.0.1:${helper.port()}`);
console.log('Allowed pages:', origins.map(String).join(', '));
console.log('Leave this window open while you stream. Press Ctrl+C to stop.');
