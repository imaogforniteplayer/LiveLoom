import { z } from 'zod';
import type { UniversalEvent } from '../events/schema.ts';

/**
 * A shop tracker for a stream. Nothing here talks to Fortnite or Epic Games. Viewers give their Fortnite
 * username with !friend and ask for items with !gift; both go onto lists. The streamer then does the real
 * friend request and the real gift in Fortnite and marks each one done here. The balance is a number the
 * streamer keeps in step with their own V-Bucks. Items are typed in by hand or copied from an unofficial
 * community feed (see parseShopFeed).
 */
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'series'] as const;
export type Rarity = (typeof RARITIES)[number];
export const MAX_ITEMS = 60;
const MAX_REQUESTS = 50;
const MAX_FRIENDS = 500;
const MAX_GIFTS = 50;
const MAX_QUEUE = 50;

const httpsImage = z
  .string()
  .max(400)
  .regex(/^$|^https:\/\/[^\s"'<>()\\]+$/);
export const shopItemSchema = z.object({
  name: z.string().trim().min(1).max(60),
  price: z.number().int().min(0).max(1_000_000),
  rarity: z.enum(RARITIES),
  type: z.string().trim().max(24),
  /** Optional picture address (https only). Blank means the tile draws its own icon. */
  image: httpsImage.default(''),
  /** The shop row this item sits in, for example "Featured". */
  section: z.string().trim().max(30).default(''),
});
export type ShopItem = z.infer<typeof shopItemSchema>;
export const shopItemsSchema = z.array(shopItemSchema).max(MAX_ITEMS);

export interface ShopRequest {
  key: string;
  /** The viewer's chat name. */
  name: string;
  /** The Fortnite username the viewer asked to be added as. */
  epic: string;
  platform: string;
  source: 'demo' | 'live';
  at: number;
}
export interface ShopFriend {
  key: string;
  name: string;
  epic: string;
  platform: string;
  source: 'demo' | 'live';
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
  at: number;
  to: string;
  epic: string;
  toKey: string;
  item: string;
  price: number;
  source: 'demo' | 'live';
  /** 'chat' when the friend asked with !gift, 'panel' when the streamer sent it. */
  by: 'chat' | 'panel';
}
export interface Shop {
  currency: string;
  balance: number;
  items: ShopItem[];
  /** Whether viewers can use !friend and !gift right now. */
  open: boolean;
  source: 'demo' | 'live';
  autoAccept: boolean;
  maxGiftsPerFriend: number;
  requests: ShopRequest[];
  friends: ShopFriend[];
  gifts: ShopGift[];
  /** Gifts viewers asked for with !gift, waiting for the streamer to send them in Fortnite. */
  queue: QueuedGift[];
  /** Who may join the gift queue. */
  queueFor: QueueFor;
  /** Followers and subscribers move up this many places when they join (0 is off). */
  jump: number;
  /** Viewers LiveLoom has seen follow or subscribe while it was open, or that the streamer marked by hand. */
  supporters: Record<string, Supporter>;
  /** Where the items came from: typed by hand, or copied from the community feed at this time. */
  feed: { auto: boolean; at: number };
}

export const SAMPLE_ITEMS: ShopItem[] = [
  ['Sample Outfit', 1500, 'epic', 'Outfit'],
  ['Sample Pickaxe', 800, 'rare', 'Pickaxe'],
  ['Sample Glider', 1200, 'rare', 'Glider'],
  ['Sample Emote', 500, 'uncommon', 'Emote'],
  ['Sample Wrap', 300, 'common', 'Wrap'],
  ['Sample Bundle', 2800, 'legendary', 'Bundle'],
].map(([name, price, rarity, type]) => ({
  name: name as string,
  price: price as number,
  rarity: rarity as Rarity,
  type: type as string,
  image: '',
  section: 'Sample',
}));

export const newShop = (): Shop => ({
  currency: 'V-Bucks',
  balance: 0,
  items: SAMPLE_ITEMS.map((i) => ({ ...i })),
  open: false,
  source: 'demo',
  autoAccept: false,
  maxGiftsPerFriend: 5,
  requests: [],
  friends: [],
  gifts: [],
  queue: [],
  queueFor: 'everyone',
  jump: 0,
  supporters: {},
  feed: { auto: false, at: 0 },
});

/** Older saves have no queue or Fortnite names. Fills them in so nothing breaks. */
export const normalizeShop = (raw: Partial<Shop> | undefined): Shop => {
  const base = newShop();
  if (!raw) return base;
  const fix = <T extends { name: string; epic?: string }>(l: T[] | undefined) =>
    (l ?? []).map((x) => ({ ...x, epic: x.epic ?? x.name }));
  return {
    ...base,
    ...raw,
    requests: fix(raw.requests) as ShopRequest[],
    friends: fix(raw.friends) as ShopFriend[],
    gifts: (raw.gifts ?? []).map((g) => ({ ...g, epic: g.epic ?? g.to })),
    queue: raw.queue ?? [],
    supporters: raw.supporters ?? {},
  };
};

/** What an overlay may show of the shop. Carries names only, never viewer ids. */
export interface ShopView {
  currency: string;
  balance: number;
  items: ShopItem[];
  open: boolean;
  source: 'demo' | 'live';
  requests: { name: string; epic: string }[];
  requestCount: number;
  friendCount: number;
  /** The latest friend requests marked as sent, newest first. */
  sent: { epic: string; at: number }[];
  queue: { to: string; epic: string; item: string; tag?: Supporter }[];
  queueCount: number;
  queueFor: QueueFor;
  gifts: { to: string; item: string; at: number }[];
  feedAt: number;
}
export const shopView = (s: Shop): ShopView => ({
  currency: s.currency,
  balance: s.balance,
  items: s.items,
  open: s.open,
  source: s.source,
  requests: s.requests.slice(0, 12).map((r) => ({ name: r.name, epic: r.epic })),
  requestCount: s.requests.length,
  friendCount: s.friends.length,
  sent: s.friends.slice(0, 6).map((f) => ({ epic: f.epic, at: f.at })),
  queue: s.queue
    .slice(0, 12)
    .map((q) => ({ to: q.to, epic: q.epic, item: q.item, ...(q.tag ? { tag: q.tag } : {}) })),
  queueCount: s.queue.length,
  queueFor: s.queueFor,
  gifts: s.gifts.slice(0, 8).map((g) => ({ to: g.to, item: g.item, at: g.at })),
  feedAt: s.feed.at,
});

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

// ---- the wallet and the lists --------------------------------------------------------------

export const MAX_BALANCE = 1_000_000_000;
export function changeBalance(s: Shop, mode: 'add' | 'remove' | 'set', amount: number): Shop {
  const next = mode === 'add' ? s.balance + amount : mode === 'remove' ? s.balance - amount : amount;
  return { ...s, balance: Math.max(0, Math.min(MAX_BALANCE, Math.trunc(next))) };
}

const keyOf = (e: UniversalEvent) => `${e.platform}:${e.user!.id ?? e.user!.name}`;
const trim = <T>(list: T[], n: number) => list.slice(0, n);

/** Marks a request as sent in Fortnite. `at` becomes the time it was sent, so overlays can announce it. */
export function addFriend(s: Shop, who: ShopRequest, now = who.at): Shop {
  if (s.friends.some((f) => f.key === who.key))
    return { ...s, requests: s.requests.filter((r) => r.key !== who.key) };
  return {
    ...s,
    requests: s.requests.filter((r) => r.key !== who.key),
    friends: trim([{ ...who, at: now }, ...s.friends], MAX_FRIENDS),
  };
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
});

export type GiftResult =
  | { ok: true; shop: Shop; gift: ShopGift }
  | { ok: false; reason: 'not_friend' | 'no_item' | 'too_poor' | 'limit' };

const queuedTotal = (s: Shop) => s.queue.reduce((n, q) => n + q.price, 0);
const countFor = (s: Shop, toKey: string) =>
  s.gifts.filter((g) => g.toKey === toKey).length + s.queue.filter((q) => q.toKey === toKey).length;

const record = (friend: ShopFriend, item: ShopItem, now: number, by: ShopGift['by']): ShopGift => ({
  at: now,
  to: friend.name,
  epic: friend.epic,
  toKey: friend.key,
  item: item.name,
  price: item.price,
  source: friend.source,
  by,
});

/** The streamer gives one item straight away from the panel. Takes the price off the balance, or changes nothing. */
export function giveGift(s: Shop, toKey: string, itemIndex: number, now: number): GiftResult {
  const friend = s.friends.find((f) => f.key === toKey);
  if (!friend) return { ok: false, reason: 'not_friend' };
  const item = s.items[itemIndex];
  if (!item) return { ok: false, reason: 'no_item' };
  if (countFor(s, toKey) >= s.maxGiftsPerFriend) return { ok: false, reason: 'limit' };
  if (s.balance - queuedTotal(s) < item.price) return { ok: false, reason: 'too_poor' };
  const gift = record(friend, item, now, 'panel');
  return {
    ok: true,
    gift,
    shop: { ...s, balance: s.balance - item.price, gifts: trim([gift, ...s.gifts], MAX_GIFTS) },
  };
}

/** The streamer has sent a queued gift in Fortnite: take the price off the balance and log it. */
export function fulfilQueued(s: Shop, id: string, now: number): Shop {
  const q = s.queue.find((x) => x.id === id);
  if (!q || s.balance < q.price) return s;
  const gift: ShopGift = {
    at: now,
    to: q.to,
    epic: q.epic,
    toKey: q.toKey,
    item: q.item,
    price: q.price,
    source: q.source,
    by: 'chat',
  };
  return {
    ...s,
    balance: s.balance - q.price,
    queue: s.queue.filter((x) => x !== q),
    gifts: trim([gift, ...s.gifts], MAX_GIFTS),
  };
}
export const dropQueued = (s: Shop, id: string): Shop => ({
  ...s,
  queue: s.queue.filter((q) => q.id !== id),
});

/**
 * A Fortnite username as people type it after !friend. Brackets and an @ are dropped, because people copy the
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
        reply: say(`${name}, type !friend then your Fortnite username, like !friend MyName`),
      };
    if (s.friends.some((f) => f.key === key))
      return { shop: s, reply: say(`${name}, you are already on the friends list.`) };
    const taken = (x: { key: string; epic: string }) =>
      x.key !== key && x.epic.toLowerCase() === epic.toLowerCase();
    if (s.requests.some(taken) || s.friends.some(taken))
      return { shop: s, reply: say(`${name}, that username is already on the list.`) };
    const request: ShopRequest = { key, name, epic, platform: e.platform, source: e.source, at: now };
    if (s.autoAccept)
      return { shop: addFriend(s, request, now), reply: say(`${epic} is on the friends list. Try !gift 1`) };
    const had = s.requests.some((r) => r.key === key);
    return {
      shop: { ...s, requests: trim([request, ...s.requests.filter((r) => r.key !== key)], MAX_REQUESTS) },
      reply: say(
        had ? `${name}, your request now uses ${epic}.` : `${name}, friend request noted for ${epic}.`,
      ),
    };
  }
  if (cmd === '!gift') {
    const friend = s.friends.find((f) => f.key === key);
    if (!friend) return { shop: s, reply: say(`${name}, send !friend and your Fortnite username first.`) };
    const n = Number(rest.trim());
    const item = Number.isInteger(n) ? s.items[n - 1] : undefined;
    if (!item) return { shop: s, reply: say(`${name}, pick an item number from the shop, like !gift 1`) };
    if (s.queue.some((q) => q.toKey === key && q.item === item.name))
      return { shop: s, reply: say(`${name}, ${item.name} is already in the queue for you.`) };
    if (countFor(s, key) >= s.maxGiftsPerFriend)
      return { shop: s, reply: say(`${name} has reached the gift limit.`) };
    if (s.balance - queuedTotal(s) < item.price)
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
    return was ? { ...t, image: was.image, section: t.section || was.section } : t;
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

/**
 * Reads the answer of the unofficial community feed `https://fortnite-api.com/v2/shop` (not an Epic service)
 * into shop items. It only trusts values it can check, and returns null when the answer is not a shop.
 */
export function parseShopFeed(json: unknown): ShopItem[] | null {
  const entries = rec(rec(json).data).entries;
  if (!Array.isArray(entries)) return null;
  const out: ShopItem[] = [];
  const seen = new Set<string>();
  for (const raw of entries) {
    const entry = rec(raw);
    const first = rec(Array.isArray(entry.brItems) ? entry.brItems[0] : undefined);
    const bundle = rec(entry.bundle);
    const name = text(bundle.name, 60) || text(first.name, 60);
    const price = Number(entry.finalPrice);
    if (!name || !Number.isInteger(price) || price < 0 || price > 1_000_000) continue;
    const id = text(entry.offerId, 80) || name;
    if (seen.has(id)) continue;
    seen.add(id);
    const rarity =
      RARITY_FROM_FEED[text(rec(first.rarity).value, 20).toLowerCase()] ??
      (first.rarity ? 'series' : 'common');
    const images = rec(first.images);
    const material = rec(
      Array.isArray(rec(entry.newDisplayAsset).materialInstances)
        ? (rec(entry.newDisplayAsset).materialInstances as unknown[])[0]
        : undefined,
    );
    const parsed = shopItemSchema.safeParse({
      name,
      price,
      rarity,
      type: bundle.name ? 'Bundle' : text(rec(first.type).displayValue, 24),
      image:
        asImage(bundle.image) ||
        asImage(images.icon) ||
        asImage(images.smallIcon) ||
        asImage(rec(material.images).Background) ||
        '',
      section: text(rec(entry.layout).name, 30),
    });
    if (parsed.success) out.push(parsed.data);
    if (out.length >= MAX_ITEMS) break;
  }
  return out.length ? out : null;
}
