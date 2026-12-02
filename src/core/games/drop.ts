import { z } from 'zod';
import type { RandomInt } from './wheel.ts';

export const dropSchema = z.object({
  open: z.boolean(),
  keyword: z.string().trim().min(1).max(30),
  source: z.enum(['demo', 'live']),
  /** Seconds a viewer must wait between their own drops. */
  cooldownSec: z.number().int().min(0).max(3600),
  rewards: z
    .array(
      z.object({ points: z.number().int().min(1).max(10_000), weight: z.number().int().min(1).max(1000) }),
    )
    .min(1)
    .max(10),
  recent: z
    .array(
      z.object({
        id: z.string(),
        user: z.string(),
        points: z.number(),
        at: z.number(),
        source: z.enum(['demo', 'live']),
      }),
    )
    .max(20),
});
export type Drop = z.infer<typeof dropSchema>;
export const newDrop = (): Drop => ({
  open: false,
  keyword: '!drop',
  source: 'demo',
  cooldownSec: 60,
  rewards: [
    { points: 5, weight: 60 },
    { points: 20, weight: 30 },
    { points: 100, weight: 9 },
    { points: 500, weight: 1 },
  ],
  recent: [],
});

export function rollReward(rewards: Drop['rewards'], randomInt: RandomInt): number {
  const total = rewards.reduce((n, r) => n + r.weight, 0);
  let roll = randomInt(total);
  for (const r of rewards) {
    if (roll < r.weight) return r.points;
    roll -= r.weight;
  }
  throw new Error('random source out of range');
}
