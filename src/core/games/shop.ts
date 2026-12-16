import { z } from 'zod';
import type { UniversalEvent } from '../events/schema.ts';

/**
 * A pretend item shop for a stream. Nothing here talks to Fortnite or Epic Games: the balance is a number
 * the streamer sets, "friends" are viewers the streamer accepts, and a "gift" is a line in a log. Items
 * are typed in by hand or copied from an unofficial community feed (see parseShopFeed).
 */
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'series'] as const;
export type Rarity = (typeof RARITIES)[number];
export const MAX_ITEMS = 60;
const MAX_REQUESTS = 50;
const MAX_FRIENDS = 500;
const MAX_GIFTS = 50;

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
  name: string;
  platform: string;
  source: 'demo' | 'live';
  at: number;
}
export interface ShopFriend {
  key: string;
  name: string;
  platform: string;
  source: 'demo' | 'live';
  at: number;
}
export interface ShopGift {
  at: number;
  to: string;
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
  feed: { auto: false, at: 0 },
});

/** What an overlay may show of the shop. Carries names only, never viewer ids. */
export interface ShopView {
  currency: string;
  balance: number;
  items: ShopItem[];
  open: boolean;
  source: 'demo' | 'live';
  requests: string[];
  requestCount: number;
  friendCount: number;
  gifts: { to: string; item: string; at: number }[];
  feedAt: number;
}
export const shopView = (s: Shop): ShopView => ({
  currency: s.currency,
  balance: s.balance,
  items: s.items,
  open: s.open,
  source: s.source,
  requests: s.requests.slice(0, 12).map((r) => r.name),
  requestCount: s.requests.length,
  friendCount: s.friends.length,
  gifts: s.gifts.slice(0, 8).map((g) => ({ to: g.to, item: g.item, at: g.at })),
  feedAt: s.feed.at,
});

// ---- the wallet and the lists --------------------------------------------------------------

export const MAX_BALANCE = 1_000_000_000;
export function changeBalance(s: Shop, mode: 'add' | 'remove' | 'set', amount: number): Shop {
  const next = mode === 'add' ? s.balance + amount : mode === 'remove' ? s.balance - amount : amount;
  return { ...s, balance: Math.max(0, Math.min(MAX_BALANCE, Math.trunc(next))) };
}

const keyOf = (e: UniversalEvent) => `${e.platform}:${e.user!.id ?? e.user!.name}`;
const trim = <T>(list: T[], n: number) => list.slice(0, n);

export function addFriend(s: Shop, who: ShopRequest): Shop {
  if (s.friends.some((f) => f.key === who.key))
    return { ...s, requests: s.requests.filter((r) => r.key !== who.key) };
  return {
    ...s,
    requests: s.requests.filter((r) => r.key !== who.key),
    friends: trim([{ ...who }, ...s.friends], MAX_FRIENDS),
  };
}
export const acceptRequest = (s: Shop, key: string): Shop => {
  const r = s.requests.find((x) => x.key === key);
  return r ? addFriend(s, r) : s;
};
export const declineRequest = (s: Shop, key: string): Shop => ({
  ...s,
  requests: s.requests.filter((r) => r.key !== key),
});
export const acceptAll = (s: Shop): Shop => s.requests.reduce((acc, r) => addFriend(acc, r), s);
export const removeFriend = (s: Shop, key: string): Shop => ({
  ...s,
  friends: s.friends.filter((f) => f.key !== key),
});

export type GiftResult =
  | { ok: true; shop: Shop; gift: ShopGift }
  | { ok: false; reason: 'not_friend' | 'no_item' | 'too_poor' | 'limit' };

/** Gives one item to a friend. Takes the price off the balance, or changes nothing. */
export function giveGift(
  s: Shop,
  toKey: string,
  itemIndex: number,
  by: 'chat' | 'panel',
  now: number,
): GiftResult {
  const friend = s.friends.find((f) => f.key === toKey);
  if (!friend) return { ok: false, reason: 'not_friend' };
  const item = s.items[itemIndex];
  if (!item) return { ok: false, reason: 'no_item' };
  if (s.gifts.filter((g) => g.toKey === toKey).length >= s.maxGiftsPerFriend)
    return { ok: false, reason: 'limit' };
  if (s.balance < item.price) return { ok: false, reason: 'too_poor' };
  const gift: ShopGift = {
    at: now,
    to: friend.name,
    toKey,
    item: item.name,
    price: item.price,
    source: friend.source,
    by,
  };
  return {
    ok: true,
    gift,
    shop: { ...s, balance: s.balance - item.price, gifts: trim([gift, ...s.gifts], MAX_GIFTS) },
  };
}

/**
 * !friend and !gift from chat. Only comments from the shop's own source count, so demo viewers can never
 * take a live balance. Returns the new shop and, if chat should be told something, the reply text.
 */
export function onShopComment(
  s: Shop,
  e: UniversalEvent,
  now: number,
): { shop: Shop; reply?: { command: string; text: string } } {
  if (!s.open || e.source !== s.source || e.type !== 'comment' || !e.user || !e.message) return { shop: s };
  const [word, arg] = e.message.trim().split(/\s+/);
  const cmd = word?.toLowerCase();
  const key = keyOf(e);
  const name = e.user.name;
  if (cmd === '!friend') {
    if (s.friends.some((f) => f.key === key))
      return { shop: s, reply: { command: cmd, text: `${name}, you are already friends.` } };
    if (s.requests.some((r) => r.key === key)) return { shop: s };
    const request: ShopRequest = { key, name, platform: e.platform, source: e.source, at: now };
    if (s.autoAccept)
      return {
        shop: addFriend(s, request),
        reply: { command: cmd, text: `${name} is now a friend. Try !gift 1` },
      };
    return {
      shop: { ...s, requests: trim([request, ...s.requests], MAX_REQUESTS) },
      reply: { command: cmd, text: `${name} sent a friend request.` },
    };
  }
  if (cmd === '!gift') {
    const n = Number(arg);
    const index = Number.isInteger(n) ? n - 1 : -1;
    const r = giveGift(s, key, index, 'chat', now);
    if (r.ok) return { shop: r.shop, reply: { command: cmd, text: `${name} was gifted ${r.gift.item}!` } };
    const text = {
      not_friend: `${name}, send !friend and wait to be accepted first.`,
      no_item: `${name}, pick an item number from the shop, like !gift 1`,
      too_poor: 'The shop does not have enough balance for that item.',
      limit: `${name} has reached the gift limit.`,
    }[r.reason];
    return { shop: s, reply: { command: cmd, text } };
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
