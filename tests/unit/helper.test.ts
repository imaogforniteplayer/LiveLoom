import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
// @ts-expect-error plain JavaScript module
import { startHelper } from '../../helper/src/server.mjs';
// @ts-expect-error plain JavaScript module
import { mapEvent } from '../../helper/src/map.mjs';
import {
  acceptHelperEvent,
  cleanTikTok,
  validTikTok,
  helperMessage,
} from '../../src/core/platforms/tiktok.ts';

class FakeConn extends EventEmitter {
  offline = true;
  connects = 0;
  disconnected = false;
  async connect() {
    this.connects++;
    if (this.offline) throw new Error('User is offline (not live)');
  }
  disconnect() {
    this.disconnected = true;
  }
}
const ORIGIN = 'https://site.example';
async function boot(conn = new FakeConn(), over: Record<string, unknown> = {}) {
  const helper = startHelper({
    port: 0,
    origins: [ORIGIN],
    makeConnection: async () => conn,
    pollMs: 60,
    ...over,
  });
  await new Promise((r) => setTimeout(r, 30));
  return { helper, conn };
}
const client = (port: number, origin = ORIGIN) =>
  new Promise<{ ws: WebSocket; got: any[] }>((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { origin });
    const got: any[] = [];
    ws.on('message', (d: unknown) => got.push(JSON.parse(String(d))));
    ws.on('open', () => resolve({ ws, got }));
    ws.on('error', reject);
  });
const until = async (fn: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 15));
  }
};

test('names: TikTok user names are cleaned and checked', () => {
  assert.equal(cleanTikTok(' @Some.User_1 '), 'some.user_1');
  assert.equal(validTikTok('some.user_1'), true);
  for (const bad of ['', 'a', 'x'.repeat(25), 'has space', 'a/b', 'ends.', '../etc', 'ünï'])
    assert.equal(validTikTok(bad), false, bad);
});

test('helper only accepts pages from allowed origins', async () => {
  const { helper } = await boot();
  try {
    await assert.rejects(client(helper.port(), 'https://evil.example'));
    await assert.rejects(
      new Promise((res, rej) => {
        const ws = new WebSocket(`ws://127.0.0.1:${helper.port()}`);
        ws.on('open', () => res(undefined));
        ws.on('error', rej);
      }),
      'no origin at all is refused too',
    );
    const ok = await client(helper.port());
    await until(() => ok.got.length > 0);
    assert.equal(helperMessage.safeParse(ok.got[0]).success, true);
    ok.ws.close();
  } finally {
    await helper.close();
  }
});

test('helper waits for the stream to start, then reports live and passes events on', async () => {
  const { helper, conn } = await boot();
  try {
    const { ws, got } = await client(helper.port());
    ws.send(JSON.stringify({ type: 'watch', username: '@Streamer_1' }));
    await until(() => got.some((m) => m.type === 'status' && m.state === 'offline'));
    assert.ok(conn.connects >= 1);
    conn.offline = false;
    await until(() => got.some((m) => m.type === 'status' && m.state === 'live'), 4000);
    conn.emit('chat', { comment: 'hi there', user: { uniqueId: 'fan1', nickname: 'Fan One' } });
    conn.emit('gift', {
      giftName: 'Rose',
      repeatCount: 3,
      diamondCount: 1,
      giftType: 1,
      repeatEnd: true,
      user: { uniqueId: 'fan2' },
    });
    conn.emit('gift', {
      giftName: 'Rose',
      repeatCount: 1,
      giftType: 1,
      repeatEnd: false,
      user: { uniqueId: 'fan2' },
    });
    conn.emit('roomUser', { viewerCount: 42 });
    conn.emit('like', { likeCount: 7, user: { uniqueId: 'fan3' } });
    await until(() => got.filter((m) => m.type === 'event').length >= 4);
    const events = got.filter((m) => m.type === 'event');
    assert.equal(events.length, 4, 'the unfinished gift streak is not counted');
    const parsed = events.map((m) => acceptHelperEvent(m.event));
    assert.ok(parsed.every(Boolean), 'every event passes the LiveLoom event check');
    assert.equal(parsed[0]!.message, 'hi there');
    assert.equal(parsed[1]!.gift?.count, 3);
    assert.equal(parsed[1]!.value?.amount, 3);
    assert.equal(parsed[2]!.count, 42);
    assert.ok(parsed.every((e) => e!.platform === 'tiktok' && e!.source === 'live'));
    // The stream ends: the helper goes back to waiting.
    conn.emit('streamEnd');
    await until(() => got.some((m) => m.type === 'status' && m.state === 'ended'));
    ws.close();
  } finally {
    await helper.close();
  }
});

test('helper shares one connection between pages and stops when the last one leaves', async () => {
  const { helper, conn } = await boot(new FakeConn(), {});
  conn.offline = false;
  try {
    const a = await client(helper.port());
    const b = await client(helper.port());
    a.ws.send(JSON.stringify({ type: 'watch', username: 'shared_user' }));
    await until(() => a.got.some((m) => m.state === 'live'));
    b.ws.send(JSON.stringify({ type: 'watch', username: 'shared_user' }));
    await until(() => b.got.some((m) => m.state === 'live'));
    assert.equal(conn.connects, 1, 'one connection for both pages');
    a.ws.send(JSON.stringify({ type: 'stop', username: 'shared_user' }));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(conn.disconnected, false, 'still used by the other page');
    b.ws.close();
    await until(() => conn.disconnected);
    a.ws.close();
  } finally {
    await helper.close();
  }
});

test('helper ignores bad names and bad messages, and says so when the connector is missing', async () => {
  const { helper } = await boot(new FakeConn(), {
    makeConnection: async () => {
      throw new Error('Cannot find package');
    },
  });
  try {
    const { ws, got } = await client(helper.port());
    ws.send('not json');
    ws.send(JSON.stringify({ type: 'watch', username: '../../etc/passwd' }));
    ws.send(JSON.stringify({ type: 'watch', username: 'ok_name' }));
    await until(() => got.some((m) => m.state === 'no_connector'));
    assert.match(got.find((m) => m.state === 'no_connector').error, /npm install tiktok-live-connector/);
    assert.equal(got.filter((m) => m.type === 'status' && m.username !== 'ok_name').length, 0);
    ws.close();
  } finally {
    await helper.close();
  }
});

test('events from outside are labelled TikTok and live whatever they claim, and junk is dropped', () => {
  const e = acceptHelperEvent({
    id: 'x1',
    type: 'comment',
    platform: 'twitch',
    source: 'demo',
    timestamp: new Date().toISOString(),
    message: 'hello',
    metadata: { a: 1 },
  });
  assert.equal(e?.platform, 'tiktok');
  assert.equal(e?.source, 'live');
  assert.deepEqual(e?.metadata, {});
  assert.equal(acceptHelperEvent(null), null);
  assert.equal(acceptHelperEvent({ type: 'explode' }), null);
  assert.equal(acceptHelperEvent({ id: 'x', type: 'comment', timestamp: 'yesterday' }), null);
  assert.equal(mapEvent('chat', {}), null, 'a chat with no text is dropped');
  assert.equal(mapEvent('unknown-thing', {}), null);
  assert.equal(
    mapEvent('gift', { user: { avatar: 'x' } }).gift.name,
    'a gift',
    'missing fields give a plainer event',
  );
});
