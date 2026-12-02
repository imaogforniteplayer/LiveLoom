import { z } from 'zod';
import type { UniversalEvent } from '../events/schema.ts';

export const METRICS = ['likes', 'gifts', 'follows', 'subscriptions', 'comments', 'shares'] as const;
export const challengeInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  metric: z.enum(METRICS),
  target: z.number().int().min(1).max(1_000_000_000),
  /** 0 means no time limit. */
  durationSec: z.number().int().min(0).max(86_400),
  reward: z.string().trim().max(120),
  source: z.enum(['demo', 'live']),
});
export const challengeSchema = challengeInputSchema.extend({
  id: z.string().min(1).max(60),
  progress: z.number().int().min(0),
  status: z.enum(['active', 'won', 'expired']),
  startedAt: z.number(),
  endsAt: z.number().nullable(),
});
export type Challenge = z.infer<typeof challengeSchema>;
export type ChallengeInput = z.infer<typeof challengeInputSchema>;
const KEEP = 20;

export function createChallenge(
  list: Challenge[],
  input: ChallengeInput,
  id: string,
  now: number,
): Challenge[] {
  const c: Challenge = {
    ...input,
    id,
    progress: 0,
    status: 'active',
    startedAt: now,
    endsAt: input.durationSec ? now + input.durationSec * 1000 : null,
  };
  return [c, ...list].slice(0, KEEP);
}

const amount = (metric: Challenge['metric'], e: UniversalEvent): number => {
  switch (metric) {
    case 'likes':
      return e.type === 'like' ? (e.count ?? 1) : 0;
    case 'gifts':
      return e.type === 'gift' ? (e.gift?.count ?? 1) : 0;
    case 'follows':
      return e.type === 'follow' ? 1 : 0;
    case 'subscriptions':
      return e.type === 'subscription' ? 1 : 0;
    case 'comments':
      return e.type === 'comment' ? 1 : 0;
    case 'shares':
      return e.type === 'share' ? 1 : 0;
  }
};

/** Only events from the challenge's own source count. Returns the new list and which challenges were just won. */
export function applyEvent(list: Challenge[], e: UniversalEvent, now: number) {
  const won: Challenge[] = [];
  const next = list.map((c) => {
    if (c.status !== 'active' || c.source !== e.source) return c;
    if (c.endsAt !== null && now >= c.endsAt) return { ...c, status: 'expired' as const };
    const progress = Math.min(c.target, c.progress + amount(c.metric, e));
    if (progress === c.progress) return c;
    const updated = { ...c, progress, status: progress >= c.target ? ('won' as const) : c.status };
    if (updated.status === 'won') won.push(updated);
    return updated;
  });
  return { list: next, won };
}

export const expire = (list: Challenge[], now: number): Challenge[] =>
  list.some((c) => c.status === 'active' && c.endsAt !== null && now >= c.endsAt)
    ? list.map((c) =>
        c.status === 'active' && c.endsAt !== null && now >= c.endsAt
          ? { ...c, status: 'expired' as const }
          : c,
      )
    : list;
