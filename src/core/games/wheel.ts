import { z } from 'zod';

export const wheelSchema = z.object({
  segments: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        weight: z.number().int().min(1).max(1000),
        color: z.string().regex(/^#[0-9a-f]{6}$/i),
      }),
    )
    .min(2)
    .max(24),
});
export type Wheel = z.infer<typeof wheelSchema>;
/** Returns an integer in [0, max). The server passes a cryptographic one. */
export type RandomInt = (max: number) => number;
export interface Spin {
  index: number;
  label: string;
  at: number;
  /** Degrees clockwise that land the pointer (at the top) in the winning slice. */ angle: number;
}

export function spin(wheel: Wheel, randomInt: RandomInt, now: number): Spin {
  const total = wheel.segments.reduce((n, s) => n + s.weight, 0);
  let roll = randomInt(total);
  let start = 0;
  for (let index = 0; index < wheel.segments.length; index++) {
    const s = wheel.segments[index]!;
    if (roll < s.weight) {
      const middle = ((start + s.weight / 2) / total) * 360;
      return { index, label: s.label, at: now, angle: 360 * 5 + (360 - middle) };
    }
    roll -= s.weight;
    start += s.weight;
  }
  throw new Error('random source out of range');
}
