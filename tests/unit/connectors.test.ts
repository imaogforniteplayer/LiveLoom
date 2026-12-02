import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TwitchConnector, type Tokens } from '../../src/server/integrations/twitch.ts';
import { ObsClient } from '../../src/server/integrations/obs.ts';
import { postJson } from '../../src/server/integrations/outbound.ts';
import type { UniversalEvent } from '../../src/core/events/schema.ts';
import { fakeObs, fakeTwitch, until } from './fakes.ts';

const CLIENT_ID = 'abcdefghij0123456789abcdefghij';
async function signedIn(
  fake: Awaited<ReturnType<typeof fakeTwitch>>,
  extra: Partial<ConstructorParameters<typeof TwitchConnector>[0]> = {},
) {
  const events: UniversalEvent[] = [];
  const saved: (Tokens | null)[] = [];
  const t = new TwitchConnector({
    urls: fake.urls,
    tokens: null,
    save: (x) => saved.push(x),
    onEvent: (e) => events.push(e),
    pollMs: 20,
    keepaliveGraceMs: 150,
    reconnectBaseMs: 20,
    ...extra,
  });
  await t.signIn(CLIENT_ID);
  return { t, events, saved };
}

test('twitch: device sign-in, then EventSub subscriptions for each granted permission', async () => {
  const fake = await fakeTwitch({ pendingPolls: 2 });
  const { t, saved } = await signedIn(fake);
  assert.equal(t.status().state, 'waiting_for_approval');
  assert.equal(t.status().userCode, 'ABCD1234');
  await until(() => t.status().state === 'connected', 3000, 'connected');
  assert.equal(t.status().login, 'streamer');
  assert.equal(saved.at(-1)?.refreshToken, 'refresh-1');
  const device = fake.calls.find((c) => c.path === '/oauth2/device')!;
  assert.equal(device.body.client_id, CLIENT_ID);
  assert.match(device.body.scopes, /user:read:chat/);
  const subs = fake.calls.filter((c) => c.path === '/helix/eventsub/subscriptions');
  assert.deepEqual(
    subs.map((c) => c.body.type),
    [
      'channel.chat.message',
      'channel.follow',
      'channel.subscribe',
      'channel.subscription.gift',
      'channel.cheer',
      'channel.raid',
    ],
  );
  assert.ok(
    subs.every((c) => c.body.transport.method === 'websocket' && c.body.transport.session_id === 'session-1'),
  );
  assert.ok(subs.every((c) => c.auth === 'Bearer access-1'));
  assert.deepEqual(subs.find((c) => c.body.type === 'channel.follow')!.body.condition, {
    broadcaster_user_id: '123',
    moderator_user_id: '123',
  });
  assert.equal(subs.find((c) => c.body.type === 'channel.follow')!.body.version, '2');
  assert.equal(t.status().canSendChat, true);
  assert.ok(t.status().subscriptions.every((s) => s.ok));
  t.stop();
  await fake.close();
});

test("twitch: notifications become live events and repeated message ids are the engine's job", async () => {
  const fake = await fakeTwitch({ pendingPolls: 0 });
  const { t, events } = await signedIn(fake);
  await until(() => t.status().state === 'connected');
  fake.notify(
    fake.sockets[0]!,
    'channel.chat.message',
    { chatter_user_id: '9', chatter_user_name: 'Mia', message: { text: 'hello' } },
    'msg-1',
  );
  fake.notify(fake.sockets[0]!, 'channel.follow', { user_id: '8', user_name: 'Noa' }, 'msg-2');
  fake.notify(fake.sockets[0]!, 'channel.unknown', { a: 1 }, 'msg-3');
  await until(() => events.length === 2);
  assert.equal(events[0]!.source, 'live');
  assert.equal(events[0]!.platform, 'twitch');
  assert.equal(events[0]!.id, 'msg-1');
  assert.equal(events[0]!.message, 'hello');
  assert.equal(events[1]!.type, 'follow');
  t.stop();
  await fake.close();
});

test('twitch: missing permissions and refused subscriptions are reported, not hidden', async () => {
  const fake = await fakeTwitch({ pendingPolls: 0, scopes: ['user:read:chat'] });
  fake.state.subFail.add('channel.raid');
  const { t } = await signedIn(fake);
  await until(() => t.status().state === 'connected');
  const by = Object.fromEntries(t.status().subscriptions.map((s) => [s.type, s]));
  assert.equal(by['channel.chat.message']!.ok, true);
  assert.equal(by['channel.follow']!.ok, false);
  assert.match(by['channel.follow']!.reason!, /Missing permission moderator:read:followers/);
  assert.equal(by['channel.raid']!.ok, false);
  assert.match(by['channel.raid']!.reason!, /authorization/);
  assert.equal(t.status().canSendChat, false);
  assert.equal(fake.calls.filter((c) => c.body?.type === 'channel.follow').length, 0);
  assert.deepEqual(await t.sendChat('hi'), { ok: false, error: 'Chat sending is not connected.' });
  t.stop();
  await fake.close();
});

