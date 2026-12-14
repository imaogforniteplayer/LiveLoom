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
  /** Newest first, one entry per viewer, for "latest followers" style lists. */
  recentLog: Record<string, string[]>;
  /** Newest first, for the event log. Chat and viewer counts are left out. */
  activity: { id: string; type: string; user: string; text: string }[];
  /** When events arrived (ms), newest last, for the hype meter. */
  pulse: number[];
  /** The biggest single gift (by value when there is one, else by count) and the biggest single combo. */
  topGift?: { user: string; gift: string; count: number; amount?: number; unit?: string };
  topStreak?: { user: string; gift: string; count: number };
  /** Chat votes: how many viewers' latest first word is each word, and which word each viewer last said. */
  words: Record<string, number>;
  said: Record<string, string>;
  platforms: Record<string, number>;
  valueByUnit: Record<string, number>;
  startedAt: string | null;
}
export type Stats = { demo: Bucket; live: Bucket };

const LOGGED = ['follow', 'subscription', 'gift', 'share', 'like', 'comment'] as const;
const sayEvent = (e: UniversalEvent, n: number) =>
  e.type === 'follow'
    ? 'followed'
    : e.type === 'subscription'
      ? 'subscribed'
      : e.type === 'share'
        ? 'shared the stream'
        : e.type === 'gift'
          ? `sent ${e.gift?.name ?? 'a gift'} x${n}`
          : e.type === 'like'
            ? `liked x${n}`
            : e.type === 'raid'
              ? `raided with ${e.count ?? 0}`
              : 'did something';

const MAX_WORDS = 300;
const MAX_VIEWERS = 5000;
/** The first word of a chat message as a vote: "!red", "1", "pizza". Anything longer or odder is not a vote. */
export function voteKey(text: string): string | null {
  const w = text.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? '';
  return /^[!#]?[\p{L}\p{N}_-]{1,15}$/u.test(w) ? w : null;
}

export const emptyBucket = (): Bucket => ({
  totals: { comments: 0, likes: 0, gifts: 0, follows: 0, shares: 0, subscriptions: 0 },
  viewers: {},
  peakViewers: {},
  recent: {},
  gifters: Object.create(null),
  likers: Object.create(null),
  giftLog: [],
  chat: [],
  recentLog: Object.create(null),
  activity: [],
  pulse: [],
  words: Object.create(null),
  said: Object.create(null),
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
  if (e.type !== 'viewer_count' && e.type !== 'viewer_join') {
    const at = Date.parse(e.timestamp);
    b.pulse.push(Number.isFinite(at) ? at : Date.now());
    if (b.pulse.length > 300) b.pulse.shift();
  }
  if (name && (LOGGED as readonly string[]).includes(e.type)) {
    const list = (b.recentLog[e.type] ??= []);
    const at = list.indexOf(name);
    if (at >= 0) list.splice(at, 1);
    list.unshift(name);
    if (list.length > 10) list.pop();
  }
  if (
    name &&
    e.type !== 'comment' &&
    ['follow', 'subscription', 'gift', 'share', 'like', 'raid'].includes(e.type)
  ) {
    b.activity.unshift({
      id: e.id,
      type: e.type,
      user: name,
      text: sayEvent(e, e.type === 'gift' ? (e.gift?.count ?? 1) : (e.count ?? 1)),
    });
    if (b.activity.length > 30) b.activity.pop();
  }
  if (e.type === 'comment') {
    b.totals.comments++;
    if (name) b.recent.comment = name;
    b.chat.push({ id: e.id, user: name ?? 'Viewer', platform: e.platform, text: e.message ?? '' });
    if (b.chat.length > 30) b.chat.shift();
    const key = voteKey(e.message ?? '');
    if (name && key) {
      const before = Object.hasOwn(b.said, name) ? b.said[name]! : null;
      const known = Object.hasOwn(b.words, key);
      // The latest word counts: a viewer who changes their vote moves it. Memory stays bounded.
      if (
        (before !== null || Object.keys(b.said).length < MAX_VIEWERS) &&
        (known || Object.keys(b.words).length < MAX_WORDS)
      ) {
        if (before !== null && before !== key && Object.hasOwn(b.words, before)) {
          b.words[before] = Math.max(0, b.words[before]! - 1);
          if (b.words[before] === 0) delete b.words[before];
        }
        if (before !== key) b.words[key] = (b.words[key] ?? 0) + 1;
        b.said[name] = key;
      }
    }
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
    const worth = e.value?.amount ?? n;
    const best = b.topGift ? (b.topGift.amount ?? b.topGift.count) : -1;
    if (worth > best)
      b.topGift = {
        user: name ?? 'Viewer',
        gift: e.gift?.name ?? 'a gift',
        count: n,
        ...(e.value ? { amount: e.value.amount, unit: e.value.unit } : {}),
      };
    if (n > (b.topStreak?.count ?? 0))
      b.topStreak = { user: name ?? 'Viewer', gift: e.gift?.name ?? 'a gift', count: n };
    if (e.value) b.valueByUnit[e.value.unit] = (b.valueByUnit[e.value.unit] ?? 0) + e.value.amount;
  } else if (e.type === 'viewer_count' && e.count !== undefined) {
    b.viewers[e.platform] = e.count;
    b.peakViewers[e.platform] = Math.max(e.count, b.peakViewers[e.platform] ?? 0);
  }
}

/** Events in the last minute, as a share of a busy minute. Never below 0 or above 1. */
export const hype = (b: Bucket, now: number, busy = 40) =>
  Math.min(1, b.pulse.filter((t) => now - t <= 60_000).length / busy);

export const topGifters = (b: Bucket, limit = 5) =>
  Object.entries(b.gifters)
    .sort((a, z) => z[1] - a[1])
    .slice(0, limit);
export const topLikers = (b: Bucket, limit = 5) =>
  Object.entries(b.likers)
    .sort((a, z) => z[1] - a[1])
    .slice(0, limit);
