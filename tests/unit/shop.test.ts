import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { Runtime, defaultSaved } from '../../src/core/runtime.ts';
import { universalEventSchema } from '../../src/core/events/schema.ts';
import { demoEvent } from '../../src/core/events/simulator.ts';
import {
  mergeTyped,
  parseCosmetics,
  parseShopFeed,
  parseShopLines,
  shopLines,
  shopView,
  visibleItems,
} from '../../src/core/games/shop.ts';
import { createElement } from '../../src/core/overlays/templates.ts';
import type { ElementKind } from '../../src/core/overlays/schema.ts';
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

test('the wallet starts at 50,000, can be added to, removed from, set and reset, and never goes below zero', () => {
  const r = make();
  assert.equal(r.state.shop.balance, 50_000);
  r.game({ type: 'shop.balance', mode: 'set', amount: 1000 });
  r.game({ type: 'shop.balance', mode: 'add', amount: 500 });
  assert.equal(r.state.shop.balance, 1500);
  r.game({ type: 'shop.balance', mode: 'remove', amount: 400 });
  assert.equal(r.state.shop.balance, 1100);
  r.game({ type: 'shop.balance', mode: 'remove', amount: 5000 });
  assert.equal(r.state.shop.balance, 0, 'removing more than there is stops at zero');
  r.game({ type: 'shop.balance', mode: 'set', amount: 1_000_000_000 });
  r.game({ type: 'shop.balance', mode: 'add', amount: 1_000_000_000 });
  assert.equal(r.state.shop.balance, 1_000_000_000);
  open(r, { startBalance: 777 });
  r.game({ type: 'shop.balance', mode: 'reset' });
  assert.equal(r.state.shop.balance, 777, 'reset goes back to the starting balance');
  assert.throws(() => r.game({ type: 'shop.balance', mode: 'add', amount: -5 }));
  assert.throws(() => r.game({ type: 'shop.balance', mode: 'add', amount: 1.5 }));
  assert.deepEqual(
    r.state.shop.history.slice(0, 3).map((t) => [t.kind, t.balance]),
    [
      ['reset', 777],
      ['add', 1_000_000_000],
      ['set', 1_000_000_000],
    ],
    'every change is in the history, newest first',
  );
});

test('a simulated purchase checks the balance, takes the price off, saves it and records it', () => {
  const r = make();
  assert.equal(r.state.shop.balance, 50_000);
  r.game({ type: 'shop.buy', name: 'Sample Outfit' });
  assert.equal(r.state.shop.balance, 48_500, '50,000 minus a 1,500 item is 48,500');
  assert.deepEqual(
    [r.state.shop.history[0]!.kind, r.state.shop.history[0]!.delta, r.state.shop.history[0]!.balance],
    ['purchase', -1500, 48_500],
  );
  assert.deepEqual(r.state.shop.owned, ['Sample Outfit']);
  assert.deepEqual(
    [r.state.shop.last!.kind, r.state.shop.last!.item, r.state.shop.last!.balance],
    ['purchase', 'Sample Outfit', 48_500],
    'the purchase animation has its data',
  );
  r.game({ type: 'shop.buy', name: 'Sample Outfit' });
  assert.equal(r.state.shop.balance, 48_500, 'one item cannot be bought twice');
  r.game({ type: 'shop.buy', name: 'Not In The Shop' });
  assert.equal(r.state.shop.balance, 48_500);
  r.game({ type: 'shop.balance', mode: 'set', amount: 100 });
  r.game({ type: 'shop.buy', name: 'Sample Pickaxe' });
  assert.equal(r.state.shop.balance, 100, 'too poor: nothing changes');
  assert.equal(r.state.shop.owned.length, 1);
  open(r, { allowNegative: true });
  r.game({ type: 'shop.buy', name: 'Sample Pickaxe' });
  assert.equal(r.state.shop.balance, -700, 'the admin testing override allows a negative balance');
  r.game({ type: 'shop.balance', mode: 'remove', amount: 50 });
  assert.equal(r.state.shop.balance, -750);
  open(r, { allowNegative: false });
  r.game({ type: 'shop.balance', mode: 'add', amount: 10 });
  assert.equal(r.state.shop.balance, 0, 'with the override off the wallet is floored at zero again');
});

