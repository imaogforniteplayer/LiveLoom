import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { Runtime, defaultSaved } from '../../src/core/runtime.ts';
import { universalEventSchema } from '../../src/core/events/schema.ts';
import { demoEvent } from '../../src/core/events/simulator.ts';
import { mergeTyped, parseShopFeed, parseShopLines, shopLines, shopView } from '../../src/core/games/shop.ts';
import { createElement } from '../../src/core/overlays/templates.ts';
import { applyDesign, DESIGNS } from '../../src/core/overlays/designs.ts';
import { ElementView } from '../../src/web/overlay/Renderer.tsx';
import { emptyStats } from '../../src/core/stats.ts';
import { newLikeathon, newSubathon } from '../../src/core/games/timers.ts';

const chat = (user: string, message: string, source: 'demo' | 'live' = 'demo') =>
  universalEventSchema.parse({
    ...demoEvent({ type: 'comment', user, message }),
    platform: 'tiktok',
    source,
  });
const make = () => {
  let n = 0;
  return new Runtime(
    defaultSaved(),
    () => n++,
    () => 1000,
  );
};
const open = (r: Runtime, patch: object = {}) =>
  r.game({
    type: 'shop.config',
    currency: 'V-Bucks',
    open: true,
    source: 'demo',
    autoAccept: false,
    maxGiftsPerFriend: 2,
    autoFeed: false,
    ...patch,
  });
const key = (r: Runtime, i = 0) => r.state.shop.requests[i]!.key;

test('the balance can be added to, removed from and set, and never goes below zero or past the cap', () => {
  const r = make();
  r.game({ type: 'shop.balance', mode: 'set', amount: 1000 });
  r.game({ type: 'shop.balance', mode: 'add', amount: 500 });
  assert.equal(r.state.shop.balance, 1500);
  r.game({ type: 'shop.balance', mode: 'remove', amount: 400 });
  assert.equal(r.state.shop.balance, 1100);
  r.game({ type: 'shop.balance', mode: 'remove', amount: 5000 });
  assert.equal(r.state.shop.balance, 0);
  r.game({ type: 'shop.balance', mode: 'set', amount: 1_000_000_000 });
  r.game({ type: 'shop.balance', mode: 'add', amount: 1_000_000_000 });
  assert.equal(r.state.shop.balance, 1_000_000_000);
  assert.throws(() => r.game({ type: 'shop.balance', mode: 'add', amount: -5 }));
  assert.throws(() => r.game({ type: 'shop.balance', mode: 'add', amount: 1.5 }));
});

test('friend requests wait for the streamer, and gifts need a friend, a real item and enough balance', () => {
  const r = make();
  open(r);
  r.game({ type: 'shop.balance', mode: 'set', amount: 2000 });
  r.events.ingest(chat('ana', '!gift 1'));
  assert.equal(r.state.shop.gifts.length, 0, 'not a friend yet');
  r.events.ingest(chat('ana', '!friend'));
  r.events.ingest(chat('ana', '!friend'));
  assert.equal(r.state.shop.requests.length, 1, 'one request per viewer');
  assert.equal(r.state.shop.friends.length, 0);
  r.game({ type: 'shop.accept', key: key(r) });
  assert.equal(r.state.shop.friends.length, 1);
  assert.equal(r.state.shop.requests.length, 0);
  r.events.ingest(chat('ana', '!gift 99'));
  r.events.ingest(chat('ana', '!gift two'));
  assert.equal(r.state.shop.gifts.length, 0);
  r.events.ingest(chat('ana', '!gift 2'));
  assert.equal(r.state.shop.gifts.length, 1);
  assert.equal(r.state.shop.gifts[0]!.item, 'Sample Pickaxe');
  assert.equal(r.state.shop.balance, 2000 - 800);
  r.events.ingest(chat('ana', '!gift 6'));
  assert.equal(r.state.shop.balance, 1200, 'a 2800 item is refused when only 1200 is left');
  r.events.ingest(chat('ana', '!gift 5'));
  r.events.ingest(chat('ana', '!gift 5'));
  assert.equal(r.state.shop.gifts.length, 2, 'the per-friend limit holds');
  assert.equal(r.state.shop.balance, 900);
  assert.ok(r.replies.some((x) => /gift limit/.test(x.text)));
});

