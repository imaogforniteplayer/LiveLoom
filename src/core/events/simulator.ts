import type { EventType, PlatformId, UniversalEventInput } from './schema.ts';

export type Rng = () => number;
export interface DemoOptions {
  type?: EventType;
  platform?: PlatformId;
  user?: string;
  message?: string;
  giftName?: string;
  giftCount?: number;
  amount?: number;
  count?: number;
}

const USERS = [
  'demo_ava',
  'demo_kai',
  'demo_mika',
  'demo_theo',
  'demo_zuri',
  'demo_noor',
  'demo_finn',
  'demo_remy',
];
const COMMENTS = [
  'hello from the demo!',
  '!enter',
  'this overlay looks great',
  '!points',
  'what game is next?',
  '!discord',
  '1',
  '2',
  '!red',
  '!blue',
  '!friend DemoPlayer',
  '!gift 1',
];
const GIFTS = [
  { name: 'Demo Spark', value: 1 },
  { name: 'Demo Comet', value: 25 },
  { name: 'Demo Nova', value: 100 },
];
const RANDOM_TYPES: EventType[] = [
  'comment',
  'comment',
  'comment',
  'like',
  'like',
  'gift',
  'follow',
  'share',
  'subscription',
  'viewer_join',
  'viewer_count',
];
const PLATFORMS: PlatformId[] = ['tiktok', 'twitch', 'youtube', 'kick'];

let sequence = 0;
const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)] as T;

/** Builds a clearly labelled demo event. It goes through the same engine as live events. */
export function demoEvent(
  options: DemoOptions = {},
  rng: Rng = Math.random,
  now = new Date(),
): UniversalEventInput {
  const type = options.type ?? pick(RANDOM_TYPES, rng);
  const event: UniversalEventInput = {
    id: `demo-${now.getTime()}-${++sequence}-${Math.floor(rng() * 1e9)}`,
    platform: options.platform ?? pick(PLATFORMS, rng),
    type,
    source: 'demo',
    timestamp: now.toISOString(),
    metadata: {},
  };
  if (type !== 'viewer_count') {
    const name = options.user || pick(USERS, rng);
    event.user = { id: name, name };
  }
  if (type === 'comment') event.message = options.message || pick(COMMENTS, rng);
  if (type === 'custom') event.message = options.message || 'Demo custom event';
  if (type === 'gift') {
    const gift = GIFTS.find((g) => g.name === options.giftName) ?? pick(GIFTS, rng);
    const n = options.giftCount ?? 1 + Math.floor(rng() * 3);
    event.gift = { name: options.giftName || gift.name, count: n };
    event.value = { amount: options.amount ?? gift.value * n, unit: 'demo-coins' };
  }
  if (type === 'like') event.count = options.count ?? 1 + Math.floor(rng() * 25);
  if (type === 'viewer_count') event.count = options.count ?? 10 + Math.floor(rng() * 90);
  if (type === 'raid') event.count = options.count ?? 5 + Math.floor(rng() * 50);
  return event;
}