test('the balance, history and purchases are kept when the app restarts', () => {
  const r = make();
  r.game({ type: 'shop.buy', name: 'Sample Glider' });
  r.game({ type: 'shop.balance', mode: 'add', amount: 25 });
  const again = new Runtime(
    JSON.parse(JSON.stringify(r.save())),
    () => 0,
    () => 1,
  );
  assert.equal(again.state.shop.balance, 50_000 - 1200 + 25);
  assert.equal(again.state.shop.history.length, 2);
  assert.deepEqual(again.state.shop.owned, ['Sample Glider']);
});

test('simulated friends: send a request by name, simulate it being accepted, edit the profile, block and demo profiles', () => {
  const r = make();
  r.game({ type: 'shop.add', name: 'CoolPlayer' });
  assert.equal(r.state.shop.outgoing.length, 1);
  r.game({ type: 'shop.add', name: 'coolplayer' });
  r.game({ type: 'shop.add', name: 'x' });
  assert.equal(r.state.shop.outgoing.length, 1, 'duplicates and bad names are refused');
  r.game({ type: 'shop.outAccept', key: r.state.shop.outgoing[0]!.key });
  assert.deepEqual([r.state.shop.outgoing.length, r.state.shop.friends[0]!.epic], [0, 'CoolPlayer']);
  const k = r.state.shop.friends[0]!.key;
  r.game({
    type: 'shop.profile',
    key: k,
    status: 'away',
    epic: 'CoolerPlayer',
    avatar: 'https://example.com/a.png',
  });
  assert.deepEqual(
    [r.state.shop.friends[0]!.status, r.state.shop.friends[0]!.epic, r.state.shop.friends[0]!.avatar],
    ['away', 'CoolerPlayer', 'https://example.com/a.png'],
  );
  r.game({ type: 'shop.profile', key: k, avatar: 'javascript:alert(1)' });
  assert.equal(r.state.shop.friends[0]!.avatar, 'https://example.com/a.png', 'only https pictures are kept');
  assert.throws(() => r.game({ type: 'shop.profile', key: k, status: 'invisible' }));
  r.game({ type: 'shop.demo' });
  assert.equal(r.state.shop.friends.length, 7);
  assert.deepEqual(
    new Set(r.state.shop.friends.map((f) => f.status)),
    new Set(['away', 'online', 'offline']),
    'demo profiles have mixed presence',
  );
  r.game({ type: 'shop.demo' });
  assert.equal(r.state.shop.friends.length, 7, 'demo profiles are not added twice');
  r.game({ type: 'shop.block', key: k });
  assert.deepEqual([r.state.shop.friends.length, r.state.shop.blocked.length], [6, 1]);
  r.game({ type: 'shop.gift', key: k, name: 'Sample Wrap' });
  assert.equal(r.state.shop.gifts.length, 0, 'a blocked person cannot be gifted');
  open(r);
  r.events.ingest(chat('x', '!friend CoolerPlayer'));
  assert.equal(r.state.shop.requests.length, 0, 'a blocked name cannot be requested again');
  r.game({ type: 'shop.unblock', key: k });
  assert.equal(r.state.shop.blocked.length, 0);
});

