import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromTwitchIrc, parseIrc, validChannel } from '../../src/core/platforms/twitchIrc.ts';
import { decodeLink, encodeLink, type OverlayLink } from '../../src/core/overlays/link.ts';
import { fromTemplate } from '../../src/core/overlays/templates.ts';
import { defaultSaved } from '../../src/core/runtime.ts';
import { LocalBackend } from '../../src/web/local/backend.ts';
import { TwitchWatcher } from '../../src/web/local/twitchWatch.ts';
import { ObsBrowser } from '../../src/web/local/obsBrowser.ts';
import { fakeChat, fakeObs, until } from './fakes.ts';

const line = (s: string) => {
  const m = parseIrc(s);
  assert.ok(m, `parsed: ${s}`);
  return fromTwitchIrc(m, () => 1_700_000_000_000);
};
const memory = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
};
const make = (o: ConstructorParameters<typeof LocalBackend>[0] = {}) =>
  new LocalBackend({ storage: memory(), base: () => 'https://example.github.io/liveloom/', ...o });

test('twitch chat parser: messages, cheers, subs, gifts, raids', () => {
  const chat = line(
    '@display-name=Ada;id=m1;user-id=7;tmi-sent-ts=1700000000123 :ada!ada@ada.tmi.twitch.tv PRIVMSG #chan :hello there',
  )!;
  assert.equal(chat.type, 'comment');
  assert.equal(chat.message, 'hello there');
  assert.equal(chat.user?.name, 'Ada');
  assert.equal(chat.source, 'live');
  assert.equal(chat.platform, 'twitch');
  assert.equal(chat.id, 'irc-m1');

  const action = line('@display-name=Ada;id=m2 :ada!ada@x PRIVMSG #chan :\u0001ACTION waves\u0001')!;
  assert.equal(action.message, 'waves');

  const cheer = line('@display-name=Bo;id=m3;bits=100 :bo!bo@x PRIVMSG #chan :cheer100 nice')!;
  assert.equal(cheer.type, 'gift');
  assert.deepEqual(cheer.value, { amount: 100, unit: 'bits' });

  const sub = line(
    '@display-name=Cy;id=n1;msg-id=resub;msg-param-sub-plan=2000 :tmi.twitch.tv USERNOTICE #chan :love it',
  )!;
  assert.equal(sub.type, 'subscription');
  assert.equal(sub.metadata?.tier, '2');

  const mass = line(
    '@display-name=Di;id=n2;msg-id=submysterygift;msg-param-mass-gift-count=5 :tmi.twitch.tv USERNOTICE #chan',
  )!;
  assert.equal(mass.gift?.count, 5);
  // Each gift inside a mass gift is its own notice and must not be counted twice.
  assert.equal(
    line(
      '@display-name=Di;id=n3;msg-id=subgift;msg-param-community-gift-id=99 :tmi.twitch.tv USERNOTICE #chan',
    ),
    null,
  );
  assert.equal(line('@display-name=Ed;id=n4;msg-id=subgift :tmi.twitch.tv USERNOTICE #chan')?.gift?.count, 1);

  const raid = line(
    '@display-name=Fay;id=n5;msg-id=raid;msg-param-viewerCount=42 :tmi.twitch.tv USERNOTICE #chan',
  )!;
  assert.equal(raid.type, 'raid');
  assert.equal(raid.count, 42);

  assert.equal(line(':tmi.twitch.tv 001 justinfan1 :Welcome, GLHF!'), null);
  assert.equal(parseIrc(''), null);
  assert.equal(validChannel('good_name1'), true);
  assert.equal(validChannel('no spaces'), false);
  assert.equal(validChannel('a'), false);
});

test('twitch chat parser: tag escapes and hostile text stay plain data', () => {
  const e = line('@display-name=A\\sB;id=x :a!a@a PRIVMSG #c :<script>alert(1)</script>')!;
  assert.equal(e.user?.name, 'A B');
  assert.equal(e.message, '<script>alert(1)</script>');
});

