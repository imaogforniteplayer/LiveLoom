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

test('!friend needs a Fortnite username, and requests wait for the streamer to mark them sent', () => {
  const r = make();
  open(r);
  r.events.ingest(chat('ana', '!friend'));
  assert.equal(r.state.shop.requests.length, 0, 'no username, no request');
  assert.match(r.replies[0]!.text, /!friend then your Fortnite username/);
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
  assert.equal(shopView(r.state.shop).sent[0]!.epic, 'AnaPlays2', 'overlays can show the request as sent');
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
  r.game({ type: 'shop.gift', key: to, item: 3 });
  assert.equal(r.state.shop.balance, 500);
  r.game({ type: 'shop.gift', key: to, item: 5 });
  assert.equal(r.state.shop.balance, 500, 'too expensive: nothing changes');
  r.game({ type: 'shop.unfriend', key: to });
  r.game({ type: 'shop.gift', key: to, item: 4 });
  assert.equal(r.state.shop.balance, 500, 'not a friend any more');
  r.game({ type: 'shop.clear' });
  assert.deepEqual(
    [r.state.shop.requests, r.state.shop.friends, r.state.shop.gifts, r.state.shop.queue],
    [[], [], [], []],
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

test('the shop pieces draw real data: balance, requests, the sent tick, the gift queue and a fan-overlay note', () => {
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
  const draw = (kind: 'itemshop' | 'friendreq' | 'giftqueue', design: string) => {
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
    assert.match(out, /Fan overlay · not connected to Fortnite/, d.id);
    assert.doesNotMatch(out, /undefined|NaN|\[object/, d.id);
  }
  for (const d of DESIGNS.friendreq) {
    const out = draw('friendreq', d.id);
    assert.match(out, /Friend request sent|✓ sent/, `${d.id} shows the request as sent`);
    assert.match(out, /ZedPlays/, d.id);
  }
  assert.match(draw('friendreq', 'list'), /KitPlays/);
  for (const d of DESIGNS.giftqueue) assert.match(draw('giftqueue', d.id), /ZedPlays/, d.id);
  assert.match(draw('giftqueue', 'list'), /Sample Pickaxe/);
  r.game({ type: 'shop.fulfil', id: r.state.shop.queue[0]!.id });
  live.shop = shopView(r.state.shop);
  assert.match(draw('itemshop', 'grid'), /zed was gifted Sample Pickaxe/);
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
