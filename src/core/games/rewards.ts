import { z } from 'zod';
import type { PointsLedger } from './points.ts';

export const rewardListSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(60),
      name: z.string().trim().min(1).max(60),
      cost: z.number().int().min(1).max(1_000_000),
      enabled: z.boolean(),
    }),
  )
  .max(50);
export type Reward = z.infer<typeof rewardListSchema>[number];

export const redemptionSchema = z.object({
  id: z.string(),
  at: z.number(),
  key: z.string(),
  name: z.string(),
  reward: z.string(),
  cost: z.number(),
  source: z.enum(['demo', 'live']),
  status: z.enum(['pending', 'done', 'refunded']),
});
export type Redemption = z.infer<typeof redemptionSchema>;

export const defaultRewards = (): Reward[] => [
  { id: 'song', name: 'Song request', cost: 200, enabled: true },
  { id: 'shout', name: 'Shout-out', cost: 100, enabled: true },
];

export type RedeemResult =
  | { ok: true; redemption: Redemption }
  | { ok: false; reason: 'unknown_viewer' | 'unknown_reward' | 'disabled' | 'not_enough' };

/** Spends the viewer's points and records a pending redemption. Nothing changes on failure. */
export function redeem(
  ledger: PointsLedger,
  reward: Reward | undefined,
  key: string,
  id: string,
  now: number,
): RedeemResult {
  const viewer = ledger.find(key);
  if (!viewer) return { ok: false, reason: 'unknown_viewer' };
  if (!reward) return { ok: false, reason: 'unknown_reward' };
  if (!reward.enabled) return { ok: false, reason: 'disabled' };
  if (!ledger.spend(key, reward.cost, `Redeemed ${reward.name}`, now))
    return { ok: false, reason: 'not_enough' };
  return {
    ok: true,
    redemption: {
      id,
      at: now,
      key,
      name: viewer.name,
      reward: reward.name,
      cost: reward.cost,
      source: viewer.source,
      status: 'pending',
    },
  };
}

/** Gives the points back once. Refunds never raise a viewer's level. */
export function refund(ledger: PointsLedger, list: Redemption[], id: string, now: number): Redemption[] {
  const r = list.find((x) => x.id === id);
  if (!r || r.status !== 'pending') return list;
  ledger.credit(r.key, r.name, r.source, r.cost, `Refund: ${r.reward}`, now, false);
  return list.map((x) => (x === r ? { ...x, status: 'refunded' as const } : x));
}