test('overlay link: round trip, size, and refusal of tampered or foreign data', async () => {
  const o = fromTemplate('alerts', 'x1', 1);
  const link: OverlayLink = { v: 1, o, mode: 'twitch', channel: 'somebody', saved: defaultSaved() };
  const code = await encodeLink(link);
  assert.match(code, /^z\.[\w-]+$/);
  const back = await decodeLink(`#${code}`);
  assert.deepEqual(back?.o, o);
  assert.equal(back?.channel, 'somebody');
  assert.equal(back?.mode, 'twitch');
  assert.equal(await decodeLink('#z.not-valid-data'), null);
  assert.equal(await decodeLink('#'), null);
  assert.equal(await decodeLink('#q.abc'), null);
  // A link that smuggles a script address into an image is refused by the overlay schema.
  const evil = structuredClone(link);
  evil.o.elements[0]!.props.src = 'javascript:alert(1)';
  assert.equal(await decodeLink(`#${await encodeLink(evil)}`), null);
  const badChannel = { ...link, channel: 'bad channel!' };
  assert.equal(await decodeLink(`#${await encodeLink(badChannel)}`), null);
  assert.ok(code.length < 40_000);
});

test('browser engine: demo events, rules, persistence across reloads', async () => {
  const storage = memory();
  const a = make({ storage });
  assert.equal((await a.request('GET', '/api/auth/status')).data.locked, false);
  const first = await a.request('POST', '/api/demo', { type: 'follow', user: 'zed' });
  assert.equal(first.status, 200);
  assert.equal(a.snapshot().stats.demo.totals.follows, 1);
  assert.equal(a.snapshot().stats.live.totals.follows, 0);
  const made = await a.request('POST', '/api/overlays', { template: 'chatting' });
  assert.equal(made.status, 200);
  const id = made.data.id as string;
  const bad = await a.request('POST', '/api/rules', { rules: [{ nope: true }] });
  assert.equal(bad.status, 400);
  assert.equal((await a.request('POST', '/api/nothing', {})).status, 404);
  a.close();
  const b = make({ storage });
  assert.ok(b.snapshot().overlays.some((o) => o.id === id));
  assert.ok(b.snapshot().overlays.length >= 2);
  b.close();
});

test('browser engine: overlay link carries the design, never secrets', async () => {
  const a = make();
  await a.request('POST', '/api/destinations', {
    destinations: [
      { kind: 'discord', name: 'Main', url: 'https://discord.com/api/webhooks/123/SECRET_TOKEN_VALUE' },
    ],
  });
  await a.request('POST', '/api/obs/config', {
    host: '127.0.0.1',
    port: 4455,
    password: 'obs-pass-123',
    auto: false,
  });
  const id = a.snapshot().overlays[0]!.id;
  const bad = await a.request('POST', `/api/overlays/${id}/link`, { mode: 'twitch', channel: '' });
  assert.equal(bad.status, 400);
  const r = await a.request('POST', `/api/overlays/${id}/link`, { mode: 'twitch', channel: '#MyChannel' });
  assert.equal(r.status, 200);
  const url = new URL(r.data.url);
  assert.equal(url.pathname, '/liveloom/overlay.html');
  assert.ok(!r.data.url.includes('SECRET_TOKEN_VALUE'));
  const link = await decodeLink(url.hash);
  assert.equal(link?.channel, 'mychannel');
  assert.equal(link?.o.id, id);
  assert.ok(link?.saved?.rules.length);
  const text = JSON.stringify(link);
  assert.ok(!text.includes('SECRET_TOKEN_VALUE') && !text.includes('obs-pass-123'));
  // The page never receives the stored address either.
  const snap = JSON.stringify(a.snapshot());
  assert.ok(!snap.includes('SECRET_TOKEN_VALUE') && !snap.includes('obs-pass-123'));
  const studio = await a.request('POST', `/api/overlays/${id}/link`, { mode: 'studio' });
  assert.equal((await decodeLink(new URL(studio.data.url).hash))?.saved, undefined);
  a.close();
});

