import type { UniversalEvent } from '../events/schema.ts';

export interface Subathon {
  source: 'demo' | 'live';
  /** Non-null while running. */
  endsAt: number | null;
  pausedMs: number;
  startMs: number;
  maxMs: number;
  secondsPer: { follow: number; subscription: number; gift: number };
}
export const newSubathon = (): Subathon => ({
  source: 'demo',
  endsAt: null,
  pausedMs: 600_000,
  startMs: 600_000,
  maxMs: 4 * 3_600_000,
  secondsPer: { follow: 5, subscription: 60, gift: 10 },
});

export const remaining = (s: Subathon, now: number) =>
  s.endsAt === null ? s.pausedMs : Math.max(0, s.endsAt - now);
export const start = (s: Subathon, now: number): Subathon =>
  s.endsAt !== null || s.pausedMs <= 0 ? s : { ...s, endsAt: now + s.pausedMs };
export const pause = (s: Subathon, now: number): Subathon =>
  s.endsAt === null ? s : { ...s, endsAt: null, pausedMs: remaining(s, now) };
export const reset = (s: Subathon): Subathon => ({ ...s, endsAt: null, pausedMs: s.startMs });

/** A timer that has reached zero stays finished until it is reset. */
export function addTime(s: Subathon, seconds: number, now: number): Subathon {
  const left = remaining(s, now);
  if (left <= 0) return s;
  const next = Math.min(s.maxMs, left + seconds * 1000);
  return s.endsAt === null ? { ...s, pausedMs: next } : { ...s, endsAt: now + next };
}

/** Events only add time while the timer is running. */
export function onEvent(s: Subathon, e: UniversalEvent, now: number): Subathon {
  if (s.endsAt === null || e.source !== s.source) return s;
  const per =
    e.type === 'follow' || e.type === 'subscription' || e.type === 'gift' ? s.secondsPer[e.type] : 0;
  const times = e.type === 'gift' ? (e.gift?.count ?? 1) : 1;
  return per ? addTime(s, per * times, now) : s;
}

export interface Likeathon {
  source: 'demo' | 'live';
  likes: number;
  milestones: { at: number; reward: string }[];
}
export const newLikeathon = (): Likeathon => ({
  source: 'demo',
  likes: 0,
  milestones: [
    { at: 100, reward: 'Shout-outs' },
    { at: 500, reward: 'Dance break' },
    { at: 1000, reward: 'Viewer picks the next game' },
  ],
});
export const onLikes = (l: Likeathon, e: UniversalEvent): Likeathon =>
  e.type === 'like' && e.source === l.source ? { ...l, likes: l.likes + (e.count ?? 1) } : l;
export function likeProgress(l: Likeathon) {
  const next = l.milestones.find((m) => m.at > l.likes) ?? null;
  const goal = next?.at ?? l.milestones.at(-1)?.at ?? 1;
  return { next, goal, fraction: Math.min(1, l.likes / goal) };
}
