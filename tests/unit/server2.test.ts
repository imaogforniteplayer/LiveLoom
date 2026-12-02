import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../../src/server/app.ts';
import { ev } from './helpers.ts';
import { fakeObs, fakeTwitch, until } from './fakes.ts';

const dir = mkdtempSync(join(tmpdir(), 'liveloom2-'));
let app: ReturnType<typeof createApp>, base: string, port: number;
let twitchFake: Awaited<ReturnType<typeof fakeTwitch>>;
let cookie = '';
const open = async () => {
  app = createApp({ dataDir: dir, distDir: 'dist', twitchUrls: twitchFake.urls, twitchPollMs: 20 });
  port = await app.listen(0);
  base = `http://127.0.0.1:${port}`;
};
before(async () => {
  twitchFake = await fakeTwitch({ pendingPolls: 1 });
  await open();
});
after(async () => {
  await app.close();
  await twitchFake.close();
  rmSync(dir, { recursive: true, force: true });
});

const call = (path: string, body?: unknown, extra: Record<string, string> = {}) =>
  fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const state = async () => (await (await call('/api/state')).json()) as any;
const png = (w = 64, h = 64) => {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

test('library: 48 built-in items, favourites, files served safely, add to an overlay', async () => {
  const { items } = (await (await call('/api/library/items')).json()) as any;
  assert.equal(items.length, 48);
  const file = await call('/api/library/file/lib-frame-01');
  assert.equal(file.headers.get('content-type'), 'image/svg+xml');
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  assert.match(file.headers.get('content-security-policy')!, /sandbox/);
  assert.match(await file.text(), /^<svg/);
  assert.equal((await call('/api/library/file/lib-frame-99')).status, 404);
  assert.equal((await call('/api/library/file/..%2f..%2fetc%2fpasswd')).status, 404);
  assert.match(
    (await call('/api/library/file/lib-badge-02?download=1')).headers.get('content-disposition')!,
    /attachment/,
  );
  await call('/api/library/favourite', { id: 'lib-frame-01', on: true });
  assert.deepEqual((await state()).library.favourites, ['lib-frame-01']);
  const o = (await state()).overlays[0];
  const r = await call('/api/library/use', { id: 'lib-badge-03', overlayId: o.id });
  assert.equal(r.status, 200);
  const after = (await state()).overlays.find((x: any) => x.id === o.id);
  const added = after.elements.at(-1);
  assert.equal(added.kind, 'image');
  assert.match(added.props.src, /^data:image\/svg\+xml;base64,/);
  assert.ok(added.w <= after.width && added.h <= after.height);
  assert.equal((await call('/api/library/use', { id: 'lib-badge-03', overlayId: 'nope' })).status, 404);
  assert.equal((await call('/api/library/use', { id: 'nope', overlayId: o.id })).status, 404);
});

test('library: uploads are checked by their bytes, stored privately, served with their real type, removable', async () => {
  const good = await call('/api/library/upload', {
    name: 'My frame',
    category: 'frame',
    tags: ['mine'],
    data: png().toString('base64'),
  });
  assert.equal(good.status, 200);
  const item = (await good.json()) as any;
  assert.match(item.id, /^up-/);
  assert.equal(statSync(join(dir, 'uploads', `${item.id}.png`)).mode & 0o777, 0o600);
  const f = await call(`/api/library/file/${item.id}`);
  assert.equal(f.headers.get('content-type'), 'image/png');
  assert.equal((await state()).library.uploads.length, 1);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString(
    'base64',
  );
  const bad = await call('/api/library/upload', { name: 'x', category: 'frame', tags: [], data: svg });
  assert.equal(bad.status, 400);
  assert.match(((await bad.json()) as any).error, /PNG, JPEG, GIF and WebP/);
  assert.equal(
    (
      await call('/api/library/upload', {
        name: 'x',
        category: 'rocket',
        tags: [],
        data: png().toString('base64'),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call('/api/library/upload', {
        name: 'x',
        category: 'frame',
        tags: [],
        data: png(9000, 9).toString('base64'),
      })
    ).status,
    400,
  );
  assert.equal((await call('/api/library/delete', { id: 'lib-frame-01' })).status, 404);
  assert.equal((await call('/api/library/delete', { id: item.id })).status, 200);
  assert.equal((await call(`/api/library/file/${item.id}`)).status, 404);
  assert.throws(() => statSync(join(dir, 'uploads', `${item.id}.png`)));
});

test('gear: saved, sample items stay marked, links must be https', async () => {
  const s = await state();
  assert.ok(s.gear.length > 0 && s.gear.every((g: any) => g.sample && g.price === ''));
  const ok = await call('/api/gear', {
    gear: [
      { ...s.gear[0], name: 'My cam', sample: false, link: 'https://shop.example/cam', price: 'about $100' },
    ],
  });
  assert.equal(ok.status, 200);
  assert.equal((await state()).gear[0].name, 'My cam');
  assert.equal(
    (await call('/api/gear', { gear: [{ ...s.gear[0], link: 'javascript:alert(1)' }] })).status,
    400,
  );
});

test('overlay import: validated, given a new id and a new secret address', async () => {
  const o = (await state()).overlays[0];
  const { token: _t, ...doc } = o;
  const r = await call('/api/overlays/import', { overlay: { ...doc, name: 'Imported' } });
  assert.equal(r.status, 200);
  const made = (await r.json()) as any;
  assert.notEqual(made.id, o.id);
  assert.notEqual(made.token, o.token);
  const bad = await call('/api/overlays/import', { overlay: { ...doc, elements: [{ nope: true }] } });
  assert.equal(bad.status, 400);
  const evil = structuredClone(doc);
  evil.elements[0].props.src = 'javascript:alert(1)';
  assert.equal((await call('/api/overlays/import', { overlay: evil })).status, 400);
});

test('rewards: redeem through the API spends server-side points and refuses overspending', async () => {
  app.runtime.events.ingest(ev({ type: 'subscription', user: { id: 'sam', name: 'Sam' } }));
  const key = 'demo:twitch:sam';
  const st = await state();
  assert.equal(st.standings.demo.find((x: any) => x.key === key).balance, 200);
  const r1 = (await (await call('/api/redeem', { key, rewardId: 'shout' })).json()) as any;
  assert.equal(r1.ok, true);
  assert.equal((await state()).standings.demo.find((x: any) => x.key === key).balance, 100);
  const r2 = (await (await call('/api/redeem', { key, rewardId: 'song' })).json()) as any;
  assert.deepEqual(r2, { ok: false, reason: 'not_enough' });
  const pending = (await state()).redemptions[0];
  await call('/api/games', { type: 'redemption.refund', id: pending.id });
  assert.equal((await state()).standings.demo.find((x: any) => x.key === key).balance, 200);
  await call('/api/games', { type: 'redemption.refund', id: pending.id });
  assert.equal((await state()).standings.demo.find((x: any) => x.key === key).balance, 200);
});

test('history endpoint returns 30 days for each source', async () => {
  const h = (await (await call('/api/history')).json()) as any;
  assert.equal(h.days.demo.length, 30);
  assert.equal(h.days.live.length, 30);
  assert.ok(h.days.demo.some((d: any) => d.events > 0));
  assert.ok(h.days.live.every((d: any) => d.events === 0));
});

test('destinations: secrets stay on the server; unsafe addresses are refused', async () => {
  const secret = 'SECRETTOKEN123';
  const url = `https://discord.com/api/webhooks/123456/${secret}`;
  const r = await call('/api/destinations', {
    destinations: [{ kind: 'discord', name: 'Stream chat', url }],
  });
  assert.equal(r.status, 200);
  const st = await state();
  assert.equal(st.integrations.destinations.length, 1);
  assert.deepEqual(Object.keys(st.integrations.destinations[0]).sort(), ['host', 'id', 'kind', 'name']);
  assert.ok(!JSON.stringify(st).includes(secret));
  await until(
    () =>
      existsSync(join(dir, 'state.json')) && readFileSync(join(dir, 'state.json'), 'utf8').includes(secret),
    3000,
    'save',
  );
  assert.ok(readFileSync(join(dir, 'state.json'), 'utf8').includes(secret));
  assert.equal(statSync(join(dir, 'state.json')).mode & 0o777, 0o600);
  const id = st.integrations.destinations[0].id;
  // Renaming without re-entering the address keeps the saved one.
  assert.equal(
    (await call('/api/destinations', { destinations: [{ id, kind: 'discord', name: 'Renamed' }] })).status,
    200,
  );
  for (const bad of [
    'http://example.com/x',
    'https://127.0.0.1/x',
    'https://localhost/x',
    'https://example.com/api/webhooks/1/a',
  ])
    assert.equal(
      (await call('/api/destinations', { destinations: [{ kind: 'discord', name: 'x', url: bad }] })).status,
      400,
      bad,
    );
  assert.equal((await call('/api/destinations/nothere/test', {})).status, 200);
  assert.equal((await state()).integrations.destinations.length, 1);
});

test('obs: set up from the API; live events switch scenes, demo events never do', async () => {
  const obs = await fakeObs('pw');
  assert.equal((await call('/api/obs/config', { host: 'bad host', port: 4455, auto: false })).status, 400);
  assert.equal(
    (await call('/api/obs/config', { host: '127.0.0.1', port: obs.port, password: 'pw', auto: false }))
      .status,
    200,
  );
  const st0 = await state();
  assert.equal(st0.integrations.obs.config.hasPassword, true);
  assert.ok(!JSON.stringify(st0).includes('"pw"'));
  await call('/api/obs/connect', {});
  const st1 = await state();
  assert.equal(st1.integrations.obs.state, 'connected');
  assert.deepEqual(st1.integrations.obs.scenes, ['Starting', 'Gameplay', 'Chatting']);
  await call('/api/rules', {
    rules: [
      {
        id: 'sw',
        name: 'Switch on follow',
        enabled: true,
        priority: 1,
        cooldownSec: 0,
        userCooldownSec: 0,
        conditions: [],
        triggers: [{ type: 'event', event: 'follow' }],
        actions: [{ type: 'obs_scene', scene: 'Gameplay' }],
      },
    ],
  });
  app.runtime.events.ingest(ev({ type: 'follow', source: 'demo' }));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(obs.current(), 'Starting');
  app.runtime.events.ingest(ev({ type: 'follow', source: 'live' }));
  await until(() => obs.current() === 'Gameplay', 3000, 'scene switch');
  assert.equal((await call('/api/obs/scene', { scene: 'Nope' })).status, 400);
  const act = (await state()).integrations.activity;
  assert.ok(act.some((a: any) => a.kind === 'obs' && a.ok));
  await call('/api/obs/disconnect', {});
  assert.equal((await state()).integrations.obs.state, 'disconnected');
  await obs.close();
});

test('twitch: sign in with a fake Twitch; live chat reaches the engine and !points is answered in chat', async () => {
  assert.equal((await call('/api/twitch/signin', {})).status, 400);
  await call('/api/twitch/client', { clientId: 'abcdefghij0123456789abcdefghij' });
  await call('/api/twitch/signin', {});
  assert.equal((await state()).integrations.twitch.state, 'waiting_for_approval');
  await until(
    () =>
      twitchFake.sockets.length > 0 &&
      twitchFake.calls.some((c) => c.path === '/helix/eventsub/subscriptions'),
    4000,
    'subscriptions',
  );
  await until(
    () => twitchFake.calls.filter((c) => c.path === '/helix/eventsub/subscriptions').length >= 6,
    4000,
  );
  const t = (await state()).integrations.twitch;
  assert.equal(t.login, 'streamer');
  assert.ok(!JSON.stringify(await state()).includes('access-1'));
  assert.ok(!JSON.stringify(await state()).includes('refresh-1'));
  twitchFake.notify(
    twitchFake.sockets[0]!,
    'channel.chat.message',
    { chatter_user_id: '77', chatter_user_name: 'Viewer', message: { text: '!points' } },
    'live-1',
  );
  await until(() => twitchFake.calls.some((c) => c.path === '/helix/chat/messages'), 4000, 'chat reply');
  const reply = twitchFake.calls.find((c) => c.path === '/helix/chat/messages')!;
  assert.match(reply.body.message, /^Viewer: 1 points, level 1$/);
  const live = (await state()).events.find((e: any) => e.id === 'live-1');
  assert.equal(live.source, 'live');
  // Demo comments never produce chat messages.
  const before = twitchFake.calls.filter((c) => c.path === '/helix/chat/messages').length;
  app.runtime.events.ingest(ev({ type: 'comment', message: '!points', source: 'demo' }));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(twitchFake.calls.filter((c) => c.path === '/helix/chat/messages').length, before);
});

test('settings survive a restart; tokens are on disk only and the connection resumes', async () => {
  const fileText = readFileSync(join(dir, 'state.json'), 'utf8');
  await app.close();
  assert.ok(readFileSync(join(dir, 'state.json'), 'utf8').includes('refresh-1'));
  const sessionsBefore = twitchFake.sessions();
  await open();
  const st = await state();
  assert.equal(st.gear[0].name, 'My cam');
  assert.equal(st.library.favourites[0], 'lib-frame-01');
  assert.equal(st.integrations.destinations[0].name, 'Renamed');
  assert.equal(st.integrations.twitch.login, 'streamer');
  await until(() => twitchFake.sessions() > sessionsBefore, 4000, 'resumed connection');
  assert.ok(fileText.length > 0);
});

test('lock: off by default; when on the Studio API and socket need sign-in, overlays do not', async () => {
  assert.deepEqual(await (await call('/api/auth/status')).json(), { locked: false, authed: true });
  assert.equal((await call('/api/auth/set', { password: 'short' })).status, 400);
  const set = await call('/api/auth/set', { password: 'correct horse' });
  assert.equal(set.status, 200);
  const setCookie = set.headers.get('set-cookie')!;
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  const mine = setCookie.split(';')[0]!;
  const overlay = ((await (await call('/api/state', undefined, { Cookie: mine })).json()) as any).overlays[0];
  cookie = '';
  assert.equal((await call('/api/state')).status, 401);
  assert.equal((await call('/api/gear', { gear: [] })).status, 401);
  assert.equal((await call('/api/library/items')).status, 401);
  assert.deepEqual(await (await call('/api/auth/status')).json(), { locked: true, authed: false });
  const studio = new WebSocket(`ws://127.0.0.1:${port}/ws/studio`, { headers: { Origin: base } } as any);
  const studioOutcome = await new Promise<string>((res) => {
    studio.on('open', () => res('open'));
    studio.on('error', () => res('denied'));
  });
  assert.equal(studioOutcome, 'denied');
  const ow = new WebSocket(`ws://127.0.0.1:${port}/ws/overlay?token=${overlay.token}`);
  assert.equal(
    await new Promise<string>((res) => {
      ow.on('open', () => res('open'));
      ow.on('error', () => res('denied'));
    }),
    'open',
  );
  ow.close();
  assert.ok([200, 503].includes((await call('/o/anything')).status)); // overlay page stays public (503 only if the UI is not built)
  const wrong = await call('/api/auth/login', { password: 'nope nope' });
  assert.equal(wrong.status, 401);
  const right = await call('/api/auth/login', { password: 'correct horse' });
  assert.equal(right.status, 200);
  cookie = right.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await call('/api/state')).status, 200);
  assert.ok(!readFileSync(join(dir, 'state.json'), 'utf8').includes('correct horse'));
  // Changing needs the current password.
  assert.equal((await call('/api/auth/set', { password: 'another long one', current: 'wrong' })).status, 400);
  const logout = await call('/api/auth/logout', {});
  assert.equal(logout.status, 200);
  assert.equal((await call('/api/state')).status, 401);
  cookie = right.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await call('/api/state')).status, 401, 'logged-out cookie must stop working');
  const again = await call('/api/auth/login', { password: 'correct horse' });
  cookie = again.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await call('/api/auth/remove', { password: 'bad' })).status, 400);
  assert.equal((await call('/api/auth/remove', { password: 'correct horse' })).status, 200);
  cookie = '';
  assert.equal((await call('/api/state')).status, 200);
});

test('lock: repeated wrong passwords pause further tries, even a correct one', async () => {
  await call('/api/auth/set', { password: 'correct horse' });
  cookie = '';
  let tries = 0;
  while ((await call('/api/auth/login', { password: `bad${tries}` })).status === 401)
    if (++tries > 6) assert.fail('never paused');
  assert.ok(tries <= 5);
  assert.equal((await call('/api/auth/login', { password: 'correct horse' })).status, 429);
});