test('browser engine: Discord posts go only to Discord and only for live events', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
  const a = make({ fetch: fetchFake });
  const bad = await a.request('POST', '/api/destinations', {
    destinations: [{ kind: 'discord', name: 'x', url: 'https://evil.example/api/webhooks/1/2' }],
  });
  assert.equal(bad.status, 400);
  const ok = await a.request('POST', '/api/destinations', {
    destinations: [
      { id: 'd1', kind: 'discord', name: 'Main', url: 'https://discord.com/api/webhooks/1/abc' },
    ],
  });
  assert.equal(ok.status, 200);
  assert.equal(a.snapshot().integrations.destinations[0]!.host, 'discord.com');
  const test = await a.request('POST', '/api/destinations/d1/test');
  assert.equal(test.data.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.init.redirect, 'error');
  assert.equal(calls[0]!.init.credentials, 'omit');
  const rules = a.snapshot().rules;
  await a.request('POST', '/api/rules', {
    rules: [
      ...rules,
      {
        id: 'to-discord',
        name: 'Tell Discord',
        enabled: true,
        priority: 10,
        triggers: [{ type: 'event', event: 'follow' }],
        conditions: [],
        actions: [{ type: 'discord', destination: 'd1', message: '{user} followed @everyone' }],
        cooldownSec: 0,
        userCooldownSec: 0,
      },
    ],
  });
  await a.request('POST', '/api/demo', { type: 'follow', user: 'demo_fan' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(calls.length, 1, 'a demo event sends nothing');
  a.runtime.events.ingest({
    id: 'live-1',
    platform: 'twitch',
    type: 'follow',
    source: 'live',
    timestamp: new Date().toISOString(),
    user: { name: 'real_fan' },
  });
  await until(() => calls.length === 2, 2000, 'discord send');
  const body = JSON.parse(String(calls[1]!.init.body));
  assert.ok(body.content.includes('real_fan'));
  assert.deepEqual(body.allowed_mentions, { parse: [] });
  assert.ok(!body.content.includes('@everyone'));
  a.close();
});

test('browser engine: reads Twitch chat from a fake chat server and keeps live apart from demo', async () => {
  const chat = await fakeChat();
  const a = make({ ircUrl: () => chat.url });
  const bad = await a.request('POST', '/api/twitch/watch', { channel: 'no way!' });
  assert.equal(bad.status, 400);
  assert.equal((await a.request('POST', '/api/twitch/watch', { channel: '#Fake_Chan' })).status, 200);
  await until(() => a.snapshot().integrations.twitch.state === 'connected', 3000, 'connected');
  assert.ok(chat.received.some((l) => l === 'JOIN #fake_chan'));
  assert.ok(chat.received.some((l) => l.startsWith('NICK justinfan')));
  assert.ok(!chat.received.some((l) => /oauth/i.test(l)), 'no token is ever sent');
  chat.send(':tmi.twitch.tv PING :tmi.twitch.tv');
  chat.send('@display-name=Ada;id=a1 :ada!ada@x PRIVMSG #fake_chan :hi');
  chat.send('@display-name=Bo;id=a2;bits=50 :bo!bo@x PRIVMSG #fake_chan :cheer50');
  chat.send('@display-name=Cy;id=a3;msg-id=sub;msg-param-sub-plan=1000 :tmi.twitch.tv USERNOTICE #fake_chan');
  await until(() => a.snapshot().stats.live.totals.comments === 1, 2000, 'live comment');
  await until(() => chat.received.includes('PONG :tmi.twitch.tv'), 2000, 'pong');
  const s = a.snapshot();
  assert.equal(s.stats.live.totals.subscriptions, 1);
  assert.equal(s.stats.demo.totals.comments, 0);
  assert.equal(s.integrations.twitch.canSendChat, false);
  assert.ok(s.integrations.twitch.subscriptions.some((x) => x.type === 'Follows' && !x.ok));
  // A dropped connection is retried by itself.
  chat.dropAll();
  await until(() => chat.clients() === 1, 5000, 'reconnect');
  await a.request('POST', '/api/twitch/stop');
  assert.equal(a.snapshot().integrations.twitch.state, 'signed_out');
  a.close();
  await chat.close();
});

test('browser chat reader reports an unreachable server instead of pretending', async () => {
  const events: unknown[] = [];
  const w = new TwitchWatcher(
    (e) => events.push(e),
    () => {},
    () => 'ws://127.0.0.1:1',
  );
  w.start('somebody');
  await until(() => w.status().state === 'error', 6000, 'error state');
  assert.match(w.status().error ?? '', /Cannot reach/);
  w.stop();
  assert.equal(w.status().state, 'idle');
});

test('browser OBS client: password, scenes, switching, wrong password', async () => {
  const fake = await fakeObs('secret');
  const good = new ObsBrowser();
  await good.connect('127.0.0.1', fake.port, 'secret');
  assert.equal(good.status().state, 'connected');
  assert.deepEqual(good.status().scenes, ['Starting', 'Gameplay', 'Chatting']);
  await good.setScene('Gameplay');
  assert.equal(fake.current(), 'Gameplay');
  await assert.rejects(good.setScene('Nope'), /no scene called/);
  good.disconnect();
  const wrong = new ObsBrowser();
  await assert.rejects(wrong.connect('127.0.0.1', fake.port, 'bad'));
  assert.match(wrong.status().error ?? '', /password/i);
  const none = new ObsBrowser();
  await assert.rejects(none.connect('127.0.0.1', fake.port, ''));
  assert.match(none.status().error ?? '', /needs a password/i);
  await fake.close();
});

test('browser engine: library uploads are checked by content and kept in the browser', async () => {
  const a = make();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  );
  const up = await a.request('POST', '/api/library/upload', {
    name: 'Dot',
    category: 'sticker',
    tags: [],
    data: png.toString('base64'),
  });
  assert.equal(up.status, 200);
  assert.match(a.fileDataUri(up.data.id) ?? '', /^data:image\/png;base64,/);
  const svg = await a.request('POST', '/api/library/upload', {
    name: 'Bad',
    category: 'sticker',
    tags: [],
    data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>').toString('base64'),
  });
  assert.equal(svg.status, 400);
  const oid = a.snapshot().overlays[0]!.id;
  const used = await a.request('POST', '/api/library/use', { id: up.data.id, overlayId: oid });
  assert.equal(used.status, 200);
  assert.match(a.fileDataUri('lib-frame-01') ?? '', /^data:image\/svg\+xml;base64,/);
  assert.equal((await a.request('POST', '/api/library/delete', { id: up.data.id })).status, 200);
  assert.equal(a.fileDataUri(up.data.id), null);
  a.close();
});