test('twitch: session_reconnect moves to the new socket without resubscribing', async () => {
  const fake = await fakeTwitch({ pendingPolls: 0 });
  const { t, events } = await signedIn(fake);
  await until(() => t.status().state === 'connected');
  const first = fake.sockets[0]!;
  first.send(
    JSON.stringify({
      metadata: {
        message_id: 'r',
        message_type: 'session_reconnect',
        message_timestamp: '2026-12-02T00:00:00Z',
      },
      payload: { session: { id: 'session-1', reconnect_url: fake.wsUrl } },
    }),
  );
  await until(() => fake.sockets.length === 2, 3000, 'second socket');
  await until(() => first.readyState === 3, 3000, 'old socket closed');
  fake.notify(fake.sockets[1]!, 'channel.follow', { user_id: '8', user_name: 'Noa' }, 'after');
  await until(() => events.length === 1);
  assert.equal(fake.calls.filter((c) => c.path === '/helix/eventsub/subscriptions').length, 6);
  assert.equal(t.status().state, 'connected');
  t.stop();
  await fake.close();
});

test('twitch: a silent connection is dropped and a fresh session resubscribes', async () => {
  const fake = await fakeTwitch({ pendingPolls: 0, keepaliveSec: 1 });
  const { t } = await signedIn(fake, { keepaliveGraceMs: 100 });
  await until(() => t.status().state === 'connected');
  await until(() => fake.sessions() >= 2, 5000, 'new session after silence');
  await until(
    () => fake.calls.filter((c) => c.path === '/helix/eventsub/subscriptions').length >= 12,
    5000,
    'resubscribe',
  );
  assert.ok(
    fake.calls
      .filter((c) => c.path === '/helix/eventsub/subscriptions')
      .slice(6)
      .every((c) => c.body.transport.session_id === 'session-2'),
  );
  t.stop();
  await fake.close();
});

test('twitch: expiring tokens are refreshed first and the single-use refresh token is saved', async () => {
  const fake = await fakeTwitch({ pendingPolls: 0 });
  const saved: (Tokens | null)[] = [];
  const old: Tokens = {
    clientId: CLIENT_ID,
    accessToken: 'stale',
    refreshToken: 'r0',
    expiresAt: Date.now() + 1000,
    scopes: ['user:read:chat', 'user:write:chat'],
    userId: '123',
    login: 'streamer',
  };
  const t = new TwitchConnector({
    urls: fake.urls,
    tokens: old,
    save: (x) => saved.push(x),
    onEvent: () => {},
    keepaliveGraceMs: 150,
  });
  t.start();
  await until(() => t.status().state === 'connected');
  assert.equal(saved.at(-1)?.refreshToken, 'r0+');
  assert.ok(
    fake.calls
      .filter((c) => c.path === '/helix/eventsub/subscriptions')
      .every((c) => c.auth === 'Bearer access-after-r0'),
  );
  t.stop();
  await fake.close();
});

test('twitch: a refused refresh signs out and forgets the tokens', async () => {
  const fake = await fakeTwitch();
  fake.state.refreshFails = true;
  const saved: (Tokens | null)[] = [];
  const old: Tokens = {
    clientId: CLIENT_ID,
    accessToken: 'stale',
    refreshToken: 'r0',
    expiresAt: Date.now() + 1000,
    scopes: [],
    userId: '1',
    login: 'streamer',
  };
  const t = new TwitchConnector({
    urls: fake.urls,
    tokens: old,
    save: (x) => saved.push(x),
    onEvent: () => {},
  });
  t.start();
  await until(() => t.status().state === 'signed_out');
  assert.match(t.status().error ?? '', /sign in again/);
  assert.equal(saved.at(-1), null);
  assert.equal(t.hasSignedIn(), false);
  await fake.close();
});

test('twitch: sending chat posts as the signed-in user, reports drops, and rate limits', async () => {
  const fake = await fakeTwitch({ pendingPolls: 0 });
  const { t } = await signedIn(fake);
  await until(() => t.status().state === 'connected');
  assert.deepEqual(await t.sendChat('hello chat'), { ok: true });
  const call = fake.calls.find((c) => c.path === '/helix/chat/messages')!;
  assert.deepEqual(call.body, { broadcaster_id: '123', sender_id: '123', message: 'hello chat' });
  assert.equal(call.auth, 'Bearer access-1');
  fake.state.chatReply = { is_sent: false, drop_reason: { code: 'msg_duplicate' } };
  assert.match((await t.sendChat('hello chat')).error!, /msg_duplicate/);
  fake.state.chatReply = { is_sent: true };
  for (let i = 0; i < 13; i++) await t.sendChat(`m${i}`);
  assert.match((await t.sendChat('one more')).error!, /rate limit/);
  t.stop();
  await fake.close();
});

