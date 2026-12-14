import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENT_KINDS, overlaySchema } from '../../src/core/overlays/schema.ts';
import { createElement, fromTemplate, TEMPLATES, WIDGETS } from '../../src/core/overlays/templates.ts';
import { applyEvent, emptyStats, voteKey } from '../../src/core/stats.ts';
import { demoEvent } from '../../src/core/events/simulator.ts';
import { universalEventSchema } from '../../src/core/events/schema.ts';

test('every kind of overlay piece has a name, a size and a valid default', () => {
  for (const kind of ELEMENT_KINDS) {
    assert.ok(WIDGETS[kind], kind);
    const doc = {
      id: 'k',
      name: 'k',
      width: 1920,
      height: 1080,
      background: 'transparent',
      elements: [createElement(kind, 'e1', { width: 1920, height: 1080 })],
      updatedAt: 1,
    };
    assert.equal(overlaySchema.safeParse(doc).success, true, kind);
  }
  assert.equal(ELEMENT_KINDS.length, new Set(ELEMENT_KINDS).size);
});

test('the new starter templates contain the new pieces and validate', () => {
  for (const id of ['arcade', 'engage'] as const) {
    assert.ok(TEMPLATES.some((t) => t.id === id));
    const doc = fromTemplate(id, 'x', 1);
    assert.ok(doc.elements.length >= 5);
    assert.equal(overlaySchema.safeParse(doc).success, true, id);
  }
  const kinds = new Set(
    [...fromTemplate('arcade', 'x', 1).elements, ...fromTemplate('engage', 'x', 1).elements].map(
      (e) => e.kind,
    ),
  );
  for (const k of [
    'bossbar',
    'battle',
    'poll',
    'ring',
    'emojirain',
    'throne',
    'auction',
    'topgift',
    'topstreak',
    'podium',
    'socials',
  ])
    assert.ok(kinds.has(k as never), k);
});

test('chat votes: the first word counts, the latest word wins, and odd words are ignored', () => {
  assert.equal(voteKey('  !Red please'), '!red');
  assert.equal(voteKey('1'), '1');
  assert.equal(voteKey('this-word-is-way-too-long-to-be-a-vote'), null);
  assert.equal(voteKey('<b>hi</b>'), null);
  assert.equal(voteKey(''), null);
  const stats = emptyStats();
  const comment = (user: string, message: string) =>
    applyEvent(stats, {
      ...universalEventSchema.parse(demoEvent({ type: 'comment', user, message })),
      source: 'live',
    });
  comment('ana', '1');
  comment('bo', '1 yes');
  comment('cy', '2');
  assert.deepEqual({ ...stats.live.words }, { '1': 2, '2': 1 });
  comment('bo', '2');
  assert.deepEqual({ ...stats.live.words }, { '1': 1, '2': 2 });
  comment('bo', '2 again');
  assert.equal(stats.live.words['2'], 2, 'the same word twice is still one vote');
  assert.equal(stats.live.said['ana'], '1');
  assert.deepEqual({ ...stats.demo.words }, {}, 'demo and live stay apart');
  for (const bad of ['__proto__', 'constructor', 'toString']) {
    comment('eve', bad);
    comment('fay', bad);
  }
  assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
  assert.equal(Object.getPrototypeOf(stats.live.words), null);
});

test('chat votes stay bounded in memory', () => {
  const stats = emptyStats();
  for (let i = 0; i < 400; i++)
    applyEvent(stats, {
      ...universalEventSchema.parse(demoEvent({ type: 'comment', user: `u${i}`, message: `w${i}` })),
      source: 'live',
    });
  assert.ok(Object.keys(stats.live.words).length <= 300);
});

test('biggest gift and biggest combo are tracked per source', () => {
  const stats = emptyStats();
  const gift = (user: string, name: string, count: number, amount: number, source: 'demo' | 'live') =>
    applyEvent(stats, {
      ...universalEventSchema.parse(
        demoEvent({ type: 'gift', user, giftName: name, giftCount: count, amount }),
      ),
      source,
    });
  gift('ana', 'Rose', 5, 5, 'live');
  gift('bo', 'Lion', 1, 400, 'live');
  gift('cy', 'Rose', 12, 12, 'live');
  gift('di', 'Spark', 99, 1, 'demo');
  assert.equal(stats.live.topGift?.user, 'bo');
  assert.equal(stats.live.topGift?.amount, 400);
  assert.deepEqual(
    { user: stats.live.topStreak?.user, count: stats.live.topStreak?.count },
    { user: 'cy', count: 12 },
  );
  assert.equal(stats.demo.topStreak?.count, 99);
});