test('a simulated gift takes the price off, records the balance after it, and plays the animation', () => {
  const r = make();
  r.game({ type: 'shop.demo' });
  const online = r.state.shop.friends.find((f) => f.status === 'online')!;
  r.game({ type: 'shop.gift', key: online.key, name: 'Sample Outfit' });
  assert.equal(r.state.shop.balance, 48_500);
  const g = r.state.shop.gifts[0]!;
  assert.deepEqual(
    [g.item, g.epic, g.price, g.balanceAfter, g.by],
    ['Sample Outfit', online.epic, 1500, 48_500, 'panel'],
  );
  assert.deepEqual(
    [r.state.shop.last!.kind, r.state.shop.last!.to, r.state.shop.last!.price],
    ['gift', online.epic, 1500],
  );
  assert.equal(r.state.shop.history[0]!.kind, 'gift');
  const id = r.state.shop.last!.id;
  r.game({ type: 'shop.test', kind: 'gift' });
  assert.notEqual(r.state.shop.last!.id, id, 'a test plays again');
  assert.deepEqual(
    [r.state.shop.last!.test, r.state.shop.balance, r.state.shop.gifts.length],
    [true, 48_500, 1],
    'a test charges nothing',
  );
  r.game({ type: 'shop.items', items: [{ ...r.state.shop.items[0]!, giftable: false }] });
  r.game({ type: 'shop.gift', key: online.key, name: 'Sample Outfit' });
  assert.equal(r.state.shop.gifts.length, 1, 'items that cannot be gifted are refused');
});

test('only the chosen sections are shown and numbered for !gift', () => {
  const r = make();
  open(r);
  r.game({
    type: 'shop.items',
    items: [
      { name: 'One', price: 100, rarity: 'rare', type: 'Outfit', section: 'Featured' },
      { name: 'Two', price: 200, rarity: 'rare', type: 'Outfit', section: 'Daily' },
      { name: 'Three', price: 300, rarity: 'rare', type: 'Outfit', section: 'Daily' },
    ],
  });
  open(r, { sections: ['Daily'] });
  assert.deepEqual(
    visibleItems(r.state.shop).map((i) => i.name),
    ['Two', 'Three'],
  );
  assert.deepEqual(
    shopView(r.state.shop).items.map((i) => i.name),
    ['Two', 'Three'],
  );
  r.events.ingest(chat('ana', '!friend AnaPlays'));
  r.game({ type: 'shop.accept', key: key(r) });
  r.events.ingest(chat('ana', '!gift 1'));
  assert.equal(r.state.shop.queue[0]!.item, 'Two', '!gift 1 is the first item that is shown');
  open(r, { sections: [] });
  assert.equal(visibleItems(r.state.shop).length, 3);
});

test('a viewer can be picked at random from the queue, requests and friends', () => {
  const r = make();
  open(r);
  r.game({ type: 'shop.pick' });
  assert.equal(r.state.shop.pick, null, 'nobody to pick');
  r.events.ingest(chat('ana', '!friend AnaPlays'));
  r.events.ingest(chat('bo', '!friend BoPlays'));
  r.game({ type: 'shop.pick' });
  assert.ok(['ana', 'bo'].includes(r.state.shop.pick!.name));
  assert.equal(shopView(r.state.shop).pick!.name, r.state.shop.pick!.name);
  open(r, { pickMessage: 'Winner: {name}' });
  assert.equal(r.state.shop.pickMessage, 'Winner: {name}');
});

test('!friend needs a Fortnite display name, and requests wait for the streamer to accept them', () => {
  const r = make();
  open(r);
  r.events.ingest(chat('ana', '!friend'));
  assert.equal(r.state.shop.requests.length, 0, 'no username, no request');
  assert.match(r.replies[0]!.text, /!friend then your Fortnite display name/);
  r.events.ingest(chat('ana', '!friend (AnaPlays)'));
  assert.deepEqual(
    r.state.shop.requests.map((x) => [x.name, x.epic]),
    [['ana', 'AnaPlays']],
    'brackets from the example are dropped',
  );
  r.events.ingest(chat('ana', '!friend @AnaPlays2'));
  assert.equal(r.state.shop.requests.length, 1, 'one request per viewer; a new name replaces the old');
  assert.equal(r.state.shop.requests[0]!.epic, 'AnaPlays2');
  r.events.ingest(chat('bo', '!friend anaplays2'));
  assert.equal(r.state.shop.requests.length, 1, 'the same username cannot be on the list twice');
  for (const bad of ['!friend a', '!friend a<b>c', '!friend ' + 'x'.repeat(40), '!friend ()'])
    r.events.ingest(chat('cy', bad));
  assert.equal(r.state.shop.requests.length, 1, 'odd usernames are refused');
  r.events.ingest(chat('di', '!friend Di With Spaces'));
  assert.equal(r.state.shop.requests[0]!.epic, 'Di With Spaces');
  assert.equal(r.state.shop.friends.length, 0, 'nobody is a friend until the streamer says so');
  r.game({ type: 'shop.accept', key: key(r, 1) });
  assert.equal(r.state.shop.friends.length, 1);
  assert.equal(r.state.shop.friends[0]!.epic, 'AnaPlays2');
  assert.equal(shopView(r.state.shop).sent[0]!.epic, 'AnaPlays2', 'overlays can show the new friend');
});