test('twitch: sign out revokes the token and clears everything', async () => {
  const fake = await fakeTwitch({ pendingPolls: 0 });
  const { t, saved } = await signedIn(fake);
  await until(() => t.status().state === 'connected');
  await t.signOut();
  assert.equal(saved.at(-1), null);
  assert.equal(t.status().state, 'signed_out');
  assert.equal(t.status().login, undefined);
  assert.equal(fake.calls.find((c) => c.path === '/oauth2/revoke')!.body.token, 'access-1');
  await fake.close();
});

test('twitch: a bad client id is refused before anything is sent', async () => {
  const fake = await fakeTwitch();
  const t = new TwitchConnector({ urls: fake.urls, tokens: null, save: () => {}, onEvent: () => {} });
  await t.signIn('not valid!');
  assert.equal(t.status().state, 'error');
  assert.equal(fake.calls.length, 0);
  await fake.close();
});

test('obs: authenticates with the SHA-256 challenge, lists scenes, switches only to real ones', async () => {
  const obs = await fakeObs('secret');
  const c = new ObsClient();
  await c.connect('127.0.0.1', obs.port, 'secret');
  assert.equal(c.status().state, 'connected');
  assert.deepEqual(c.status().scenes, ['Starting', 'Gameplay', 'Chatting']);
  assert.equal(c.status().current, 'Starting');
  await c.setScene('Gameplay');
  assert.equal(obs.current(), 'Gameplay');
  assert.equal(c.status().current, 'Gameplay');
  await assert.rejects(c.setScene('Nope'), /no scene called "Nope"/);
  assert.equal(obs.requests.filter((r) => r.type === 'SetCurrentProgramScene').length, 1);
  c.disconnect();
  await assert.rejects(c.setScene('Gameplay'), /not connected/);
  await obs.close();
});

test('obs: wrong password and missing password give clear errors', async () => {
  const obs = await fakeObs('secret');
  const c = new ObsClient();
  await assert.rejects(c.connect('127.0.0.1', obs.port, 'wrong'), /password/i);
  assert.equal(c.status().state, 'error');
  await assert.rejects(c.connect('127.0.0.1', obs.port, ''), /password/i);
  await obs.close();
  const open = await fakeObs(null);
  await new ObsClient().connect('127.0.0.1', open.port, '');
  await open.close();
});

test('obs: unreachable or invalid targets fail fast with a plain message', async () => {
  const c = new ObsClient(() => {}, 500);
  await assert.rejects(c.connect('127.0.0.1', 1, ''), /reach OBS/);
  await assert.rejects(c.connect('bad host!', 4455, ''));
  assert.equal(c.status().state, 'error');
});

test('outbound: sends one POST to the vetted address; private answers and redirects are refused', async () => {
  const sent: any[] = [];
  const pub = async () => [{ address: '93.184.216.34', family: 4 }];
  const ok = await postJson(
    'webhook',
    'https://example.com/hook?token=SECRET',
    { a: 1 },
    { resolve: pub, transport: async (r) => (sent.push(r), { status: 204 }) },
  );
  assert.deepEqual(ok, { ok: true, status: 204 });
  assert.equal(sent[0].address, '93.184.216.34');
  assert.equal(sent[0].body, '{"a":1}');
  const priv = await postJson(
    'webhook',
    'https://example.com/hook',
    {},
    {
      resolve: async () => [
        { address: '10.0.0.5', family: 4 },
        { address: '93.184.216.34', family: 4 },
      ],
      transport: async () => assert.fail('must not connect'),
    },
  );
  assert.equal(priv.ok, false);
  const redirect = await postJson(
    'webhook',
    'https://example.com/hook',
    {},
    { resolve: pub, transport: async () => ({ status: 302 }) },
  );
  assert.equal(redirect.ok, false);
  const failed = await postJson(
    'webhook',
    'https://example.com/hook?token=SECRET',
    {},
    {
      resolve: pub,
      transport: async () => {
        throw new Error('boom SECRET');
      },
    },
  );
  assert.equal(failed.ok, false);
  assert.ok(!JSON.stringify([priv, redirect, failed]).includes('SECRET'));
  assert.equal(
    (
      await postJson(
        'webhook',
        'https://example.com/x',
        {},
        {
          resolve: async () => {
            throw new Error('nx');
          },
        },
      )
    ).ok,
    false,
  );
  assert.equal((await postJson('webhook', 'http://example.com/x', {})).ok, false);
  assert.equal(
    (await postJson('webhook', 'https://example.com/x', 'x'.repeat(200_000), { resolve: pub })).ok,
    false,
  );
});
