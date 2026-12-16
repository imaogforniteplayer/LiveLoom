import { useEffect, useRef } from 'react';
import { parseShopFeed, type ShopItem } from '../core/games/shop.ts';
import { post, type Snapshot } from './lib.ts';

/**
 * An unofficial community feed of the current Fortnite item shop. It is run by a third party, not by Epic
 * Games, and it can change or go away. The page asks for it only when the person presses the button or
 * turns on automatic updates, and it sends nothing about the person.
 */
export const SHOP_FEED_URL = 'https://fortnite-api.com/v2/shop';
export const FEED_EVERY_MS = 30 * 60_000;

export async function fetchShopFeed(
  get: typeof fetch = fetch,
): Promise<{ ok: true; items: ShopItem[] } | { ok: false; error: string }> {
  try {
    const res = await get(SHOP_FEED_URL, { signal: AbortSignal.timeout(10_000), credentials: 'omit' });
    if (!res.ok) return { ok: false, error: `The shop feed answered with an error (${res.status}).` };
    const items = parseShopFeed(await res.json());
    return items
      ? { ok: true, items }
      : { ok: false, error: 'The shop feed answered, but its list did not look like an item shop.' };
  } catch {
    return {
      ok: false,
      error:
        'The shop feed could not be reached from this page. It may be down, or this browser may block it.',
    };
  }
}

/** Copies the feed into the shop on the person's schedule, only while the Studio is open. */
export function useShopFeed(state: Snapshot | null) {
  const auto = state?.shopAdmin?.feed.auto ?? false;
  const last = useRef(0);
  useEffect(() => {
    if (!auto) return;
    const run = async () => {
      last.current = Date.now();
      const r = await fetchShopFeed();
      if (r.ok) await post('/api/games', { type: 'shop.items', items: r.items, fromFeed: true });
    };
    const wait = Math.max(0, FEED_EVERY_MS - (Date.now() - last.current));
    const first = setTimeout(() => void run(), last.current ? wait : 1500);
    const timer = setInterval(() => void run(), FEED_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [auto]);
}
