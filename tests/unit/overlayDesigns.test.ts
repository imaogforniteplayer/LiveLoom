import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { ELEMENT_KINDS, overlaySchema } from '../../src/core/overlays/schema.ts';
import { applyDesign, DESIGNS, designId } from '../../src/core/overlays/designs.ts';
import { createElement, fromTemplate, TEMPLATES, WIDGETS } from '../../src/core/overlays/templates.ts';
import { ElementView } from '../../src/web/overlay/Renderer.tsx';
import { applyEvent, emptyStats, hype } from '../../src/core/stats.ts';
import { demoEvent } from '../../src/core/events/simulator.ts';
import { universalEventSchema } from '../../src/core/events/schema.ts';
import { newSubathon } from '../../src/core/games/timers.ts';
import { newLikeathon } from '../../src/core/games/timers.ts';
import { newShop, shopView } from '../../src/core/games/shop.ts';
import { defaultSaved } from '../../src/core/runtime.ts';

const stats = emptyStats();
const feed = (o: Parameters<typeof demoEvent>[0]) =>
  (['demo', 'live'] as const).forEach((source) =>
    applyEvent(stats, { ...universalEventSchema.parse(demoEvent(o)), source }),
  );
for (const o of [
  { type: 'viewer_count' as const, count: 80 },
  { type: 'follow' as const, user: 'ana' },
  { type: 'gift' as const, user: 'bo', giftCount: 4, amount: 40 },
  { type: 'gift' as const, user: 'cy', giftCount: 1, amount: 300 },
  { type: 'like' as const, user: 'di', count: 40 },
  { type: 'share' as const, user: 'ed' },
  { type: 'subscription' as const, user: 'fay' },
  { type: 'comment' as const, user: 'ana', message: '1' },
  { type: 'comment' as const, user: 'bo', message: '!red' },
  { type: 'comment' as const, user: 'cy', message: '2' },
])
  feed(o);
const live = {
  stats,
  counters: { demo: { wins: 3 }, live: { wins: 3 } },
  subathon: newSubathon(),
  likeathon: newLikeathon(),
  wheel: defaultSaved().wheel,
  lastSpin: null,
  raffle: { open: true, keyword: '!enter', entries: 4, winner: null, source: 'demo' as const },
  shop: shopView({ ...newShop(), balance: 2500, open: true }),
  now: Date.now(),
};
const stage = { width: 1920, height: 1080 };
const html = (
  kind: (typeof ELEMENT_KINDS)[number],
  design: string,
  source: 'demo' | 'live',
  editing: boolean,
) => {
  const base = createElement(kind, 'e1', stage);
  const el = applyDesign({ ...base, props: { ...base.props, source } }, design);
  return renderToString(h(ElementView, { el, live, alerts: [], editing, loadedAt: Date.now() - 5000 }));
};

test('every piece has at least two designs, each with a name, and the first is the default', () => {
  for (const kind of ELEMENT_KINDS) {
    const list = DESIGNS[kind];
    assert.ok(list.length >= 2, `${kind} has ${list.length} designs`);
    assert.equal(new Set(list.map((d) => d.id)).size, list.length, `${kind} has duplicate design ids`);
    for (const d of list) assert.ok(d.name.length > 0 && /^[a-z]+$/.test(d.id), `${kind}/${d.id}`);
    assert.equal(designId(kind, undefined), list[0]!.id);
    assert.equal(designId(kind, 'no-such-design'), list[0]!.id, 'an unknown design falls back, never breaks');
  }
});

