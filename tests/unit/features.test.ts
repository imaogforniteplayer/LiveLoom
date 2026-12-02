import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutomationEngine, render } from '../../src/core/automations/engine.ts';
import { ruleSchema, type Rule } from '../../src/core/automations/schema.ts';
import { spin } from '../../src/core/games/wheel.ts';
import { draw, enter, newGiveaway } from '../../src/core/games/giveaway.ts';
import {
  newSubathon,
  onEvent,
  pause,
  remaining,
  start,
  addTime,
  likeProgress,
  newLikeathon,
} from '../../src/core/games/timers.ts';
import { PointsLedger } from '../../src/core/games/points.ts';
import { CommandBot } from '../../src/core/chat/commands.ts';
import { defaultSaved, Runtime, type Effect } from '../../src/core/runtime.ts';
import { commit, createHistory, redo, undo } from '../../src/core/overlays/history.ts';
import { align, resize } from '../../src/core/overlays/geometry.ts';
import { fromTemplate, TEMPLATES } from '../../src/core/overlays/templates.ts';
import { overlaySchema } from '../../src/core/overlays/schema.ts';
import { ev, seq } from './helpers.ts';

const rule = (over: Partial<Rule> = {}): Rule =>
  ruleSchema.parse({
    id: 'r',
    name: 'r',
    enabled: true,
    priority: 1,
    triggers: [{ type: 'event', event: 'comment' }],
    conditions: [],
    actions: [{ type: 'tts', template: '{user} says {message}' }],
    cooldownSec: 0,
    userCooldownSec: 0,
    ...over,
  });

test('templates are filled once, so viewer text cannot inject placeholders', () => {
  assert.equal(render('{message}', ev({ message: '{user} {amount}' })), '{user} {amount}');
  assert.equal(render('{nope} {constructor}', ev()), '{nope} {constructor}');
});

test('global and per-user cooldowns', () => {
  const a = new AutomationEngine([rule({ cooldownSec: 5, userCooldownSec: 60 })]);
  const status = (t: number, user = 'u1') =>
    a.process(ev({ user: { id: user, name: user }, message: 'x' }), t)[0]?.status;
  assert.equal(status(0), 'ran');
  assert.equal(status(1000, 'u2'), 'cooldown');
  assert.equal(status(6000), 'user_cooldown');
  assert.equal(status(6000, 'u2'), 'ran');
  assert.equal(status(61_000), 'ran');
});

test('demo events do not start cooldowns for live events', () => {
  const a = new AutomationEngine([rule({ cooldownSec: 60 })]);
  assert.equal(a.process(ev(), 0)[0]?.status, 'ran');
  assert.equal(a.process(ev({ source: 'live' }), 1)[0]?.status, 'ran');
});

test('priority order, conditions, disabled rules and gift thresholds', () => {
  const a = new AutomationEngine([
    rule({ id: 'low', priority: 1 }),
    rule({ id: 'high', priority: 9 }),
    rule({ id: 'off', enabled: false }),
    rule({ id: 'cond', conditions: [{ field: 'message', op: 'contains', value: 'magic' }] }),
    rule({ id: 'big', triggers: [{ type: 'gift', minAmount: 50, unit: 'bits' }] }),
  ]);
  assert.deepEqual(
    a.process(ev({ message: 'hi' }), 0).map((x) => x.ruleId),
    ['high', 'low'],
  );
  assert.equal(a.process(ev({ message: 'MAGIC' }), 0).length, 3);
  const gift = (amount: number, unit: string) =>
    a.process(ev({ type: 'gift', gift: { name: 'g', count: 1 }, value: { amount, unit } }), 0).length;
  assert.deepEqual([gift(49, 'bits'), gift(100, 'AUD'), gift(50, 'bits')], [0, 0, 1]);
});

test('like milestones, chat commands and timers', () => {
  const a = new AutomationEngine([
    rule({ id: 'likes', triggers: [{ type: 'like_milestone', every: 100 }] }),
    rule({ id: 'cmd', triggers: [{ type: 'chat_command', command: '!spin' }] }),
    rule({ id: 'timer', triggers: [{ type: 'timer', intervalSec: 10 }] }),
  ]);
  const like = (count: number) => a.process(ev({ type: 'like', count }), 0).length;
  assert.deepEqual([like(99), like(1), like(50), like(250)], [0, 1, 0, 1]);
  assert.equal(a.process(ev({ message: '  !SPIN now' }), 0).length, 1);
  assert.equal(a.process(ev({ message: '!spinning' }), 0).length, 0);
  assert.deepEqual([a.tick(0).length, a.tick(9999).length, a.tick(10_000).length], [0, 0, 1]);
});

test('invalid rules are rejected', () => {
  const a = new AutomationEngine();
  assert.throws(() => a.setRules([{ ...rule(), actions: [] }]));
  assert.throws(() => a.setRules([{ ...rule(), triggers: [{ type: 'chat_command', command: 'spin' }] }]));
});

test('wheel respects weights and lands on the chosen slice', () => {
  const wheel = {
    segments: [
      { label: 'a', weight: 1, color: '#000000' },
      { label: 'b', weight: 3, color: '#ffffff' },
    ],
  };
  assert.equal(spin(wheel, () => 0, 0).label, 'a');
  const b = spin(wheel, () => 1, 0);
  assert.equal(b.label, 'b');
  assert.equal(b.angle % 360, 360 - 225);
});