test('!gift joins a queue; the price only comes off when the streamer marks it sent', () => {
  const r = make();
  open(r, { maxGiftsPerFriend: 2 });
  r.game({ type: 'shop.balance', mode: 'set', amount: 2000 });
  r.events.ingest(chat('ana', '!gift 1'));
  assert.equal(r.state.shop.queue.length, 0, 'not a friend yet');
  r.events.ingest(chat('ana', '!friend AnaPlays'));
  r.game({ type: 'shop.accept', key: key(r) });
  r.events.ingest(chat('ana', '!gift 99'));
  r.events.ingest(chat('ana', '!gift two'));
  assert.equal(r.state.shop.queue.length, 0);
  r.events.ingest(chat('ana', '!gift 2'));
  assert.equal(r.state.shop.queue.length, 1);
  assert.equal(r.state.shop.balance, 2000, 'queued, not sent: the balance has not moved');
  assert.deepEqual(
    [r.state.shop.queue[0]!.item, r.state.shop.queue[0]!.epic],
    ['Sample Pickaxe', 'AnaPlays'],
  );
  r.events.ingest(chat('ana', '!gift 2'));
  assert.equal(r.state.shop.queue.length, 1, 'the same item is not queued twice');
  r.events.ingest(chat('ana', '!gift 6'));
  assert.equal(r.state.shop.queue.length, 1, '2800 does not fit in a 2000 balance');
  r.events.ingest(chat('ana', '!gift 3'));
  assert.equal(r.state.shop.queue.length, 2);
  r.events.ingest(chat('ana', '!gift 5'));
  assert.equal(r.state.shop.queue.length, 2, 'the per-friend limit counts queued gifts too');
  assert.deepEqual(
    shopView(r.state.shop).queue.map((q) => q.item),
    ['Sample Pickaxe', 'Sample Glider'],
  );
  const id = r.state.shop.queue[0]!.id;
  r.game({ type: 'shop.fulfil', id });
  assert.equal(r.state.shop.balance, 1200);
  assert.deepEqual(
    r.state.shop.gifts.map((g) => [g.item, g.epic]),
    [['Sample Pickaxe', 'AnaPlays']],
  );
  assert.equal(r.state.shop.queue.length, 1);
  r.game({ type: 'shop.fulfil', id });
  assert.equal(r.state.shop.balance, 1200, 'a gift cannot be sent twice');
  r.game({ type: 'shop.balance', mode: 'set', amount: 100 });
  r.game({ type: 'shop.fulfil', id: r.state.shop.queue[0]!.id });
  assert.equal(r.state.shop.queue.length, 1, 'cannot send what the balance cannot cover');
  r.game({ type: 'shop.unqueue', id: r.state.shop.queue[0]!.id });
  assert.equal(r.state.shop.queue.length, 0);
});

test('a closed shop, or viewers from the other source, change nothing', () => {
  const r = make();
  r.events.ingest(chat('ana', '!friend AnaPlays'));
  assert.equal(r.state.shop.requests.length, 0, 'closed');
  open(r);
  r.events.ingest(chat('ana', '!friend AnaPlays', 'live'));
  assert.equal(r.state.shop.requests.length, 0, 'a live viewer cannot use a demo shop');
  r.events.ingest(chat('ana', '!friend AnaPlays'));
  assert.equal(r.state.shop.requests.length, 1);
  open(r, { source: 'live' });
  assert.equal(r.state.shop.requests.length, 0, 'switching source clears the other group');
  assert.deepEqual([r.state.shop.friends.length, r.state.shop.queue.length], [0, 0]);
});