test('a closed shop, or viewers from the other source, change nothing', () => {
  const r = make();
  r.events.ingest(chat('ana', '!friend'));
  assert.equal(r.state.shop.requests.length, 0, 'closed');
  open(r);
  r.events.ingest(chat('ana', '!friend', 'live'));
  assert.equal(r.state.shop.requests.length, 0, 'a live viewer cannot use a demo shop');
  r.events.ingest(chat('ana', '!friend'));
  assert.equal(r.state.shop.requests.length, 1);
  open(r, { source: 'live' });
  assert.equal(r.state.shop.requests.length, 0, 'switching source clears the other group');
  assert.equal(r.state.shop.friends.length, 0);
});

test('auto-accept, decline, accept all, unfriend and the panel gift work', () => {
  const r = make();
  open(r, { autoAccept: true });
  r.game({ type: 'shop.balance', mode: 'set', amount: 1000 });
  r.events.ingest(chat('bo', '!friend'));
  assert.equal(r.state.shop.friends.length, 1);
  open(r);
  r.events.ingest(chat('cy', '!friend'));
  r.events.ingest(chat('di', '!friend'));
  r.game({ type: 'shop.decline', key: key(r, 0) });
  assert.equal(r.state.shop.requests.length, 1);
  r.game({ type: 'shop.acceptAll' });
  assert.equal(r.state.shop.friends.length, 2);
  const to = r.state.shop.friends[0]!.key;
  r.game({ type: 'shop.gift', key: to, item: 3 });
  assert.equal(r.state.shop.balance, 500);
  r.game({ type: 'shop.gift', key: to, item: 5 });
  assert.equal(r.state.shop.balance, 500, 'too expensive: nothing changes');
  r.game({ type: 'shop.unfriend', key: to });
  r.game({ type: 'shop.gift', key: to, item: 4 });
  assert.equal(r.state.shop.balance, 500, 'not a friend any more');
  r.game({ type: 'shop.clear' });
  assert.deepEqual([r.state.shop.requests, r.state.shop.friends, r.state.shop.gifts], [[], [], []]);
});

test('the shop survives a save and load, and older saves without a shop still load', () => {
  const r = make();
  open(r);
  r.game({ type: 'shop.balance', mode: 'set', amount: 77 });
  const again = new Runtime(
    JSON.parse(JSON.stringify(r.save())),
    () => 0,
    () => 1,
  );
  assert.equal(again.state.shop.balance, 77);
  const old: Record<string, unknown> = { ...defaultSaved() };
  delete old.shop;
  assert.equal(
    new Runtime(
      old as never,
      () => 0,
      () => 1,
    ).state.shop.items.length,
    6,
  );
});

test('typed item lines are checked, and the overlay view carries names only', () => {
  const items = parseShopLines(
    'Cool Outfit | 1,500 | EPIC | Outfit | Featured\nbad line\n | 5 | rare\nFree | 0 | nonsense | Emote\nNeg | -4 | rare | Emote',
  );
  assert.deepEqual(
    items.map((i) => [i.name, i.price, i.rarity, i.section]),
    [
      ['Cool Outfit', 1500, 'epic', 'Featured'],
      ['Free', 0, 'common', ''],
    ],
  );
  assert.equal(parseShopLines(shopLines(items)).length, 2, 'lines round-trip');
  const withPic = [{ ...items[0]!, image: 'https://example.com/a.png' }];
  assert.equal(mergeTyped(items.slice(0, 1), withPic)[0]!.image, 'https://example.com/a.png');
  const r = make();
  open(r, { autoAccept: false });
  r.events.ingest(chat('ana', '!friend'));
  const view = JSON.stringify(shopView(r.state.shop));
  assert.ok(view.includes('ana'));
  assert.ok(!view.includes('demo:'), 'no viewer ids in the overlay view');
});