test('giveaway limits entries, separates demo from live and records the draw', () => {
  let g = { ...newGiveaway(), open: true, maxPerUser: 2 };
  const entry = ev({ message: '!enter' });
  g = enter(enter(enter(g, entry), entry), entry);
  g = enter(g, ev({ message: '!enter', source: 'live', user: { name: 'Real' } }));
  g = enter(g, ev({ message: '!enter', user: { id: 'u2', name: 'Kai' } }));
  assert.deepEqual(
    g.entries.map((e) => [e.name, e.tickets]),
    [
      ['Ava', 2],
      ['Kai', 1],
    ],
  );
  g = draw(g, () => 2, 5);
  assert.deepEqual(
    [g.winners[0]?.name, g.winners[0]?.totalTickets, g.entries.length, g.open],
    ['Kai', 3, 1, false],
  );
});

test('subathon adds time only while running, caps it and stays finished at zero', () => {
  let s = { ...newSubathon(), pausedMs: 10_000, maxMs: 100_000 };
  const sub = ev({ type: 'subscription' });
  assert.equal(onEvent(s, sub, 0), s);
  s = start(s, 0);
  s = onEvent(s, sub, 1000);
  assert.equal(remaining(s, 1000), 69_000);
  s = addTime(s, 3600, 1000);
  assert.equal(remaining(s, 1000), 100_000);
  s = pause(s, 51_000);
  assert.equal(remaining(s, 999_999), 50_000);
  const done = start({ ...s, pausedMs: 1 }, 0);
  assert.equal(addTime(done, 60, 10), done);
  assert.equal(likeProgress({ ...newLikeathon(), likes: 5000 }).fraction, 1);
});

test('points: comment cooldown, one follow reward, demo kept apart', () => {
  const p = new PointsLedger();
  p.onEvent(ev(), 0);
  p.onEvent(ev(), 1000);
  p.onEvent(ev(), 31_000);
  p.onEvent(ev({ type: 'follow' }), 0);
  p.onEvent(ev({ type: 'follow' }), 99_000);
  p.award(ev(), -500, 'bad', 0);
  assert.deepEqual(p.leaderboard('demo'), [{ name: 'Ava', balance: 52, level: 1 }]);
  assert.deepEqual(p.leaderboard('live'), []);
});

test('chat command bot honours its cooldown', () => {
  const bot = new CommandBot([{ command: '!hi', response: 'Hi {user}', cooldownSec: 10, enabled: true }]);
  assert.equal(bot.handle(ev({ message: '!hi' }), 0)?.text, 'Hi Ava');
  assert.equal(bot.handle(ev({ message: '!hi' }), 5000), null);
});

test('runtime: one event drives alerts, stats and points; tests never change balances', () => {
  const effects: Effect[] = [];
  const r = new Runtime(defaultSaved(), seq(), () => 1000);
  r.onEffect((e) => effects.push(e));
  r.events.ingest(ev({ type: 'follow' }));
  assert.deepEqual(
    effects.map((e) => e.kind),
    ['alert', 'sound'],
  );
  assert.equal(r.stats.demo.totals.follows, 1);
  assert.equal(r.points.leaderboard('demo')[0]?.balance, 50);
  r.setRules([
    rule({
      actions: [
        { type: 'points', amount: 999 },
        { type: 'counter', key: 'wins', delta: 1 },
      ],
    }),
  ]);
  r.testRule('r', ev());
  assert.equal(r.points.leaderboard('demo')[0]?.balance, 50);
  assert.equal(r.counters.demo.wins, undefined);
  r.events.ingest(ev({ message: 'go' }));
  assert.equal(r.counters.demo.wins, 1);
});

test('undo and redo', () => {
  let h = commit(commit(createHistory(1), 2), 3);
  h = undo(undo(h));
  assert.equal(h.present, 1);
  assert.equal(redo(h).present, 2);
  assert.equal(redo(commit(h, 9)).present, 9);
});

test('rotated resize keeps the top-left corner fixed; alignment snaps to the centre', () => {
  const out = resize({ x: 0, y: 0, w: 100, h: 100, rotation: 90 }, 0, 50);
  assert.deepEqual([out.w, out.h], [150, 100]);
  assert.deepEqual([out.x, out.y], [-25, 25]);
  const a = align({ x: 446, y: 3, w: 100, h: 100, rotation: 0 }, [], { width: 1000, height: 1000 });
  assert.deepEqual([a.x, a.y, a.guideX, a.guideY], [450, 0, 500, 0]);
});

test('all overlay templates are valid and unsafe image sources are refused', () => {
  for (const t of TEMPLATES) overlaySchema.parse(fromTemplate(t.id, `id-${t.id}`, 0));
  const doc = fromTemplate('alerts', 'a', 0);
  for (const src of [
    'javascript:alert(1)',
    'data:image/svg+xml;utf8,<svg onload=alert(1)>',
    'data:text/html;base64,AAAA',
    'http://example.com/a.png',
  ]) {
    assert.equal(
      overlaySchema.safeParse({
        ...doc,
        elements: [{ ...doc.elements[0]!, props: { ...doc.elements[0]!.props, src } }],
      }).success,
      false,
    );
  }
});
