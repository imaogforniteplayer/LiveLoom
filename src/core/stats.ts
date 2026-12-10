import type { UniversalEvent } from './events/schema.ts';

export interface Bucket {
  totals: {
    comments: number;
    likes: number;
    gifts: number;
    follows: number;
    shares: number;
    subscriptions: number;
  };
  viewers: Record<string, number>;
  peakViewers: Record<string, number>;
  recent: {
    follow?: string;
    subscription?: string;
    gift?: string;
    share?: string;
    like?: string;
    comment?: string;
  };
  gifters: Record<string, number>;
  /** Likes per viewer, for the top likers board. */
  likers: Record<string, number>;
  /** The newest gifts first, for the gift feed. */
  giftLog: { id: string; user: string; gift: string; count: number; amount?: number; unit?: string }[];
  chat: { id: string; user: string; platform: string; text: string }[];
  platforms: Record<string, number>;
  valueByUnit: Record<string, number>;
  startedAt: string | null;
}
export type Stats = { demo: Bucket; live: Bucket };

export const emptyBucket = (): Bucket => ({
  totals: { comments: 0, likes: 0, gifts: 0, follows: 0, shares: 0, subscriptions: 0 },
  viewers: {},
  peakViewers: {},
  recent: {},
  gifters: Object.create(null),
  likers: Object.create(null),
  giftLog: [],
  chat: [],
  platforms: {},
  valueByUnit: Object.create(null),
  startedAt: null,
});
export const emptyStats = (): Stats => ({ demo: emptyBucket(), live: emptyBucket() });

/** Demo and live numbers are kept apart. Viewer counts stay per platform. */
export function applyEvent(stats: Stats, e: UniversalEvent): void {
  const b = stats[e.source];
  b.startedAt ??= e.timestamp;
  b.platforms[e.platform] = (b.platforms[e.platform] ?? 0) + 1;
  const name = e.user?.name;
  if (e.type === 'comment') {
    b.totals.comments++;
    if (name) b.recent.comment = name;
    b.chat.push({ id: e.id, user: name ?? 'Viewer', platform: e.platform, text: e.message ?? '' });
    if (b.chat.length > 30) b.chat.shift();
  } else if (e.type === 'like') {
    const n = e.count ?? 1;
    b.totals.likes += n;
    if (name) {
      b.recent.like = name;
      b.likers[name] = (b.likers[name] ?? 0) + n;
    }
  } else if (e.type === 'share') {
    b.totals.shares++;
    if (name) b.recent.share = name;
  } else if (e.type === 'follow') {
    b.totals.follows++;
    b.recent.follow = name;
  } else if (e.type === 'subscription') {
    b.totals.subscriptions++;
    b.recent.subscription = name;
  } else if (e.type === 'gift') {
    const n = e.gift?.count ?? 1;
    b.totals.gifts += n;
    b.recent.gift = name;
    if (name) b.gifters[name] = (b.gifters[name] ?? 0) + n;
    b.giftLog.unshift({
      id: e.id,
      user: name ?? 'Viewer',
      gift: e.gift?.name ?? 'a gift',
      count: n,
      ...(e.value ? { amount: e.value.amount, unit: e.value.unit } : {}),
    });
    if (b.giftLog.length > 20) b.giftLog.pop();
    if (e.value) b.valueByUnit[e.value.unit] = (b.valueByUnit[e.value.unit] ?? 0) + e.value.amount;
  } else if (e.type === 'viewer_count' && e.count !== undefined) {
    b.viewers[e.platform] = e.count;
    b.peakViewers[e.platform] = Math.max(e.count, b.peakViewers[e.platform] ?? 0);
  }
}

export const topGifters = (b: Bucket, limit = 5) =>
  Object.entries(b.gifters)
    .sort((a, z) => z[1] - a[1])
    .slice(0, limit);
export const topLikers = (b: Bucket, limit = 5) =>
  Object.entries(b.likers)
    .sort((a, z) => z[1] - a[1])
    .slice(0, limit);
