import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Runtime, defaultSaved, type Effect } from '../../src/core/runtime.ts';
import { PointsLedger, levelFor, pointsForLevel } from '../../src/core/games/points.ts';
import { rollReward } from '../../src/core/games/drop.ts';
import { applyEvent, createChallenge, expire } from '../../src/core/games/challenges.ts';
import { redeem, refund } from '../../src/core/games/rewards.ts';
import { addToDay, archive, emptyHistory, lastDays, weekly } from '../../src/core/history.ts';
import { emptyStats, applyEvent as stat } from '../../src/core/stats.ts';
import { checkDestinationUrl, isPrivateAddress } from '../../src/core/net/safeUrl.ts';
import { sanitizeChat, sanitizeDiscord } from '../../src/core/chat/outgoing.ts';
import { ev } from './helpers.ts';

const challenge = {
  title: '100 likes',
  metric: 'likes' as const,
  target: 100,
  durationSec: 0,
  reward: 'Dance',
  source: 'live' as const,
};

test('levels rise with lifetime points and match their thresholds', () => {
  assert.equal(levelFor(0), 1);
  assert.equal(levelFor(99), 1);
  assert.equal(levelFor(100), 2);
  assert.equal(levelFor(400), 3);
  assert.equal(pointsForLevel(3), 400);
  assert.equal(levelFor(pointsForLevel(7)), 7);
});

test('spending lowers the balance but never the level; refunds do not raise it', () => {
  const p = new PointsLedger();
  const e = ev({ type: 'subscription' });
  p.onEvent(e, 0);
  p.award(e, 100, 'bonus', 1);
  const key = p.keyOf(e);
  assert.equal(p.find(key)?.level, 2);
  assert.equal(p.spend(key, 250, 'x', 2), true);
  assert.equal(p.find(key)?.balance, 50);
  assert.equal(p.find(key)?.level, 2);
  p.credit(key, 'Ava', 'demo', 250, 'refund', 3, false);
  assert.equal(p.find(key)?.balance, 300);
  assert.equal(p.find(key)?.level, 2);
});

test('spend refuses overdrafts, zero, negatives and fractions without changing anything', () => {
  const p = new PointsLedger();
  const e = ev({ type: 'subscription' });
  p.onEvent(e, 0);
  const key = p.keyOf(e);
  for (const n of [201, 0, -5, 1.5, NaN]) assert.equal(p.spend(key, n, 'x', 1), false);
  assert.equal(p.find(key)?.balance, 200);
  assert.equal(p.transactions.length, 1);
  assert.equal(p.spend('demo:twitch:nobody', 1, 'x', 1), false);
});

test('overlay leaderboard carries no viewer ids; standings do', () => {
  const p = new PointsLedger();
  p.onEvent(ev({ type: 'follow' }), 0);
  assert.deepEqual(Object.keys(p.leaderboard('demo')[0]!).sort(), ['balance', 'level', 'name']);
  assert.equal(p.standings('demo')[0]?.key, 'demo:twitch:u1');
});

test('drop rolls follow the weights and reject a bad random source', () => {
  const rewards = [
    { points: 5, weight: 3 },
    { points: 50, weight: 1 },
  ];
  assert.equal(
    rollReward(rewards, () => 2),
    5,
  );
  assert.equal(
    rollReward(rewards, () => 3),
    50,
  );
  assert.throws(() => rollReward(rewards, () => 4));
});

test('drop: only the chosen source, one catch per cooldown, points added server-side', () => {
  let t = 0;
  const r = new Runtime(
    defaultSaved(),
    () => 0,
    () => t,
  );
  r.game({
    type: 'drop.open',
    drop: { keyword: '!drop', source: 'live', cooldownSec: 60, rewards: [{ points: 20, weight: 1 }] },
  });
  r.events.ingest(ev({ source: 'demo', message: '!drop' }));
  assert.equal(r.state.drop.recent.length, 0);
  r.events.ingest(ev({ source: 'live', message: '!DROP', user: { id: 'z', name: 'Zed' } }));
  r.events.ingest(ev({ source: 'live', message: '!drop', user: { id: 'z', name: 'Zed' } }));
  assert.equal(r.points.standings('live').find((s) => s.name === 'Zed')?.balance, 21); // 20 + first-comment 1
  t = 61_000;
  r.events.ingest(ev({ source: 'live', message: '!drop', user: { id: 'z', name: 'Zed' } }));
  assert.equal(r.state.drop.recent.length, 2);
  r.game({ type: 'drop.close' });
  r.events.ingest(ev({ source: 'live', message: '!drop', user: { id: 'y', name: 'Yan' } }));
  assert.equal(r.state.drop.recent.length, 2);
});

