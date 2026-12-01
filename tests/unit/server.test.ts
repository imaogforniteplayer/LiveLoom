import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createApp } from '../../src/server/app.ts';
import { Store } from '../../src/server/store.ts';

const dir = mkdtempSync(join(tmpdir(), 'liveloom-'));
let app: ReturnType<typeof createApp>, port: number, base: string;
before(async () => {
  app = createApp({ dataDir: dir, distDir: 'dist' });
  port = await app.listen(0);
  base = `http://127.0.0.1:${port}`;
});
after(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const state = async () => (await (await fetch(`${base}/api/state`)).json()) as any;
const statusWithHost = (host: string) =>
  new Promise<number>((resolve, reject) => {
    request({ port, host: '127.0.0.1', path: '/api/state', headers: { host } }, (res) => {
      res.resume();
      resolve(res.statusCode!);
    })
      .on('error', reject)
      .end();
  });

/** Collects messages from the moment the socket is created. */
function socket(path: string, origin?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, origin ? { origin } : {});
  const messages: any[] = [];
  ws.on('message', (d) => messages.push(JSON.parse(d.toString())));
  const opened = new Promise<boolean>((r) => {
    ws.on('open', () => r(true));
    ws.on('error', () => r(false));
  });
  const waitFor = async (match: (m: any) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const m = messages.find(match);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('message not received');
  };
  return { ws, messages, opened, waitFor };
}

test('rejects foreign hosts, foreign origins and non-JSON writes', async () => {
  assert.equal(await statusWithHost('evil.example'), 403);
  assert.equal(await statusWithHost(`localhost:${port}`), 200);
  assert.equal((await post('/api/demo', {}, { Origin: 'https://evil.example' })).status, 403);
  assert.equal(
    (
      await fetch(`${base}/api/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: '{}',
      })
    ).status,
    415,
  );
});

test('validates input', async () => {
  assert.equal((await post('/api/demo', { type: 'nonsense' })).status, 400);
  assert.equal((await post('/api/rules', { rules: [{}] })).status, 400);
  assert.equal((await post('/api/games', { type: 'wheel.set', wheel: { segments: [] } })).status, 400);
});

test('demo event flows through to state', async () => {
  const before = (await state()).stats.demo.totals.follows;
  assert.equal((await post('/api/demo', { type: 'follow', user: 'demo_x' })).status, 200);
  const s = await state();
  assert.equal(s.stats.demo.totals.follows, before + 1);
  assert.equal(s.events.at(-1).source, 'demo');
});

test('studio socket requires our own origin', async () => {
  assert.equal(await socket('/ws/studio').opened, false);
  assert.equal(await socket('/ws/studio', 'https://evil.example').opened, false);
  const ok = socket('/ws/studio', base);
  assert.equal(await ok.opened, true);
  await ok.waitFor((m) => m.kind === 'hello');
  ok.ws.close();
});

test('overlay socket needs the secret URL, sees no private data, and URL rotation revokes it', async () => {
  const overlay = (await state()).overlays[0];
  assert.equal(await socket('/ws/overlay?token=wrong').opened, false);
  const source = socket(`/ws/overlay?token=${overlay.token}`);
  assert.equal(await source.opened, true);
  const doc = await source.waitFor((m) => m.kind === 'overlay');
  assert.equal(doc.overlay.token, undefined);
  await post('/api/demo', { type: 'gift', user: 'demo_alert' });
  await source.waitFor((m) => m.kind === 'effect' && m.effect.title?.includes('demo_alert'));
  const liveMsg = await source.waitFor((m) => m.kind === 'live');
  assert.equal(liveMsg.live.rules, undefined);
  assert.equal(liveMsg.live.overlays, undefined);

  const closed = new Promise<number>((r) => source.ws.on('close', r));
  const rotated = (await (await post(`/api/overlays/${overlay.id}/new-url`, {})).json()) as any;
  assert.equal(await closed, 4001);
  assert.notEqual(rotated.token, overlay.token);
  assert.equal(await socket(`/ws/overlay?token=${overlay.token}`).opened, false);
});

test('overlay create, edit, duplicate, delete; the client cannot choose the token', async () => {
  const made = (await (await post('/api/overlays', { template: 'vertical' })).json()) as any;
  const saved = (await (
    await post(`/api/overlays/${made.id}`, { ...made, name: 'Mine', token: 'a'.repeat(32) })
  ).json()) as any;
  assert.deepEqual([saved.name, saved.token], ['Mine', made.token]);
  const copy = (await (await post(`/api/overlays/${made.id}/duplicate`, {})).json()) as any;
  assert.notEqual(copy.token, made.token);
  await post(`/api/overlays/${copy.id}/delete`, {});
  assert.equal(
    (await state()).overlays.some((o: any) => o.id === copy.id),
    false,
  );
});

test('a malformed socket address is refused without stopping the server', async () => {
  const reply = await new Promise<string>((resolve) => {
    const c = connect(port, '127.0.0.1', () =>
      c.write(
        `GET //[ HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      ),
    );
    let text = '';
    c.on('data', (d) => (text += d));
    c.on('close', () => resolve(text));
  });
  assert.match(reply, /403/);
  assert.equal((await fetch(`${base}/api/state`)).status, 200);
});

test('data persists across restarts and a corrupt file is preserved', async () => {
  await post('/api/commands', {
    commands: [{ command: '!saved', response: 'yes', cooldownSec: 0, enabled: true }],
  });
  await new Promise((r) => setTimeout(r, 500));
  assert.match(readFileSync(join(dir, 'state.json'), 'utf8'), /!saved/);
  assert.equal(new Store(dir).load().saved.commands[0]?.command, '!saved');
  const other = mkdtempSync(join(tmpdir(), 'liveloom-bad-'));
  writeFileSync(join(other, 'state.json'), '{broken');
  assert.equal(new Store(other).load().version, 1);
  assert.ok(readdirSync(other).some((f) => f.includes('corrupt')));
  rmSync(other, { recursive: true, force: true });
});