test('the community feed answer is read carefully, and anything odd is dropped', () => {
  const feed = {
    status: 200,
    data: {
      entries: [
        {
          offerId: 'a',
          finalPrice: 1500,
          layout: { name: 'Featured' },
          brItems: [
            {
              name: 'Test Outfit',
              type: { displayValue: 'Outfit' },
              rarity: { value: 'epic' },
              images: { icon: 'https://cdn.example.com/icon.png' },
            },
          ],
        },
        {
          offerId: 'b',
          finalPrice: 2800,
          bundle: { name: 'Test Bundle', image: 'http://insecure.example.com/x.png' },
          brItems: [
            { name: 'Inside', rarity: { value: 'marvel' }, images: { smallIcon: 'javascript:alert(1)' } },
          ],
        },
        { offerId: 'a', finalPrice: 1, brItems: [{ name: 'Duplicate' }] },
        { offerId: 'c', finalPrice: 'free', brItems: [{ name: 'No price' }] },
        { offerId: 'd', finalPrice: 100, brItems: [] },
      ],
    },
  };
  const items = parseShopFeed(feed)!;
  assert.deepEqual(
    items.map((i) => [i.name, i.price, i.rarity, i.type, i.image, i.section]),
    [
      ['Test Outfit', 1500, 'epic', 'Outfit', 'https://cdn.example.com/icon.png', 'Featured'],
      ['Test Bundle', 2800, 'series', 'Bundle', '', ''],
    ],
  );
  assert.equal(parseShopFeed({ data: {} }), null);
  assert.equal(parseShopFeed('nope'), null);
  assert.equal(parseShopFeed({ data: { entries: [] } }), null);
  const r = make();
  r.game({ type: 'shop.items', items, fromFeed: true });
  assert.equal(r.state.shop.feed.at, 1000);
  r.game({ type: 'shop.items', items: items.slice(0, 1) });
  assert.equal(r.state.shop.feed.at, 0, 'typing items by hand clears the "copied from the feed" mark');
  assert.throws(() => r.game({ type: 'shop.items', items: [{ ...items[0], image: 'javascript:alert(1)' }] }));
});

test('the shop pieces draw real shop data, a pending request, a gift, and a clear pretend note', () => {
  const r = new Runtime(
    defaultSaved(),
    () => 0,
    () => Date.now(),
  );
  open(r);
  r.game({ type: 'shop.balance', mode: 'set', amount: 4200 });
  r.events.ingest(chat('Zed', '!friend'));
  const live = {
    stats: emptyStats(),
    counters: { demo: {}, live: {} },
    subathon: newSubathon(),
    likeathon: newLikeathon(),
    wheel: defaultSaved().wheel,
    lastSpin: null,
    raffle: { open: false, keyword: '!enter', entries: 0, winner: null, source: 'demo' as const },
    shop: shopView(r.state.shop),
    now: Date.now(),
  };
  const draw = (kind: 'itemshop' | 'friendreq', design: string) => {
    const base = createElement(kind, 'e', { width: 1920, height: 1080 });
    const el = applyDesign(base, design);
    return renderToString(h(ElementView, { el, live, alerts: [], editing: false, loadedAt: 0 })).replaceAll(
      '<!-- -->',
      '',
    );
  };
  for (const d of DESIGNS.itemshop) {
    const out = draw('itemshop', d.id);
    assert.match(out, /4,200 V-Bucks/, d.id);
    assert.match(out, /Sample (Outfit|Pickaxe|Glider|Emote|Wrap|Bundle)/, d.id);
    assert.match(out, /Pretend shop · not connected to Fortnite/, d.id);
    assert.doesNotMatch(out, /undefined|NaN|\[object/, d.id);
  }
  for (const d of DESIGNS.friendreq) assert.match(draw('friendreq', d.id), /Zed/, d.id);
  r.game({ type: 'shop.accept', key: key(r) });
  r.game({ type: 'shop.gift', key: r.state.shop.friends[0]!.key, item: 0 });
  live.shop = shopView(r.state.shop);
  assert.match(draw('itemshop', 'grid'), /Zed was gifted Sample Outfit/);
});