test('challenges: count only their own source and metric, complete once, expire on time', () => {
  let list = createChallenge([], challenge, 'c1', 0);
  list = applyEvent(list, ev({ type: 'like', source: 'demo', count: 50 }), 1).list;
  assert.equal(list[0]!.progress, 0);
  list = applyEvent(list, ev({ type: 'comment', source: 'live' }), 1).list;
  assert.equal(list[0]!.progress, 0);
  list = applyEvent(list, ev({ type: 'like', source: 'live', count: 60 }), 1).list;
  const r = applyEvent(list, ev({ type: 'like', source: 'live', count: 60 }), 2);
  assert.equal(r.list[0]!.status, 'won');
  assert.equal(r.list[0]!.progress, 100);
  assert.equal(r.won.length, 1);
  assert.equal(applyEvent(r.list, ev({ type: 'like', source: 'live', count: 5 }), 3).won.length, 0);
  const timed = createChallenge([], { ...challenge, durationSec: 10 }, 'c2', 0);
  assert.equal(
    applyEvent(timed, ev({ type: 'like', source: 'live', count: 1 }), 10_000).list[0]!.status,
    'expired',
  );
  assert.equal(expire(timed, 5_000), timed);
  assert.equal(expire(timed, 10_000)[0]!.status, 'expired');
});

test('rewards: redeem spends once, refunds once, and cannot overspend', () => {
  const p = new PointsLedger();
  const e = ev({ type: 'subscription' });
  p.onEvent(e, 0);
  const key = p.keyOf(e);
  const reward = { id: 'song', name: 'Song', cost: 150, enabled: true };
  const first = redeem(p, reward, key, 'r1', 1);
  assert.equal(first.ok, true);
  assert.equal(p.find(key)?.balance, 50);
  assert.deepEqual(redeem(p, reward, key, 'r2', 2), { ok: false, reason: 'not_enough' });
  assert.deepEqual(redeem(p, { ...reward, enabled: false }, key, 'r3', 2), { ok: false, reason: 'disabled' });
  assert.deepEqual(redeem(p, undefined, key, 'r3', 2), { ok: false, reason: 'unknown_reward' });
  assert.deepEqual(redeem(p, reward, 'demo:twitch:ghost', 'r4', 2), { ok: false, reason: 'unknown_viewer' });
  let list = first.ok ? [first.redemption] : [];
  list = refund(p, list, 'r1', 3);
  assert.equal(p.find(key)?.balance, 200);
  assert.equal(list[0]!.status, 'refunded');
  refund(p, list, 'r1', 4);
  assert.equal(p.find(key)?.balance, 200);
});

test('chat !redeem and !points use the server ledger and reply', () => {
  const r = new Runtime(
    defaultSaved(),
    () => 0,
    () => 0,
  );
  const chat = (message: string) =>
    r.events.ingest(ev({ type: 'comment', message, user: { id: 'k', name: 'Kai' }, source: 'live' }));
  r.events.ingest(ev({ type: 'subscription', source: 'live', user: { id: 'k', name: 'Kai' } }));
  const sent: string[] = [];
  r.onEffect((x) => x.kind === 'chat' && sent.push(x.text));
  chat('!points');
  chat('!redeem shout-out');
  chat('!redeem Song request');
  chat('!redeem nothing');
  assert.match(sent[0]!, /Kai: 201 points/);
  assert.match(sent[1]!, /Kai redeemed Shout-out/);
  assert.match(sent[2]!, /not enough points/);
  assert.match(sent[3]!, /does not exist/);
  assert.equal(r.points.find('live:twitch:k')?.balance, 101);
});