test('browser engine: points rewards work from the page and wipe really erases', async () => {
  const storage = memory();
  const a = make({ storage });
  a.runtime.events.ingest({
    id: 'c1',
    platform: 'twitch',
    type: 'comment',
    source: 'live',
    timestamp: new Date().toISOString(),
    user: { id: '1', name: 'viewer' },
    message: 'hi',
  });
  assert.ok(a.snapshot().standings.live.length >= 1);
  a.flush();
  assert.ok(storage.getItem('liveloom.studio.v1'));
  a.wipe();
  assert.equal(storage.getItem('liveloom.studio.v1'), null);
  // A closed engine must not write again.
  a.flush();
  assert.equal(storage.getItem('liveloom.studio.v1'), null);
});

test('browser engine: corrupt saved data is kept aside and defaults load', async () => {
  const storage = memory();
  storage.setItem('liveloom.studio.v1', '{not json');
  const a = make({ storage });
  assert.ok(a.snapshot().rules.length > 0);
  assert.ok([...Array(storage.length).keys()].some((i) => storage.key(i)?.includes('unreadable')));
  a.close();
});

test('browser engine: a backup restores designs and rules, and a bad file changes nothing', async () => {
  const a = make();
  const o = await a.request('POST', '/api/overlays', { template: 'chatting' });
  const rules = a.snapshot().rules;
  await a.request('POST', '/api/rules', { rules: rules.slice(0, 1) });
  const backup = JSON.parse(a.download('export').text);
  assert.equal(backup.overlays.length, 2);
  const b = make();
  assert.equal(b.snapshot().overlays.length, 1);
  const bad = await b.request('POST', '/api/restore', { backup: { ...backup, rules: [{ nope: 1 }] } });
  assert.equal(bad.status, 400);
  assert.equal(b.snapshot().overlays.length, 1, 'a bad file must change nothing');
  assert.equal((await b.request('POST', '/api/restore', { backup: { app: 'other' } })).status, 400);
  const ok = await b.request('POST', '/api/restore', { backup });
  assert.equal(ok.status, 200);
  assert.equal(b.snapshot().overlays.length, 2);
  assert.ok(b.snapshot().overlays.some((x) => x.id === o.data.id));
  assert.equal(b.snapshot().rules.length, 1);
  a.close();
  b.close();
});
