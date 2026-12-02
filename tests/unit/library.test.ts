import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES,
  builtInCatalog,
  renderBuiltIn,
  searchCatalog,
  svgDataUri,
} from '../../src/core/library/catalog.ts';
import { checkImage, MAX_UPLOAD_BYTES } from '../../src/core/library/upload.ts';
import { gearItemSchema, sampleGear } from '../../src/core/gear.ts';
import { overlaySchema } from '../../src/core/overlays/schema.ts';
import { fromTemplate } from '../../src/core/overlays/templates.ts';

const png = (w: number, h: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};
const gif = (w: number, h: number) =>
  Uint8Array.from([...Buffer.from('GIF89a'), w & 255, w >> 8, h & 255, h >> 8, 0, 0, 0, 0]);
const jpeg = (w: number, h: number) =>
  Uint8Array.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    4,
    0,
    0,
    0xff,
    0xc0,
    0,
    11,
    8,
    h >> 8,
    h & 255,
    w >> 8,
    w & 255,
    1,
    0,
    0,
    0,
    0,
  ]);
const webpLossy = (w: number, h: number) => {
  const b = new Uint8Array(40);
  b.set(Buffer.from('RIFF'));
  b.set(Buffer.from('WEBP'), 8);
  b.set(Buffer.from('VP8 '), 12);
  b[26] = w & 255;
  b[27] = w >> 8;
  b[28] = h & 255;
  b[29] = h >> 8;
  return b;
};

test('catalogue: 48 original items with unique ids, valid SVG, no third-party names', () => {
  const items = builtInCatalog();
  assert.equal(items.length, CATEGORIES.length * 8);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  for (const d of items) {
    const svg = renderBuiltIn(d.id)!;
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), d.id);
    assert.ok(!/<script|onload|href=|<image|<foreignObject/i.test(svg), d.id);
    assert.ok(svg.length < 6000, `${d.id} is ${svg.length} bytes`);
    assert.equal(d.source, 'built-in');
  }
  assert.equal(renderBuiltIn('lib-frame-99'), null);
  assert.equal(renderBuiltIn('../etc/passwd'), null);
  assert.equal(renderBuiltIn('lib-nope-01'), null);
});

test('catalogue: search words, category, favourites, collections and sort', () => {
  const items = builtInCatalog();
  assert.ok(searchCatalog(items, { q: 'aurora' }).every((d) => d.name.startsWith('Aurora')));
  assert.ok(searchCatalog(items, { q: 'purple cyan' }).length > 0);
  assert.equal(searchCatalog(items, { q: 'zzzz' }).length, 0);
  assert.ok(searchCatalog(items, { category: 'badge' }).every((d) => d.category === 'badge'));
  assert.equal(
    searchCatalog(items, { onlyFavourites: true, favourites: new Set(['lib-frame-01']) }).length,
    1,
  );
  assert.equal(searchCatalog(items, { collection: new Set(['lib-frame-02', 'lib-badge-03']) }).length, 2);
  const names = searchCatalog(items, { sort: 'name' }).map((d) => d.name);
  assert.deepEqual(
    names,
    [...names].sort((a, b) => a.localeCompare(b)),
  );
  assert.equal(searchCatalog(items, { sort: 'newest' })[0]!.order, items.length);
});

test('catalogue SVGs are accepted by the overlay schema as image sources', () => {
  const o = fromTemplate('alerts', 'o1', 0);
  const el = {
    ...o.elements[0]!,
    kind: 'image' as const,
    props: { ...o.elements[0]!.props, src: svgDataUri(renderBuiltIn('lib-frame-01')!) },
  };
  assert.ok(overlaySchema.safeParse({ ...o, elements: [el] }).success);
  const bad = { ...el, props: { ...el.props, src: 'data:image/svg+xml;utf8,<svg onload=alert(1)>' } };
  assert.equal(overlaySchema.safeParse({ ...o, elements: [bad] }).success, false);
  const bad2 = { ...el, props: { ...el.props, src: 'data:text/html;base64,AAAA' } };
  assert.equal(overlaySchema.safeParse({ ...o, elements: [bad2] }).success, false);
});

test('uploads: real PNG, JPEG, GIF and WebP pass with their sizes read from the bytes', () => {
  assert.deepEqual(checkImage(png(640, 360)), { ok: true, kind: 'png', width: 640, height: 360 });
  assert.deepEqual(checkImage(jpeg(800, 600)), { ok: true, kind: 'jpeg', width: 800, height: 600 });
  assert.deepEqual(checkImage(gif(120, 90)), { ok: true, kind: 'gif', width: 120, height: 90 });
  assert.deepEqual(checkImage(webpLossy(300, 200)), { ok: true, kind: 'webp', width: 300, height: 200 });
});

test('uploads: SVG, HTML, scripts, empty, oversize, huge dimensions and damaged files are refused', () => {
  const text = (s: string) => Uint8Array.from(Buffer.from(s));
  for (const bad of [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<html><script>x</script></html>',
    'MZ\x90\x00 not an image',
    '#!/bin/sh\nrm -rf /',
  ])
    assert.equal(checkImage(text(bad)).ok, false);
  assert.equal(checkImage(new Uint8Array()).ok, false);
  assert.match((checkImage(new Uint8Array(MAX_UPLOAD_BYTES + 1)) as any).error, /2 MB/);
  assert.match((checkImage(png(5000, 10)) as any).error, /4096/);
  assert.match((checkImage(png(0, 0)) as any).error, /damaged|size/);
  const truncated = png(10, 10).slice(0, 12);
  assert.equal(checkImage(truncated).ok, false);
  // A PNG name on an SVG body, or the reverse, makes no difference: only bytes count.
  assert.equal(checkImage(text('<svg/>')).ok, false);
});

test('gear: sample items are marked, carry no price or link, and links must be https', () => {
  for (const g of sampleGear()) {
    assert.equal(gearItemSchema.parse(g).sample, true);
    assert.equal(g.price, '');
    assert.equal(g.link, '');
  }
  const base = sampleGear()[0]!;
  assert.equal(gearItemSchema.safeParse({ ...base, link: 'http://shop.example/x' }).success, false);
  assert.equal(gearItemSchema.safeParse({ ...base, link: 'javascript:alert(1)' }).success, false);
  assert.equal(gearItemSchema.safeParse({ ...base, link: 'https://shop.example/x' }).success, true);
  assert.equal(gearItemSchema.safeParse({ ...base, category: 'rocket' }).success, false);
});
