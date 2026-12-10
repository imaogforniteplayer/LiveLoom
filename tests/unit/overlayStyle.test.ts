import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCss } from '../../src/core/overlays/css.ts';
import { fillFormat } from '../../src/core/overlays/format.ts';
import { overlaySchema } from '../../src/core/overlays/schema.ts';
import { fromTemplate, TEMPLATES } from '../../src/core/overlays/templates.ts';
import { applyEvent, emptyStats, topLikers } from '../../src/core/stats.ts';
import { demoEvent } from '../../src/core/events/simulator.ts';
import { universalEventSchema } from '../../src/core/events/schema.ts';

test('wording: placeholders are filled, unknown ones stay, and nothing becomes markup', () => {
  assert.equal(
    fillFormat('{user} sent {gift} x{count}', { user: 'Ana', gift: 'Rose', count: 3 }),
    'Ana sent Rose x3',
  );
  assert.equal(fillFormat('{who} {user}', { user: 'A' }), '{who} A');
  assert.equal(fillFormat('{user}', { user: '<img src=x onerror=1>' }), '<img src=x onerror=1>');
  assert.equal(fillFormat('{constructor} {toString}', {}), '{constructor} {toString}');
});

test('custom CSS: normal styling passes; imports, scripts, escapes and outside pictures do not', () => {
  assert.equal(checkCss('.lo-goal { color: #fff; box-shadow: 0 0 20px #f0f; }').ok, true);
  assert.equal(checkCss('.a{background:url("https://example.com/x.png")}').ok, true);
  for (const bad of [
    '@import url("https://evil.test/a.css");',
    '@\\69mport "x";',
    '.a{background:url(http://evil.test/x.png)}',
    '.a{background:url(//evil.test/x.png)}',
    '.a{background:url(javascript:alert(1))}',
    '.a{width:expression(alert(1))}',
    '</style><script>alert(1)</script>',
    '.a{color:red',
    '}.a{color:red',
    '.a{background:image-set("https://x/y.png" 1x)}',
    'x'.repeat(6001),
  ])
    assert.equal(checkCss(bad).ok, false, bad.slice(0, 40));
});

test('old saved overlays still load, and every template validates with the new fields', () => {
  for (const t of TEMPLATES) {
    const doc = fromTemplate(t.id, 'abc', 1);
    assert.equal(overlaySchema.safeParse(doc).success, true, t.id);
  }
  const old = fromTemplate('alerts', 'abc', 1);
  assert.equal(overlaySchema.safeParse(JSON.parse(JSON.stringify(old))).success, true);
});

test('stats: top likers, last share/like/chatter and the gift feed are tracked per source', () => {
  const stats = emptyStats();
  const ev = (o: Parameters<typeof demoEvent>[0]) => ({
    ...universalEventSchema.parse(demoEvent(o)),
    source: 'live' as const,
  });
  applyEvent(stats, ev({ type: 'like', user: 'Ana', count: 5 }));
  applyEvent(stats, ev({ type: 'like', user: 'Bo', count: 2 }));
  applyEvent(stats, ev({ type: 'like', user: 'Ana', count: 1 }));
  applyEvent(stats, ev({ type: 'share', user: 'Cy' }));
  applyEvent(stats, ev({ type: 'gift', user: 'Di', giftName: 'Rose', giftCount: 2 }));
  assert.deepEqual(topLikers(stats.live, 2), [
    ['Ana', 6],
    ['Bo', 2],
  ]);
  assert.equal(stats.live.recent.share, 'Cy');
  assert.equal(stats.live.recent.like, 'Ana');
  assert.equal(stats.live.giftLog[0]?.user, 'Di');
  assert.equal(stats.live.giftLog[0]?.count, 2);
  assert.equal(stats.demo.giftLog.length, 0, 'demo and live stay apart');
});

test('presets: every look gives a valid element, keeps boxless pieces clear, and can be re-applied', async () => {
  const { PRESETS, applyPreset } = await import('../../src/core/overlays/presets.ts');
  const { createElement } = await import('../../src/core/overlays/templates.ts');
  const { elementSchema, ELEMENT_KINDS } = await import('../../src/core/overlays/schema.ts');
  for (const p of PRESETS)
    for (const kind of ELEMENT_KINDS) {
      const el = createElement(kind, 'e1', { width: 1920, height: 1080 });
      const style = applyPreset(el, p);
      assert.equal(elementSchema.safeParse({ ...el, style }).success, true, `${p.id} on ${kind}`);
      if (['text', 'image', 'fireworks'].includes(kind))
        assert.equal(style.background, 'transparent', `${kind} stays clear`);
      assert.deepEqual(applyPreset({ ...el, style }, p), style, 'applying twice changes nothing');
    }
});