test('mark-as-sent automatically, decline, all at once, unfriend, the panel gift and clear all work', () => {
  const r = make();
  open(r, { autoAccept: true });
  r.game({ type: 'shop.balance', mode: 'set', amount: 1000 });
  r.events.ingest(chat('bo', '!friend BoPlays'));
  assert.equal(r.state.shop.friends.length, 1);
  open(r);
  r.events.ingest(chat('cy', '!friend CyPlays'));
  r.events.ingest(chat('di', '!friend DiPlays'));
  r.game({ type: 'shop.decline', key: key(r, 0) });
  assert.equal(r.state.shop.requests.length, 1);
  r.game({ type: 'shop.acceptAll' });
  assert.equal(r.state.shop.friends.length, 2);
  const to = r.state.shop.friends[0]!.key;
  r.game({ type: 'shop.gift', key: to, name: 'Sample Emote' });
  assert.equal(r.state.shop.balance, 500);
  r.game({ type: 'shop.gift', key: to, name: 'Sample Bundle' });
  assert.equal(r.state.shop.balance, 500, 'too expensive: nothing changes');
  r.game({ type: 'shop.unfriend', key: to });
  r.game({ type: 'shop.gift', key: to, name: 'Sample Wrap' });
  assert.equal(r.state.shop.balance, 500, 'not a friend any more');
  r.game({ type: 'shop.clear' });
  assert.deepEqual(
    [
      r.state.shop.requests,
      r.state.shop.friends,
      r.state.shop.gifts,
      r.state.shop.queue,
      r.state.shop.history,
    ],
    [[], [], [], [], []],
  );
});