test('history: daily totals split by source, sessions archived, gaps filled with zero', () => {
  let h = emptyHistory();
  const noon = (d: string) => `${d}T12:00:00Z`;
  h = addToDay(h, ev({ type: 'like', count: 5, source: 'live', timestamp: noon('2026-11-30') }));
  h = addToDay(h, ev({ type: 'comment', source: 'demo', timestamp: noon('2026-11-30') }));
  h = addToDay(h, ev({ type: 'follow', source: 'live', timestamp: noon('2026-12-02') }));
  const days = lastDays(h, 'live', 3, new Date(2026, 11, 2));
  assert.deepEqual(
    days.map((d) => d.day),
    ['2026-11-30', '2026-12-01', '2026-12-02'],
  );
  assert.equal(days[0]!.totals.likes, 5);
  assert.equal(days[1]!.events, 0);
  assert.equal(days[2]!.totals.follows, 1);
  assert.equal(lastDays(h, 'demo', 3, new Date(2026, 11, 2))[0]!.totals.comments, 1);
  const w = weekly(days);
  assert.equal(
    w.reduce((n, x) => n + x.totals.likes, 0),
    5,
  );
  const stats = emptyStats();
  stat(stats, ev({ type: 'like', count: 3, source: 'live' }));
  const a = archive(h, stats, 's1', '2026-12-02T00:00:00Z');
  assert.equal(a.sessions.length, 1);
  assert.equal(a.sessions[0]!.source, 'live');
  assert.equal(a.sessions[0]!.totals.likes, 3);
  assert.equal(archive(a, emptyStats(), 's2', 'x').sessions.length, 1);
});

test('outbound actions only run for live events and never for demo', () => {
  const r = new Runtime(
    defaultSaved(),
    () => 0,
    () => 0,
  );
  r.setRules([
    {
      id: 'o',
      name: 'Outbound',
      enabled: true,
      priority: 1,
      cooldownSec: 0,
      userCooldownSec: 0,
      conditions: [],
      triggers: [{ type: 'event', event: 'follow' }],
      actions: [
        { type: 'discord', destination: 'd1', message: '{user} followed' },
        { type: 'webhook', destination: 'w1' },
        { type: 'obs_scene', scene: 'Party' },
        { type: 'chat_message', text: '/ban {user}' },
      ],
    },
  ]);
  const seen: Effect[] = [];
  r.onEffect((x) => seen.push(x));
  r.events.ingest(ev({ type: 'follow', source: 'demo' }));
  assert.equal(seen.length, 0);
  r.events.ingest(ev({ type: 'follow', source: 'live' }));
  const out = seen.filter((x) => x.kind === 'outbound');
  assert.equal(out.length, 3);
  assert.equal((out[0] as any).action.message, 'Ava followed');
  assert.deepEqual(Object.keys(JSON.parse(JSON.stringify((out[0] as any).event))).sort(), [
    'at',
    'id',
    'platform',
    'rule',
    'type',
    'user',
  ]);
  const chat = seen.find((x) => x.kind === 'chat') as any;
  assert.equal(chat.text, 'ban Ava');
  // Test button previews only visual effects.
  seen.length = 0;
  r.testRule('o', ev({ type: 'follow', source: 'live' }));
  assert.equal(seen.length, 0);
});

test('chat and discord sanitising', () => {
  assert.equal(sanitizeChat('/timeout bob 600'), 'timeout bob 600');
  assert.equal(sanitizeChat('.ban x'), 'ban x');
  assert.equal(sanitizeChat('!spin'), 'spin');
  assert.equal(sanitizeChat('a‮b\nc\u0000d  e'), 'a b c d e');
  assert.equal(sanitizeChat('x'.repeat(1000)).length, 400);
  assert.equal(sanitizeChat('hi @everyone'), 'hi everyone');
  assert.ok(!sanitizeDiscord('@everyone <@123> <@&9>').includes('@everyone'));
  assert.match(sanitizeDiscord('<@123>'), /\[mention\]/);
});

test('destination URLs: only public https hosts, Discord only its own webhook path', () => {
  const ok = (k: 'discord' | 'webhook', u: string) => checkDestinationUrl(k, u).ok;
  assert.equal(ok('webhook', 'https://example.com/hook'), true);
  assert.equal(ok('discord', 'https://discord.com/api/webhooks/1/abc'), true);
  for (const bad of [
    'http://example.com',
    'https://localhost/x',
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'https://10.0.0.1/',
    'https://user:pw@example.com/',
    'https://example.com:8443/',
    'https://intranet/x',
    'https://printer.local/',
    'ftp://example.com',
    'not a url',
    'https://2130706433/',
    'https://example.internal/',
  ])
    assert.equal(ok('webhook', bad), false, bad);
  assert.equal(ok('discord', 'https://example.com/api/webhooks/1/a'), false);
  assert.equal(ok('discord', 'https://discord.com/other'), false);
});

