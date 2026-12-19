import { useEffect, useRef } from 'react';
import { parseCosmetics, parseShopFeed, type Cosmetic, type ShopFeed } from '../core/games/shop.ts';
import { post, type Snapshot } from './lib.ts';

/**
 * An unofficial community feed of the current Fortnite item shop and its cosmetics catalogue, run by
 * fortnite-api.com. It is a third party, not Epic Games, and it can change or go away. The page asks for it
 * only when the person presses a button or turns on automatic updates, and it sends nothing about the person.
 * Data from https://fortnite-api.com
 */
export const FEED_SITE = 'https://fortnite-api.com';
export const SHOP_FEED_URL = `${FEED_SITE}/v2/shop`;
export const SEARCH_URL = `${FEED_SITE}/v2/cosmetics/br/search/all`;
const CACHE_KEY = 'liveloom.shopfeed.v1';

export type FeedResult =
  | { ok: true; feed: ShopFeed; cached: boolean; at: number }
  | { ok: false; error: string };

const readCache = (): { at: number; feed: ShopFeed } | null => {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as {
      at: number;
      feed: ShopFeed;
    } | null;
    return raw && Array.isArray(raw.feed?.items) && Number.isFinite(raw.at) ? raw : null;
  } catch {
    return null;
  }
};
const writeCache = (feed: ShopFeed, at: number) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at, feed }));
  } catch {
    /* A full or blocked store only means no saved copy. */
  }
};

/**
 * The current shop. A copy younger than `maxAgeMs` is reused so the service is not asked too often. When the
 * service cannot be reached, the last saved copy is used and the result says so.
 */
export async function fetchShopFeed(
  options: { get?: typeof fetch; maxAgeMs?: number; now?: number } = {},
): Promise<FeedResult> {
  const { get = fetch, maxAgeMs = 0, now = Date.now() } = options;
  const saved = readCache();
  if (saved && maxAgeMs > 0 && now - saved.at < maxAgeMs)
    return { ok: true, feed: saved.feed, cached: true, at: saved.at };
  const fallback = (error: string): FeedResult =>
    saved ? { ok: true, feed: saved.feed, cached: true, at: saved.at } : { ok: false, error };
  try {
    const res = await get(SHOP_FEED_URL, { signal: AbortSignal.timeout(10_000), credentials: 'omit' });
    if (!res.ok) return fallback(`The shop feed answered with an error (${res.status}).`);
    const feed = parseShopFeed(await res.json());
    if (!feed) return fallback('The shop feed answered, but its list did not look like an item shop.');
    writeCache(feed, now);
    return { ok: true, feed, cached: false, at: now };
  } catch {
    return fallback(
      'The shop feed could not be reached from this page. It may be down, or this browser may block it.',
    );
  }
}

/** Searches the cosmetics catalogue by name. */
export async function searchCosmetics(
  query: string,
  get: typeof fetch = fetch,
): Promise<{ ok: true; items: Cosmetic[] } | { ok: false; error: string }> {
  const name = query.trim().slice(0, 40);
  if (name.length < 2) return { ok: true, items: [] };
  try {
    const url = `${SEARCH_URL}?matchMethod=contains&name=${encodeURIComponent(name)}`;
    const res = await get(url, { signal: AbortSignal.timeout(10_000), credentials: 'omit' });
    if (res.status === 404) return { ok: true, items: [] };
    if (!res.ok) return { ok: false, error: `The catalogue answered with an error (${res.status}).` };
    const items = parseCosmetics(await res.json());
    return items
      ? { ok: true, items }
      : { ok: false, error: 'The catalogue answered, but not with a list of cosmetics.' };
  } catch {
    return { ok: false, error: 'The catalogue could not be reached from this page.' };
  }
}

/** Copies the current shop into the simulator on the person's schedule, only while the Studio is open. */
export function useShopFeed(state: Snapshot | null) {
  const auto = state?.shopAdmin?.feed.auto ?? false;
  const everyMin = state?.shopAdmin?.feed.everyMin ?? 30;
  const resetAt = state?.shopAdmin?.feed.resetAt ?? 0;
  const last = useRef(0);
  useEffect(() => {
    if (!auto) return;
    const run = async () => {
      last.current = Date.now();
      const r = await fetchShopFeed({ maxAgeMs: Math.max(60_000, everyMin * 30_000) });
      if (r.ok && !r.cached)
        await post('/api/games', {
          type: 'shop.items',
          items: r.feed.items,
          fromFeed: true,
          resetAt: r.feed.resetAt,
        });
    };
    const every = everyMin * 60_000;
    const wait = Math.max(0, every - (Date.now() - last.current));
    const first = setTimeout(() => void run(), last.current ? wait : 1500);
    const timer = setInterval(() => void run(), every);
    // The shop changes at a set time; look again just after it.
    const afterReset =
      resetAt > Date.now() ? setTimeout(() => void run(), resetAt - Date.now() + 45_000) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      if (afterReset) clearTimeout(afterReset);
    };
  }, [auto, everyMin, resetAt]);
}
