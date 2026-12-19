import { z } from 'zod';
import type { UniversalEvent } from '../events/schema.ts';

/**
 * The Fortnite Live Gifting Simulator. It is a fan-made simulation and is not connected to Fortnite or Epic
 * Games. The wallet is a number stored here, purchases and gifts only move that number and are written to a
 * history, and friends are profiles kept in this app. Nothing is ever sent to an Epic account. Viewers can
 * join by typing !friend and !gift in chat. Items are typed by hand or copied from the unofficial community
 * feed at fortnite-api.com (see parseShopFeed).
 */
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'series'] as const;
export type Rarity = (typeof RARITIES)[number];
export const MAX_ITEMS = 150;
const MAX_REQUESTS = 50;
const MAX_FRIENDS = 500;
const MAX_GIFTS = 100;
const MAX_QUEUE = 50;
const MAX_HISTORY = 200;
const MAX_OWNED = 300;
export const MAX_BALANCE = 1_000_000_000;

const httpsImage = z
  .string()
  .max(400)
  .regex(/^$|^https:\/\/[^\s"'<>()\\]+$/);
export const shopItemSchema = z.object({
  name: z.string().trim().min(1).max(60),
  price: z.number().int().min(0).max(1_000_000),
  rarity: z.enum(RARITIES),
  type: z.string().trim().max(24),
  /** Optional picture address (https only). Blank means the card draws its own icon. */
  image: httpsImage.default(''),
  /** The shop row this item sits in, for example "Featured". */
  section: z.string().trim().max(30).default(''),
  desc: z.string().trim().max(200).default(''),
  /** The names of the items inside a bundle. */
  bundle: z.array(z.string().trim().min(1).max(40)).max(14).default([]),
  /** The usual price when this offer is cheaper than that. 0 means no crossed-out price. */
  regular: z.number().int().min(0).max(1_000_000).default(0),
  giftable: z.boolean().default(true),
  /** A tint for the card, as #rrggbb. Blank uses the rarity colour. */
  color: z
    .string()
    .regex(/^$|^#[0-9a-f]{6}$/)
    .default(''),
});
export type ShopItem = z.infer<typeof shopItemSchema>;
export const shopItemsSchema = z.array(shopItemSchema).max(MAX_ITEMS);

export type Presence = 'online' | 'away' | 'offline';
export const PRESENCE: readonly Presence[] = ['online', 'away', 'offline'];

export interface ShopRequest {
  key: string;
  /** The viewer's chat name. */
  name: string;
  /** The Fortnite display name the viewer asked to be added as. */
  epic: string;
  platform: string;
  source: 'demo' | 'live';
  at: number;
  avatar?: string;
}
export interface ShopFriend {
  key: string;
  name: string;
  epic: string;
  platform: string;
  source: 'demo' | 'live';
  at: number;
  status: Presence;
  avatar: string;
  /** True for a profile the streamer made by hand. */
  made?: boolean;
}
export interface Outgoing {
  key: string;
  epic: string;
  at: number;
}
export interface Blocked {
  key: string;
  epic: string;
  at: number;
}
export type Supporter = 'follower' | 'subscriber';
export const QUEUE_FOR = ['everyone', 'followers', 'subscribers'] as const;
export type QueueFor = (typeof QUEUE_FOR)[number];
const MAX_SUPPORTERS = 2000;

export interface QueuedGift {
  id: string;
  at: number;
  to: string;
  toKey: string;
  epic: string;
  item: string;
  price: number;
  source: 'demo' | 'live';
  /** Set when the viewer followed or subscribed, which can move them up the queue. */
  tag?: Supporter;
}
export interface ShopGift {
  id: string;
  at: number;
  to: string;
  epic: string;
  toKey: string;
  item: string;
  price: number;
  source: 'demo' | 'live';
  /** 'chat' when the friend asked with !gift, 'panel' when the streamer sent it. */
  by: 'chat' | 'panel';
  balanceAfter: number;
}
export type TxKind = 'start' | 'add' | 'remove' | 'set' | 'reset' | 'purchase' | 'gift';
export interface Tx {
  id: string;
  at: number;
  kind: TxKind;
  /** The change to the balance. Negative for a purchase or a gift. */
  delta: number;
  balance: number;
  note: string;
}
/** The latest purchase or gift, which the gift animation overlay plays. */
export interface ShopEvent {
  id: string;
  at: number;
  kind: 'gift' | 'purchase';
  item: string;
  image: string;
  price: number;
  to: string;
  balance: number;
  /** A test plays the animation and changes nothing. */
  test?: boolean;
}
export interface Picked {
  id: string;
  name: string;
  at: number;
}
export interface Shop {
  currency: string;
  balance: number;
  startBalance: number;
  /** An admin testing switch that lets the balance go below zero. */
  allowNegative: boolean;
  showBalance: boolean;
  animateBalance: boolean;
  items: ShopItem[];
  /** The sections shown on the overlay and numbered for !gift. Empty means all of them. */
  sections: string[];
  /** Whether viewers can use !friend and !gift right now. */
  open: boolean;
  source: 'demo' | 'live';
  autoAccept: boolean;
  maxGiftsPerFriend: number;
  requests: ShopRequest[];
  outgoing: Outgoing[];
  friends: ShopFriend[];
  blocked: Blocked[];
  gifts: ShopGift[];
  history: Tx[];
  /** Names of items bought, so one cannot be bought twice. */
  owned: string[];
  /** Gifts viewers asked for with !gift, waiting for the streamer to send them. */
  queue: QueuedGift[];
  queueFor: QueueFor;
  jump: number;
  supporters: Record<string, Supporter>;
  /** Where the items came from: typed by hand, or copied from the community feed at this time. */
  feed: { auto: boolean; at: number; resetAt: number; everyMin: number };
  last: ShopEvent | null;
  pick: Picked | null;
  pickMessage: string;
  giftSeconds: number;
  giftMessage: string;
  giftSound: boolean;
  showDeduction: boolean;
  showRecipient: boolean;
  seq: number;
}

export const SAMPLE_ITEMS: ShopItem[] = [
  ['Sample Outfit', 1500, 'epic', 'Outfit'],
  ['Sample Pickaxe', 800, 'rare', 'Pickaxe'],
  ['Sample Glider', 1200, 'rare', 'Glider'],
  ['Sample Emote', 500, 'uncommon', 'Emote'],
  ['Sample Wrap', 300, 'common', 'Wrap'],
  ['Sample Bundle', 2800, 'legendary', 'Bundle'],
].map(([name, price, rarity, type]) =>
  shopItemSchema.parse({
    name,
    price,
    rarity,
    type,
    section: 'Sample',
    ...(type === 'Bundle' ? { bundle: ['Sample Outfit', 'Sample Pickaxe'] } : {}),
  }),
);

export const START_BALANCE = 50_000;
export const newShop = (): Shop => ({
  currency: 'V-Bucks',
  balance: START_BALANCE,
  startBalance: START_BALANCE,
  allowNegative: false,
  showBalance: true,
  animateBalance: true,
  items: SAMPLE_ITEMS.map((i) => ({ ...i })),
  sections: [],
  open: false,
  source: 'demo',
  autoAccept: false,
  maxGiftsPerFriend: 5,
  requests: [],
  outgoing: [],
  friends: [],
  blocked: [],
  gifts: [],
  history: [],
  owned: [],
  queue: [],
  queueFor: 'everyone',
  jump: 0,
  supporters: {},
  feed: { auto: false, at: 0, resetAt: 0, everyMin: 30 },
  last: null,
  pick: null,
  pickMessage: '{name} was picked!',
  giftSeconds: 7,
  giftMessage: '{name} received {item}!',
  giftSound: true,
  showDeduction: true,
  showRecipient: true,
  seq: 0,
});

/** Older saves have fewer fields. Fills the rest in so nothing breaks. */
export const normalizeShop = (raw: Partial<Shop> | undefined): Shop => {
  const base = newShop();
  if (!raw) return base;
  const fix = <T extends { name: string; epic?: string }>(l: T[] | undefined) =>
    (l ?? []).map((x) => ({ ...x, epic: x.epic ?? x.name }));
  const items = (raw.items ?? base.items)
    .map((i) => shopItemSchema.safeParse(i))
    .flatMap((r) => (r.success ? [r.data] : []));
  return {
    ...base,
    ...raw,
    items,
    sections: raw.sections ?? [],
    requests: fix(raw.requests) as ShopRequest[],
    friends: fix(raw.friends).map((f) => Object.assign({ status: 'online', avatar: '' }, f) as ShopFriend),
    gifts: (raw.gifts ?? []).map(
      (g, i) =>
        Object.assign({ id: `g${i}-${g.at}`, balanceAfter: 0 }, g, { epic: g.epic ?? g.to }) as ShopGift,
    ),
    queue: raw.queue ?? [],
    supporters: raw.supporters ?? {},
    outgoing: raw.outgoing ?? [],
    blocked: raw.blocked ?? [],
    history: raw.history ?? [],
    owned: raw.owned ?? [],
    feed: { ...base.feed, ...(raw.feed ?? {}) },
  };
};

/** The items the overlay shows and !gift numbers refer to: the chosen sections, or all of them. */
export const visibleItems = (s: Shop): ShopItem[] =>
  s.sections.length ? s.items.filter((i) => s.sections.includes(i.section)) : s.items;
export const sectionNames = (items: ShopItem[]): string[] => [
  ...new Set(items.map((i) => i.section).filter(Boolean)),
];
export const findItem = (s: Shop, name: string) => s.items.find((i) => i.name === name);

/** What an overlay may show of the shop. Carries names only, never viewer ids. */
export interface ShopView {
  currency: string;
  balance: number;
  showBalance: boolean;
  animateBalance: boolean;
  items: ShopItem[];
  open: boolean;
  source: 'demo' | 'live';
  /** When the current shop rotates, from the feed. 0 when unknown. */
  resetAt: number;
  requests: { name: string; epic: string; avatar?: string }[];
  requestCount: number;
  friendCount: number;
  /** The latest friends added, newest first. */
  sent: { epic: string; at: number; avatar: string }[];
  queue: { to: string; epic: string; item: string; tag?: Supporter }[];
  queueCount: number;
  queueFor: QueueFor;
  gifts: { to: string; epic: string; item: string; at: number; price: number; image: string }[];
  last: ShopEvent | null;
  pick: Picked | null;
  pickMessage: string;
  gift: { seconds: number; message: string; sound: boolean; showDeduction: boolean; showRecipient: boolean };
  feedAt: number;
}
export const shopView = (s: Shop): ShopView => {
  const pic = (name: string) => s.items.find((i) => i.name === name)?.image ?? '';
  return {
    currency: s.currency,
    balance: s.balance,
    showBalance: s.showBalance,
    animateBalance: s.animateBalance,
    items: visibleItems(s),
    open: s.open,
    source: s.source,
    resetAt: s.feed.resetAt,
    requests: s.requests.slice(0, 12).map((r) => ({
      name: r.name,
      epic: r.epic,
      ...(r.avatar ? { avatar: r.avatar } : {}),
    })),
    requestCount: s.requests.length,
    friendCount: s.friends.length,
    sent: s.friends.slice(0, 6).map((f) => ({ epic: f.epic, at: f.at, avatar: f.avatar })),
    queue: s.queue
      .slice(0, 12)
      .map((q) => ({ to: q.to, epic: q.epic, item: q.item, ...(q.tag ? { tag: q.tag } : {}) })),
    queueCount: s.queue.length,
    queueFor: s.queueFor,
    gifts: s.gifts
      .slice(0, 8)
      .map((g) => ({ to: g.to, epic: g.epic, item: g.item, at: g.at, price: g.price, image: pic(g.item) })),
    last: s.last,
    pick: s.pick,
    pickMessage: s.pickMessage,
    gift: {
      seconds: s.giftSeconds,
      message: s.giftMessage,
      sound: s.giftSound,
      showDeduction: s.showDeduction,
      showRecipient: s.showRecipient,
    },
    feedAt: s.feed.at,
  };
};

// ---- followers and subscribers -------------------------------------------------------------

const keyOfEvent = (e: UniversalEvent) => `${e.platform}:${e.user!.id ?? e.user!.name}`;
/** Remembers who followed or subscribed. A subscriber stays a subscriber. Only the shop's own source counts. */
export function noteSupporter(s: Shop, e: UniversalEvent): Shop {
  if ((e.type !== 'follow' && e.type !== 'subscription') || !e.user || e.source !== s.source) return s;
  const key = keyOfEvent(e);
  const level: Supporter = e.type === 'subscription' ? 'subscriber' : (s.supporters[key] ?? 'follower');
  if (s.supporters[key] === level) return s;
  const rest = Object.entries(s.supporters).filter(([k]) => k !== key);
  return { ...s, supporters: Object.fromEntries([...rest, [key, level]].slice(-MAX_SUPPORTERS)) };
}
/** The streamer sets or clears a viewer's follower/subscriber mark by hand. */
export function setSupporter(s: Shop, key: string, level: Supporter | 'none'): Shop {
  const rest = Object.entries(s.supporters).filter(([k]) => k !== key);
  return {
    ...s,
    supporters: Object.fromEntries(
      (level === 'none' ? rest : [...rest, [key, level]]).slice(-MAX_SUPPORTERS),
    ),
  };
}
const allowedInQueue = (s: Shop, who: Supporter | undefined) =>
  s.queueFor === 'everyone' || (s.queueFor === 'followers' ? who !== undefined : who === 'subscriber');

// ---- the wallet ----------------------------------------------------------------------------

const nextId = (s: Shop, tag: string): [string, Shop] => [`${tag}${s.seq + 1}`, { ...s, seq: s.seq + 1 }];
const floorOf = (s: Shop) => (s.allowNegative ? -MAX_BALANCE : 0);
const clampBalance = (s: Shop, n: number) => Math.max(floorOf(s), Math.min(MAX_BALANCE, Math.trunc(n)));
const withTx = (s: Shop, kind: TxKind, delta: number, balance: number, note: string, now: number): Shop => {
  const [id, t] = nextId(s, 't');
  const tx: Tx = { id, at: now, kind, delta, balance, note };
  return { ...t, balance, history: trim([tx, ...t.history], MAX_HISTORY) };
};

/** The admin edits the wallet. Every change is written to the history. */
export function changeBalance(
  s: Shop,
  mode: 'add' | 'remove' | 'set' | 'reset',
  amount: number,
  now: number,
): Shop {
  const target =
    mode === 'add'
      ? s.balance + amount
      : mode === 'remove'
        ? s.balance - amount
        : mode === 'set'
          ? amount
          : s.startBalance;
  const next = clampBalance(s, target);
  const note =
    mode === 'add'
      ? 'Added by the admin'
      : mode === 'remove'
        ? 'Removed by the admin'
        : mode === 'set'
          ? 'Balance set by the admin'
          : 'Wallet reset to the starting balance';
  return withTx(s, mode, next - s.balance, next, note, now);
}

export type Refusal =
  | 'not_friend'
  | 'blocked'
  | 'no_item'
  | 'not_giftable'
  | 'too_poor'
  | 'limit'
  | 'owned'
  | 'closed';
export const REFUSAL_TEXT: Record<Refusal, string> = {
  not_friend: 'That person is not on the friends list.',
  blocked: 'That person is blocked.',
  no_item: 'That item is not in the shop any more.',
  not_giftable: 'That item cannot be gifted.',
  too_poor: 'The balance is too low for that item.',
  limit: 'That friend has reached the gift limit.',
  owned: 'That item was already bought.',
  closed: 'The shop is closed.',
};
export type Outcome<T = object> = ({ ok: true; shop: Shop } & T) | { ok: false; reason: Refusal };

const canPay = (s: Shop, price: number, reserved = 0) => s.allowNegative || s.balance - reserved >= price;
const queuedTotal = (s: Shop) => s.queue.reduce((n, q) => n + q.price, 0);
const countFor = (s: Shop, toKey: string) =>
  s.gifts.filter((g) => g.toKey === toKey).length + s.queue.filter((q) => q.toKey === toKey).length;
const eventFor = (
  s: Shop,
  kind: ShopEvent['kind'],
  item: ShopItem,
  to: string,
  now: number,
  test = false,
): [ShopEvent, Shop] => {
  const [id, t] = nextId(s, 'e');
  return [
    {
      id,
      at: now,
      kind,
      item: item.name,
      image: item.image,
      price: item.price,
      to,
      balance: s.balance,
      ...(test ? { test } : {}),
    },
    t,
  ];
};

/** A simulated purchase: checks the item and the balance, takes the price off, records it and plays the animation. */
export function buyItem(s: Shop, name: string, now: number): Outcome<{ tx: Tx }> {
  const item = findItem(s, name);
  if (!item) return { ok: false, reason: 'no_item' };
  if (s.owned.includes(item.name)) return { ok: false, reason: 'owned' };
  if (!canPay(s, item.price)) return { ok: false, reason: 'too_poor' };
  const paid = withTx(s, 'purchase', -item.price, s.balance - item.price, `Bought ${item.name}`, now);
  const [ev, shop] = eventFor(paid, 'purchase', item, '', now);
  return {
    ok: true,
    tx: shop.history[0]!,
    shop: {
      ...shop,
      owned: trim([item.name, ...shop.owned], MAX_OWNED),
      last: { ...ev, balance: shop.balance },
    },
  };
}

const giftRecord = (
  s: Shop,
  friend: Pick<ShopFriend, 'name' | 'epic' | 'key' | 'source'>,
  item: ShopItem,
  now: number,
  by: ShopGift['by'],
): [ShopGift, Shop] => {
  const [id, t] = nextId(s, 'g');
  return [
    {
      id,
      at: now,
      to: friend.name,
      epic: friend.epic,
      toKey: friend.key,
      item: item.name,
      price: item.price,
      source: friend.source,
      by,
      balanceAfter: t.balance,
    },
    t,
  ];
};

/** Sends a simulated gift. Takes the price off the balance and records it, or changes nothing. */
export function giveGift(
  s: Shop,
  toKey: string,
  name: string,
  now: number,
  by: ShopGift['by'] = 'panel',
): Outcome<{ gift: ShopGift }> {
  if (s.blocked.some((b) => b.key === toKey)) return { ok: false, reason: 'blocked' };
  const friend = s.friends.find((f) => f.key === toKey);
  if (!friend) return { ok: false, reason: 'not_friend' };
  const item = findItem(s, name);
  if (!item) return { ok: false, reason: 'no_item' };
  if (!item.giftable) return { ok: false, reason: 'not_giftable' };
  if (countFor(s, toKey) >= s.maxGiftsPerFriend) return { ok: false, reason: 'limit' };
  if (!canPay(s, item.price, by === 'panel' ? queuedTotal(s) : 0)) return { ok: false, reason: 'too_poor' };
  const paid = withTx(
    s,
    'gift',
    -item.price,
    s.balance - item.price,
    `Gift: ${item.name} to ${friend.epic}`,
    now,
  );
  const [gift, t] = giftRecord(paid, friend, item, now, by);
  const [ev, shop] = eventFor(t, 'gift', item, friend.epic, now);
  return { ok: true, gift, shop: { ...shop, gifts: trim([gift, ...shop.gifts], MAX_GIFTS), last: ev } };
}

/** The streamer marks a queued gift as sent: the simulated price comes off the balance and the animation plays. */
export function fulfilQueued(s: Shop, id: string, now: number): Shop {
  const q = s.queue.find((x) => x.id === id);
  if (!q) return s;
  const friend = s.friends.find((f) => f.key === q.toKey);
  const item = findItem(s, q.item);
  if (!friend || !item || !canPay(s, q.price)) return s;
  const without = { ...s, queue: s.queue.filter((x) => x !== q) };
  const r = giveGift({ ...without, maxGiftsPerFriend: MAX_BALANCE }, q.toKey, q.item, now, 'chat');
  return r.ok ? { ...r.shop, maxGiftsPerFriend: s.maxGiftsPerFriend } : s;
}
export const dropQueued = (s: Shop, id: string): Shop => ({
  ...s,
  queue: s.queue.filter((q) => q.id !== id),
});

/** Plays an animation with a sample item and changes nothing else. */
export function testEvent(s: Shop, kind: ShopEvent['kind'], now: number): Shop {
  const item = s.items.find((i) => i.giftable) ?? s.items[0];
  if (!item) return s;
  const [ev, t] = eventFor(s, kind, item, kind === 'gift' ? 'DemoPlayer' : '', now, true);
  return { ...t, last: ev };
}

// ---- friends ---------------------------------------------------------------------------------

const keyOf = (e: UniversalEvent) => `${e.platform}:${e.user!.id ?? e.user!.name}`;
const trim = <T>(list: T[], n: number) => list.slice(0, n);
const lower = (x: string) => x.toLowerCase();
const known = (s: Shop, epic: string) =>
  [...s.friends, ...s.requests, ...s.outgoing, ...s.blocked].some((x) => lower(x.epic) === lower(epic));

/** Accepts a request from a viewer. `at` becomes the time they were added, so overlays can announce it. */
export function addFriend(s: Shop, who: ShopRequest, now = who.at): Shop {
  const rest = s.requests.filter((r) => r.key !== who.key);
  if (s.friends.some((f) => f.key === who.key)) return { ...s, requests: rest };
  const friend: ShopFriend = {
    key: who.key,
    name: who.name,
    epic: who.epic,
    platform: who.platform,
    source: who.source,
    at: now,
    status: 'online',
    avatar: who.avatar ?? '',
  };
  return { ...s, requests: rest, friends: trim([friend, ...s.friends], MAX_FRIENDS) };
}
export const acceptRequest = (s: Shop, key: string, now: number): Shop => {
  const r = s.requests.find((x) => x.key === key);
  return r ? addFriend(s, r, now) : s;
};
export const declineRequest = (s: Shop, key: string): Shop => ({
  ...s,
  requests: s.requests.filter((r) => r.key !== key),
});
export const acceptAll = (s: Shop, now: number): Shop =>
  s.requests.reduce((acc, r) => addFriend(acc, r, now), s);
export const removeFriend = (s: Shop, key: string): Shop => ({
  ...s,
  friends: s.friends.filter((f) => f.key !== key),
  queue: s.queue.filter((q) => q.toKey !== key),
});

/** The streamer sends a simulated friend request by display name. */
export function addOutgoing(
  s: Shop,
  raw: string,
  now: number,
): Outcome<object> | { ok: false; reason: 'bad_name' | 'taken' } {
  const epic = cleanEpicName(raw);
  if (!epic) return { ok: false, reason: 'bad_name' };
  if (known(s, epic) || s.outgoing.length >= MAX_REQUESTS) return { ok: false, reason: 'taken' };
  return {
    ok: true,
    shop: { ...s, outgoing: [{ key: `made:${lower(epic)}`, epic, at: now }, ...s.outgoing] },
  };
}
/** Simulates the other player accepting a request the streamer sent: they become a friend profile. */
export function acceptOutgoing(s: Shop, key: string, now: number): Shop {
  const o = s.outgoing.find((x) => x.key === key);
  if (!o) return s;
  const friend: ShopFriend = {
    key: o.key,
    name: o.epic,
    epic: o.epic,
    platform: 'custom',
    source: s.source,
    at: now,
    status: 'online',
    avatar: '',
    made: true,
  };
  return {
    ...s,
    outgoing: s.outgoing.filter((x) => x !== o),
    friends: trim([friend, ...s.friends], MAX_FRIENDS),
  };
}
export const cancelOutgoing = (s: Shop, key: string): Shop => ({
  ...s,
  outgoing: s.outgoing.filter((o) => o.key !== key),
});
/** Edits a friend's profile: display name, presence and picture. */
export function editProfile(
  s: Shop,
  key: string,
  patch: { epic?: string; status?: Presence; avatar?: string },
): Shop {
  const f = s.friends.find((x) => x.key === key);
  if (!f) return s;
  const epic = patch.epic === undefined ? f.epic : cleanEpicName(patch.epic);
  if (!epic) return s;
  if (lower(epic) !== lower(f.epic) && known(s, epic)) return s;
  const avatar =
    patch.avatar === undefined
      ? f.avatar
      : /^$|^https:\/\/[^\s"'<>()\\]{1,380}$/.test(patch.avatar)
        ? patch.avatar
        : f.avatar;
  const next: ShopFriend = { ...f, epic, status: patch.status ?? f.status, avatar };
  return { ...s, friends: s.friends.map((x) => (x === f ? next : x)) };
}
export function blockUser(s: Shop, key: string, now: number): Shop {
  const who =
    s.friends.find((f) => f.key === key) ??
    s.requests.find((r) => r.key === key) ??
    s.outgoing.find((o) => o.key === key);
  if (!who || s.blocked.some((b) => b.key === key)) return s;
  return {
    ...s,
    friends: s.friends.filter((f) => f.key !== key),
    requests: s.requests.filter((r) => r.key !== key),
    outgoing: s.outgoing.filter((o) => o.key !== key),
    queue: s.queue.filter((q) => q.toKey !== key),
    blocked: [{ key, epic: who.epic, at: now }, ...s.blocked].slice(0, 100),
  };
}
export const unblockUser = (s: Shop, key: string): Shop => ({
  ...s,
  blocked: s.blocked.filter((b) => b.key !== key),
});

export const DEMO_NAMES = [
  'PixelPanda',
  'RiftRunner',
  'NovaStrike',
  'LlamaLegend',
  'CrimsonFox',
  'ZenBuilder',
];
/** Adds demonstration profiles, with mixed presence, so every feature can be tried without a stream. */
export function addDemoProfiles(s: Shop, now: number): Shop {
  let out = s;
  DEMO_NAMES.forEach((epic, i) => {
    if (known(out, epic) || out.friends.length >= MAX_FRIENDS) return;
    out = {
      ...out,
      friends: [
        {
          key: `made:${lower(epic)}`,
          name: epic,
          epic,
          platform: 'custom',
          source: out.source,
          // A profile made by hand is not a new friend, so overlays do not announce it.
          at: 0,
          status: PRESENCE[i % 3]!,
          avatar: '',
          made: true,
        },
        ...out.friends,
      ],
    };
  });
  return out;
}
/** Picks one name at random from everyone the shop knows: the queue, the requests and the friends. */
export function pickViewer(s: Shop, randomInt: (n: number) => number, now: number): Shop {
  const names = [
    ...new Set([
      ...s.queue.map((q) => q.to),
      ...s.requests.map((r) => r.name),
      ...s.friends.map((f) => f.epic),
    ]),
  ];
  if (!names.length) return s;
  const [id, t] = nextId(s, 'p');
  return { ...t, pick: { id, name: names[randomInt(names.length)]!, at: now } };
}

/**
 * A Fortnite display name as people type it after !friend. Brackets and an @ are dropped, because people copy the
 * example literally. Returns null when it could not be a username.
 */
export function cleanEpicName(raw: string): string | null {
  const t = raw
    .trim()
    .replace(/^[@(<[]+|[)>\]]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return /^[\p{L}\p{N} _.\-]{3,32}$/u.test(t) && /[\p{L}\p{N}]{2}/u.test(t) ? t : null;
}

/**
 * !friend (username) and !gift (number) from chat. Only comments from the shop's own source count, so demo
 * viewers can never touch a live shop. Returns the new shop and, if chat should be told something, the reply.
 */
export function onShopComment(
  s: Shop,
  e: UniversalEvent,
  now: number,
): { shop: Shop; reply?: { command: string; text: string } } {
  if (!s.open || e.source !== s.source || e.type !== 'comment' || !e.user || !e.message) return { shop: s };
  if (s.blocked.some((b) => b.key === keyOf(e))) return { shop: s };
  const text = e.message.trim();
  const space = text.search(/\s/);
  const cmd = (space < 0 ? text : text.slice(0, space)).toLowerCase();
  const rest = space < 0 ? '' : text.slice(space + 1);
  const key = keyOf(e);
  const name = e.user.name;
  const say = (t: string) => ({ command: cmd, text: t });
  if (cmd === '!friend') {
    const epic = cleanEpicName(rest);
    if (!epic)
      return {
        shop: s,
        reply: say(`${name}, type !friend then your Fortnite display name, like !friend MyName`),
      };
    if (s.friends.some((f) => f.key === key))
      return { shop: s, reply: say(`${name}, you are already on the friends list.`) };
    const taken = (x: { key: string; epic: string }) =>
      x.key !== key && x.epic.toLowerCase() === epic.toLowerCase();
    if (s.requests.some(taken) || s.friends.some(taken) || s.outgoing.some(taken) || s.blocked.some(taken))
      return { shop: s, reply: say(`${name}, that username is already on the list.`) };
    const request: ShopRequest = {
      key,
      name,
      epic,
      platform: e.platform,
      source: e.source,
      at: now,
      ...(e.user.avatarUrl ? { avatar: e.user.avatarUrl } : {}),
    };
    if (s.autoAccept)
      return { shop: addFriend(s, request, now), reply: say(`${epic} is on the friends list. Try !gift 1`) };
    const had = s.requests.some((r) => r.key === key);
    return {
      shop: { ...s, requests: trim([request, ...s.requests.filter((r) => r.key !== key)], MAX_REQUESTS) },
      reply: say(
        had ? `${name}, your request now uses ${epic}.` : `${name}, friend request from ${epic} is waiting.`,
      ),
    };
  }
  if (cmd === '!gift') {
    const friend = s.friends.find((f) => f.key === key);
    if (!friend) return { shop: s, reply: say(`${name}, send !friend and your Fortnite username first.`) };
    const n = Number(rest.trim());
    const item = Number.isInteger(n) ? visibleItems(s)[n - 1] : undefined;
    if (!item) return { shop: s, reply: say(`${name}, pick an item number from the shop, like !gift 1`) };
    if (s.queue.some((q) => q.toKey === key && q.item === item.name))
      return { shop: s, reply: say(`${name}, ${item.name} is already in the queue for you.`) };
    if (countFor(s, key) >= s.maxGiftsPerFriend)
      return { shop: s, reply: say(`${name} has reached the gift limit.`) };
    if (!item.giftable) return { shop: s, reply: say(`${item.name} cannot be gifted.`) };
    if (!canPay(s, item.price, queuedTotal(s)))
      return { shop: s, reply: say(`There is not enough balance left for ${item.name}.`) };
    if (s.queue.length >= MAX_QUEUE) return { shop: s, reply: say('The gift queue is full.') };
    const tag = s.supporters[key];
    if (!allowedInQueue(s, tag))
      return {
        shop: s,
        reply: say(
          `${name}, the gift queue is for ${s.queueFor === 'subscribers' ? 'subscribers' : 'followers and subscribers'} only.`,
        ),
      };
    const q: QueuedGift = {
      id: `${key}#${now}#${s.queue.length}`,
      at: now,
      to: name,
      toKey: key,
      epic: friend.epic,
      item: item.name,
      price: item.price,
      source: e.source,
      ...(tag ? { tag } : {}),
    };
    // Followers and subscribers move up by the chosen number of places, never past the front.
    const at = tag && s.jump > 0 ? Math.max(0, s.queue.length - s.jump) : s.queue.length;
    const queue = [...s.queue.slice(0, at), q, ...s.queue.slice(at)];
    return {
      shop: { ...s, queue },
      reply: say(`${friend.epic} is in the gift queue for ${item.name} (place ${at + 1}).`),
    };
  }
  return { shop: s };
}

// ---- item lists ---------------------------------------------------------------------------

/** "Name | price | rarity | type" per line, the way the panel edits them. Bad lines are skipped. */
export function parseShopLines(text: string): ShopItem[] {
  const out: ShopItem[] = [];
  for (const line of text.split('\n')) {
    const [name = '', price = '', rarity = '', type = '', section = ''] = line
      .split('|')
      .map((x) => x.trim());
    const r = rarity.toLowerCase();
    if (!/^\d{1,7}$/.test(price.replace(/[, ]/g, ''))) continue;
    const parsed = shopItemSchema.safeParse({
      name,
      price: Number(price.replace(/[, ]/g, '')),
      rarity: (RARITIES as readonly string[]).includes(r) ? r : 'common',
      type,
      image: '',
      section,
    });
    if (parsed.success) out.push(parsed.data);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}
/** Items typed by hand keep any picture and row they already had when their name is unchanged. */
export function mergeTyped(typed: ShopItem[], old: ShopItem[]): ShopItem[] {
  return typed.map((t) => {
    const was = old.find((o) => o.name === t.name);
    return was ? { ...was, ...t, image: was.image, section: t.section || was.section } : t;
  });
}
export const shopLines = (items: ShopItem[]) =>
  items.map((i) => [i.name, i.price, i.rarity, i.type, i.section].join(' | ')).join('\n');

const RARITY_FROM_FEED: Record<string, Rarity> = {
  common: 'common',
  uncommon: 'uncommon',
  rare: 'rare',
  epic: 'epic',
  legendary: 'legendary',
};
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const asImage = (v: unknown) =>
  typeof v === 'string' && /^https:\/\/[^\s"'<>()\\]{1,380}$/.test(v) ? v : '';
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
const asColor = (v: unknown) => {
  const m = typeof v === 'string' ? /^#?([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/.exec(v.trim()) : null;
  return m ? `#${m[1]!.toLowerCase()}` : '';
};
const rarityOf = (item: Record<string, unknown>): Rarity => {
  const r = rec(item.rarity);
  return RARITY_FROM_FEED[text(r.value, 20).toLowerCase()] ?? (item.rarity ? 'series' : 'common');
};
const imageOf = (item: Record<string, unknown>) => {
  const images = rec(item.images);
  return asImage(images.featured) || asImage(images.icon) || asImage(images.smallIcon);
};

export interface ShopFeed {
  items: ShopItem[];
  /** When the offers leave the shop, as a time in milliseconds. 0 when the feed does not say. */
  resetAt: number;
}

/**
 * Reads the answer of the unofficial community feed `https://fortnite-api.com/v2/shop` (not an Epic service)
 * into shop items, including bundle contents, sections and the time the shop changes. It only trusts values it
 * can check, and returns null when the answer is not a shop.
 */
export function parseShopFeed(json: unknown): ShopFeed | null {
  const entries = rec(rec(json).data).entries;
  if (!Array.isArray(entries)) return null;
  const out: ShopItem[] = [];
  const names = new Set<string>();
  let resetAt = 0;
  for (const raw of entries) {
    const entry = rec(raw);
    const list = Array.isArray(entry.brItems) ? entry.brItems.map(rec) : [];
    const first = list[0] ?? {};
    const bundle = rec(entry.bundle);
    const isBundle = !!bundle.name || list.length > 1;
    const name = text(bundle.name, 60) || text(first.name, 60);
    const price = Number(entry.finalPrice);
    if (!name || !Number.isInteger(price) || price < 0 || price > 1_000_000) continue;
    if (names.has(name)) continue;
    names.add(name);
    const out2 = Date.parse(text(entry.outDate, 40));
    if (Number.isFinite(out2) && (!resetAt || out2 < resetAt)) resetAt = out2;
    const material = rec(
      Array.isArray(rec(entry.newDisplayAsset).materialInstances)
        ? (rec(entry.newDisplayAsset).materialInstances as unknown[])[0]
        : undefined,
    );
    const regular = Number(entry.regularPrice);
    const parsed = shopItemSchema.safeParse({
      name,
      price,
      rarity: rarityOf(first),
      type: isBundle ? 'Bundle' : text(rec(first.type).displayValue, 24),
      image: asImage(bundle.image) || imageOf(first) || asImage(rec(material.images).Background) || '',
      section: text(rec(entry.layout).name, 30),
      desc: text(first.description, 200),
      bundle: isBundle
        ? list
            .map((i) => text(i.name, 40))
            .filter(Boolean)
            .slice(0, 14)
        : [],
      regular: Number.isInteger(regular) && regular > price && regular <= 1_000_000 ? regular : 0,
      giftable: entry.giftable !== false,
      color: asColor(rec(entry.colors).color1),
    });
    if (parsed.success) out.push(parsed.data);
    if (out.length >= MAX_ITEMS) break;
  }
  return out.length ? { items: out, resetAt } : null;
}

/** A cosmetic from the catalogue search. It has no price: the streamer types one before it can join the shop. */
export interface Cosmetic {
  name: string;
  rarity: Rarity;
  type: string;
  image: string;
  desc: string;
}
/** Reads the answer of `fortnite-api.com/v2/cosmetics/br/search/all` or `/v2/cosmetics/br`. */
export function parseCosmetics(json: unknown): Cosmetic[] | null {
  const data = rec(json).data;
  if (!Array.isArray(data)) return null;
  const out: Cosmetic[] = [];
  for (const raw of data) {
    const c = rec(raw);
    const name = text(c.name, 60);
    if (!name) continue;
    out.push({
      name,
      rarity: rarityOf(c),
      type: text(rec(c.type).displayValue, 24),
      image: imageOf(c),
      desc: text(c.description, 200),
    });
    if (out.length >= 40) break;
  }
  return out;
}