test('private address detection covers loopback, link-local, private and mapped ranges', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '100.64.0.1',
    '224.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
  ])
    assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'])
    assert.equal(isPrivateAddress(ip), false, ip);
});

test('saved data from version 0.1 still loads with the new defaults', async () => {
  const { Store } = await import('../../src/server/store.ts');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'll-old-'));
  const old = defaultSaved() as any;
  for (const k of ['drop', 'challenges', 'rewards', 'redemptions', 'history']) delete old[k];
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ version: 1, saved: old, overlays: [] }));
  const data = new Store(dir).load();
  assert.equal(data.saved.drop.open, false);
  assert.ok(data.saved.rewards.length > 0);
  assert.deepEqual(data.saved.challenges, []);
  rmSync(dir, { recursive: true, force: true });
});

test('video elements are valid overlay layers and still need an https address', async () => {
  const { overlaySchema } = await import('../../src/core/overlays/schema.ts');
  const { createElement, fromTemplate } = await import('../../src/core/overlays/templates.ts');
  const doc = fromTemplate('blank', 'v', 0);
  const el = createElement('video', 'e1', doc);
  assert.equal(el.kind, 'video');
  const withSrc = (src: string) =>
    overlaySchema.safeParse({ ...doc, elements: [{ ...el, props: { ...el.props, src } }] }).success;
  assert.equal(withSrc('https://example.com/loop.mp4'), true);
  assert.equal(withSrc('http://example.com/loop.mp4'), false);
  assert.equal(withSrc('javascript:alert(1)'), false);
});

test('chat safety hides whole blocked words and links in names, messages and gifts, only when on', async () => {
  const { clean, moderateEvent, defaultModeration } = await import('../../src/core/moderation.ts');
  const on = { enabled: true, hideLinks: true, blockedWords: ['Darn', 'bad word', 'c++'] };
  assert.equal(clean('darn it, DARN!', on).text, '**** it, ****!');
  assert.equal(clean('darning socks', on).text, 'darning socks');
  assert.equal(clean('a bad word here', on).text, 'a ******** here');
  assert.equal(clean('I like c++ a lot', on).text, 'I like *** a lot');
  assert.equal(
    clean('see https://evil.example/x?a=1 or www.evil.example now', on).text,
    'see [link] or [link] now',
  );
  assert.deepEqual(clean('darn', { ...on, enabled: false }), { text: 'darn', hidden: 0 });
  assert.equal(clean('http://x.example', { ...on, hideLinks: false }).text, 'http://x.example');
  assert.equal(clean('x', defaultModeration()).hidden, 0);
  // A pattern-looking word is matched as plain text, never as a regular expression.
  assert.equal(clean('a.b', { ...on, blockedWords: ['.*'] }).text, 'a.b');
  const e = ev({
    type: 'gift',
    message: 'darn',
    user: { id: 'q', name: 'Darn Fan' },
    gift: { name: 'darn', count: 1 },
  } as any);
  const r = moderateEvent(e, on);
  assert.equal(r.event.message, '****');
  assert.equal(r.event.user?.name, '**** Fan');
  assert.equal(r.event.gift?.name, '****');
  assert.equal(r.hidden, 3);
  assert.equal(moderateEvent(ev({ message: 'fine' }), on).event.message, 'fine');
});

test('chat safety reaches every consumer: feed, alerts, replies and webhooks see the masked text', () => {
  const r = new Runtime(
    defaultSaved(),
    () => 0,
    () => 0,
  );
  r.game({ type: 'moderation.set', moderation: { enabled: true, hideLinks: true, blockedWords: ['rude'] } });
  const seen: Effect[] = [];
  r.onEffect((x) => seen.push(x));
  r.events.ingest(
    ev({
      type: 'comment',
      message: 'rude https://spam.example',
      user: { id: 'm', name: 'Mo' },
      source: 'live',
    }),
  );
  assert.equal(r.events.history().at(-1)?.message, '**** [link]');
  assert.equal(r.hiddenCount, 2);
  r.events.ingest(ev({ type: 'follow', user: { id: 'n', name: 'Rude Nick' }, source: 'live' }));
  const alert = seen.find((x) => x.kind === 'alert') as any;
  assert.match(alert.message, /\*\*\*\* Nick/);
});