test('every piece draws in every design, in the editor and on a link, with demo and live data', () => {
  let drawn = 0;
  for (const kind of ELEMENT_KINDS)
    for (const d of DESIGNS[kind])
      for (const source of ['demo', 'live'] as const)
        for (const editing of [true, false]) {
          const out = html(kind, d.id, source, editing);
          assert.equal(typeof out, 'string', `${kind}/${d.id}`);
          assert.ok(
            !/undefined|NaN|\[object Object\]/.test(out.replace(/data-[a-z-]+="[^"]*"/g, '')),
            `${kind}/${d.id}/${source}/${editing}: ${out.slice(0, 160)}`,
          );
          drawn++;
        }
  assert.ok(drawn > 500, `only ${drawn} drawings checked`);
});

test('designs are really different layouts, not the same markup', () => {
  const textOf = (s: string) => s.replace(/<[^>]*>/g, ' ');
  for (const kind of [
    'counter',
    'goal',
    'leaderboard',
    'chat',
    'poll',
    'battle',
    'metrics',
    'frame',
    'coinjar',
    'wheel',
  ] as const) {
    const seen = new Set(DESIGNS[kind].map((d) => html(kind, d.id, 'demo', true)));
    assert.equal(seen.size, DESIGNS[kind].length, `${kind} designs must each draw differently`);
  }
  assert.match(textOf(html('counter', 'big', 'demo', true)), /Followers/);
});

test('new pieces show real data from the stream', () => {
  const t = (kind: (typeof ELEMENT_KINDS)[number], design?: string) =>
    html(kind, design ?? DESIGNS[kind][0]!.id, 'live', false)
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ');
  assert.match(t('lastlist'), /Latest followers.*ana/);
  assert.match(t('eventlog'), /bo sent .* x4/);
  assert.match(t('eventlog'), /ana followed/);
  assert.match(t('metrics'), /80/);
  assert.match(t('topgift'), /cy/);
  assert.match(t('scoreboard'), /Wins.*3/);
  assert.match(t('giveaway'), /Type !enter to enter/);
  assert.match(t('quiz'), /Paris/);
  assert.match(t('nowplaying'), /Song title/);
});

test('hype counts recent events only, and stays between 0 and 1', () => {
  const s = emptyStats();
  assert.equal(hype(s.live, Date.now()), 0);
  for (let i = 0; i < 100; i++)
    applyEvent(s, {
      ...universalEventSchema.parse(demoEvent({ type: 'like', user: `u${i}` })),
      source: 'live',
    });
  assert.equal(hype(s.live, Date.now()), 1);
  assert.equal(hype(s.live, Date.now() + 120_000), 0, 'old events no longer count');
});

test('recent lists keep one entry per viewer, newest first, and the log stays short', () => {
  const s = emptyStats();
  const go = (type: 'follow' | 'gift', user: string) =>
    applyEvent(s, { ...universalEventSchema.parse(demoEvent({ type, user })), source: 'live' });
  go('follow', 'a');
  go('follow', 'b');
  go('follow', 'a');
  assert.deepEqual(s.live.recentLog['follow'], ['a', 'b']);
  for (let i = 0; i < 50; i++) go('gift', `g${i}`);
  assert.ok(s.live.activity.length <= 30);
  assert.ok(s.live.recentLog['gift']!.length <= 10);
  assert.equal(Object.getPrototypeOf(s.live.recentLog), null);
});

test('every template, every piece and every chosen design validates and survives a round trip', () => {
  for (const t of TEMPLATES) {
    const doc = fromTemplate(t.id, 'x', 1);
    assert.equal(overlaySchema.safeParse(doc).success, true, t.id);
  }
  for (const kind of ELEMENT_KINDS)
    for (const d of DESIGNS[kind]) {
      const el = applyDesign(createElement(kind, 'e', stage), d.id);
      const doc = {
        id: 'k',
        name: 'k',
        width: 1920,
        height: 1080,
        background: 'transparent',
        elements: [el],
        updatedAt: 1,
      };
      const parsed = overlaySchema.parse(JSON.parse(JSON.stringify(doc)));
      assert.equal(parsed.elements[0]!.props.design, d.id);
    }
  assert.ok(Object.keys(WIDGETS).length === ELEMENT_KINDS.length);
});