test('the shop survives a save and load, and saves from before the queue and usernames still load', () => {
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
  const v1 = JSON.parse(JSON.stringify(r.save()));
  v1.shop = {
    ...v1.shop,
    requests: [{ key: 'k', name: 'ana', platform: 'tiktok', source: 'demo', at: 1 }],
    friends: [{ key: 'f', name: 'bo', platform: 'tiktok', source: 'demo', at: 1 }],
    gifts: [{ at: 1, to: 'bo', toKey: 'f', item: 'X', price: 1, source: 'demo', by: 'chat' }],
  };
  delete v1.shop.queue;
  const loaded = new Runtime(
    v1,
    () => 0,
    () => 1,
  ).state.shop;
  assert.deepEqual(
    [loaded.requests[0]!.epic, loaded.friends[0]!.epic, loaded.gifts[0]!.epic, loaded.queue],
    ['ana', 'bo', 'bo', []],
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
  open(r);
  r.events.ingest(chat('ana', '!friend AnaPlays'));
  const view = JSON.stringify(shopView(r.state.shop));
  assert.ok(view.includes('AnaPlays'));
  assert.ok(!view.includes('tiktok:'), 'no viewer ids in the overlay view');
});

test('the community feed answer is read carefully, with bundles, prices, sections and the reset time', () => {
  const feed = {
    status: 200,
    data: {
      entries: [
        {
          offerId: 'a',
          finalPrice: 1500,
          regularPrice: 1800,
          giftable: true,
          outDate: '2026-12-20T00:00:00Z',
          colors: { color1: 'FF8A00FF' },
          layout: { name: 'Featured' },
          brItems: [
            {
              name: 'Test Outfit',
              description: 'A fine outfit.',
              type: { displayValue: 'Outfit' },
              rarity: { value: 'epic' },
              images: { icon: 'https://cdn.example.com/icon.png' },
            },
          ],
        },
        {
          offerId: 'b',
          finalPrice: 2800,
          regularPrice: 2800,
          giftable: false,
          outDate: '2026-12-19T00:00:00Z',
          bundle: { name: 'Test Bundle', image: 'http://insecure.example.com/x.png' },
          brItems: [
            { name: 'Inside', rarity: { value: 'marvel' }, images: { smallIcon: 'javascript:alert(1)' } },
            { name: 'Also Inside', rarity: { value: 'rare' } },
          ],
        },
        { offerId: 'a', finalPrice: 1, brItems: [{ name: 'Test Outfit' }] },
        { offerId: 'c', finalPrice: 'free', brItems: [{ name: 'No price' }] },
        { offerId: 'd', finalPrice: 100, brItems: [] },
      ],
    },
  };
  const parsed = parseShopFeed(feed)!;
  const items = parsed.items;
  assert.deepEqual(
    items.map((i) => [i.name, i.price, i.rarity, i.type, i.image, i.section]),
    [
      ['Test Outfit', 1500, 'epic', 'Outfit', 'https://cdn.example.com/icon.png', 'Featured'],
      ['Test Bundle', 2800, 'series', 'Bundle', '', ''],
    ],
  );
  assert.deepEqual(
    [items[0]!.desc, items[0]!.regular, items[0]!.giftable, items[0]!.color],
    ['A fine outfit.', 1800, true, '#ff8a00'],
  );
  assert.deepEqual(
    [items[1]!.bundle, items[1]!.giftable, items[1]!.regular],
    [['Inside', 'Also Inside'], false, 0],
  );
  assert.equal(
    parsed.resetAt,
    Date.parse('2026-12-19T00:00:00Z'),
    'the soonest offer to leave sets the reset',
  );
  assert.equal(parseShopFeed({ data: {} }), null);
  assert.equal(parseShopFeed('nope'), null);
  assert.equal(parseShopFeed({ data: { entries: [] } }), null);
  const r = make();
  r.game({ type: 'shop.items', items, fromFeed: true, resetAt: parsed.resetAt });
  assert.equal(r.state.shop.feed.at, 1000);
  assert.equal(r.state.shop.feed.resetAt, parsed.resetAt);
  assert.equal(shopView(r.state.shop).resetAt, parsed.resetAt);
  r.game({ type: 'shop.items', items: items.slice(0, 1) });
  assert.equal(r.state.shop.feed.at, 0, 'typing items by hand clears the "copied from the feed" mark');
  assert.throws(() => r.game({ type: 'shop.items', items: [{ ...items[0], image: 'javascript:alert(1)' }] }));
});

test('the catalogue answer is read into cosmetics without prices', () => {
  const found = parseCosmetics({
    data: [
      {
        name: 'Peely',
        description: 'A banana.',
        type: { displayValue: 'Outfit' },
        rarity: { value: 'uncommon' },
        images: { icon: 'https://cdn.example.com/p.png', featured: 'http://insecure.example.com/f.png' },
      },
      { name: '', rarity: { value: 'rare' } },
      { name: 'Odd', rarity: { value: 'gaming' }, images: { smallIcon: 'javascript:x' } },
    ],
  })!;
  assert.deepEqual(
    found.map((c) => [c.name, c.rarity, c.type, c.image]),
    [
      ['Peely', 'uncommon', 'Outfit', 'https://cdn.example.com/p.png'],
      ['Odd', 'series', '', ''],
    ],
  );
  assert.equal(parseCosmetics({ data: 'x' }), null);
});

test('every simulator overlay draws real data in every design and says it is a simulation', () => {
  const r = new Runtime(
    defaultSaved(),
    () => 0,
    () => Date.now(),
  );
  open(r);
  r.game({ type: 'shop.balance', mode: 'set', amount: 4200 });
  for (const [u, e] of [
    ['zed', 'ZedPlays'],
    ['maya', 'MayaPlays'],
    ['kit', 'KitPlays'],
  ] as const)
    r.events.ingest(chat(u, `!friend ${e}`));
  r.game({ type: 'shop.accept', key: key(r, 2) });
  r.events.ingest(chat('zed', '!gift 2'));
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
  const draw = (kind: ElementKind, design: string) => {
    const base = createElement(kind, 'e', { width: 1920, height: 1080 });
    const el = applyDesign(base, design);
    return renderToString(h(ElementView, { el, live, alerts: [], editing: false, loadedAt: 0 })).replaceAll(
      '<!-- -->',
      '',
    );
  };
  for (const d of DESIGNS.itemshop) {
    const out = draw('itemshop', d.id);
    assert.match(out, /4,200(<[^>]*>)* V-Bucks/, d.id);
    assert.match(out, /Sample (Outfit|Pickaxe|Glider|Emote|Wrap|Bundle)/, d.id);
    assert.match(out, /Fan simulator · not connected to Fortnite or Epic/, d.id);
    assert.doesNotMatch(out, /undefined|NaN|\[object/, d.id);
  }
  for (const d of DESIGNS.friendreq) {
    const out = draw('friendreq', d.id);
    assert.match(out, /Now friends|✓ accepted/, `${d.id} shows the new friend`);
    assert.match(out, /ZedPlays/, d.id);
  }
  assert.match(draw('friendreq', 'list'), /KitPlays/);
  for (const d of DESIGNS.giftqueue) assert.match(draw('giftqueue', d.id), /ZedPlays/, d.id);
  assert.match(draw('giftqueue', 'list'), /Sample Pickaxe/);
  for (const d of DESIGNS.vbucks) {
    assert.match(draw('vbucks', d.id), /4,200/, d.id);
    assert.match(draw('vbucks', d.id), /V-Bucks|Simulation/, d.id);
  }
  r.game({ type: 'shop.fulfil', id: r.state.shop.queue[0]!.id });
  live.shop = shopView(r.state.shop);
  assert.match(draw('itemshop', 'grid'), /zed was gifted Sample Pickaxe/);
  for (const d of DESIGNS.giftanim) {
    const out = draw('giftanim', d.id);
    assert.match(out, /ZedPlays received Sample Pickaxe!/, d.id);
    assert.match(out, /Simulat/, `${d.id} says it is a simulation`);
    assert.match(out, /3,400/, `${d.id} shows the new balance`);
  }
  r.game({
    type: 'shop.config',
    currency: 'V-Bucks',
    open: true,
    source: 'demo',
    autoAccept: false,
    maxGiftsPerFriend: 2,
    autoFeed: false,
    showDeduction: false,
    showRecipient: false,
  });
  live.shop = shopView(r.state.shop);
  const quiet = draw('giftanim', 'box');
  assert.doesNotMatch(quiet, /ZedPlays/, 'the recipient can be hidden');
  assert.doesNotMatch(quiet, /balance 3,400/, 'the deduction can be hidden');
  for (const d of DESIGNS.recentgifts) assert.match(draw('recentgifts', d.id), /ZedPlays/, d.id);
  assert.match(draw('vbucks', 'pill'), /3,400/);
  r.game({ type: 'shop.balance', mode: 'set', amount: 9 });
  r.game({
    type: 'shop.config',
    currency: 'V-Bucks',
    open: true,
    source: 'demo',
    autoAccept: false,
    maxGiftsPerFriend: 2,
    autoFeed: false,
    showBalance: false,
  });
  live.shop = shopView(r.state.shop);
  assert.doesNotMatch(draw('vbucks', 'pill'), /(?<![\d,])9(?![\d,])/, 'a hidden balance is not drawn');
  r.game({ type: 'shop.pick' });
  live.shop = shopView(r.state.shop);
  for (const d of DESIGNS.viewerpick) assert.match(draw('viewerpick', d.id), /Picking…|was picked!/, d.id);
  const realNow = Date.now;
  Date.now = () => realNow() + 5000;
  try {
    for (const d of DESIGNS.viewerpick) assert.match(draw('viewerpick', d.id), /was picked!/, d.id);
  } finally {
    Date.now = realNow;
  }
  Date.now = () => realNow() + 60_000;
  try {
    assert.doesNotMatch(
      draw('viewerpick', 'spotlight'),
      /picked|Picking/,
      'the pick disappears when it is over',
    );
    assert.doesNotMatch(
      draw('giftanim', 'box'),
      /Sample Pickaxe/,
      'the gift animation disappears when it is over',
    );
  } finally {
    Date.now = realNow;
  }
});

const follow = (user: string, type: 'follow' | 'subscription' = 'follow', source: 'demo' | 'live' = 'demo') =>
  universalEventSchema.parse({ ...demoEvent({ type, user }), platform: 'tiktok', source });
const friend = (r: Runtime, user: string) => {
  r.events.ingest(chat(user, `!friend ${user}Plays`));
  r.game({ type: 'shop.accept', key: `tiktok:${user}` });
};

test('the gift queue can be limited to followers or subscribers, using follows and subscriptions it has seen', () => {
  const r = make();
  open(r, { queueFor: 'followers' });
  r.game({ type: 'shop.balance', mode: 'set', amount: 50_000 });
  for (const u of ['ana', 'bo', 'cy']) friend(r, u);
  r.events.ingest(chat('ana', '!gift 1'));
  assert.equal(r.state.shop.queue.length, 0, 'not a follower yet');
  assert.match(r.replies[0]!.text, /followers and subscribers only/);
  r.events.ingest(follow('ana'));
  r.events.ingest(chat('ana', '!gift 1'));
  assert.equal(r.state.shop.queue.length, 1);
  assert.equal(r.state.shop.queue[0]!.tag, 'follower');
  open(r, { queueFor: 'subscribers' });
  r.events.ingest(chat('ana', '!gift 2'));
  assert.equal(r.state.shop.queue.length, 1, 'a follower is not enough when the queue is subscribers only');
  assert.match(r.replies[0]!.text, /subscribers only/);
  r.events.ingest(follow('bo', 'subscription'));
  r.events.ingest(follow('bo'));
  assert.equal(
    r.state.shop.supporters['tiktok:bo'],
    'subscriber',
    'a later follow never downgrades a subscriber',
  );
  r.events.ingest(chat('bo', '!gift 2'));
  assert.equal(r.state.shop.queue.length, 2);
  r.events.ingest(follow('cy', 'follow', 'live'));
  assert.equal(r.state.shop.supporters['tiktok:cy'], undefined, 'live follows do not count for a demo shop');
});

test('followers and subscribers move up the queue by the chosen number of places, never past the front', () => {
  const r = make();
  open(r, { jump: 1 });
  r.game({ type: 'shop.balance', mode: 'set', amount: 100_000 });
  for (const u of ['ana', 'bo', 'cy', 'di']) friend(r, u);
  r.events.ingest(follow('di'));
  r.events.ingest(chat('ana', '!gift 5'));
  r.events.ingest(chat('bo', '!gift 5'));
  r.events.ingest(chat('cy', '!gift 5'));
  r.events.ingest(chat('di', '!gift 5'));
  assert.deepEqual(
    r.state.shop.queue.map((q) => q.epic),
    ['anaPlays', 'boPlays', 'diPlays', 'cyPlays'],
    'a follower skips one spot',
  );
  assert.match(r.replies[0]!.text, /place 3/);
  open(r, { jump: 0 });
  r.game({ type: 'shop.supporter', key: 'tiktok:ana', level: 'subscriber' });
  r.game({ type: 'shop.unqueue', id: r.state.shop.queue[0]!.id });
  r.events.ingest(chat('ana', '!gift 4'));
  assert.equal(r.state.shop.queue.at(-1)!.epic, 'anaPlays', 'with the skip off, supporters join at the back');
  open(r, { jump: 10 });
  r.game({ type: 'shop.unqueue', id: r.state.shop.queue.at(-1)!.id });
  r.events.ingest(chat('ana', '!gift 4'));
  assert.equal(r.state.shop.queue[0]!.epic, 'anaPlays', 'a big skip stops at the front');
  r.game({ type: 'shop.supporter', key: 'tiktok:ana', level: 'none' });
  assert.equal(r.state.shop.supporters['tiktok:ana'], undefined);
  assert.equal(shopView(r.state.shop).queue[0]!.tag, 'subscriber');
});
