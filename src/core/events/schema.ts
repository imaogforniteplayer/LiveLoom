import { z } from 'zod';

export const PLATFORM_IDS = [
  'tiktok',
  'twitch',
  'youtube',
  'kick',
  'instagram',
  'facebook',
  'x',
  'linkedin',
  'custom',
] as const;
export const EVENT_TYPES = [
  'comment',
  'gift',
  'like',
  'follow',
  'share',
  'subscription',
  'viewer_join',
  'viewer_count',
  'raid',
  'custom',
] as const;

export const platformSchema = z.enum(PLATFORM_IDS);
export const eventTypeSchema = z.enum(EVENT_TYPES);
export type PlatformId = z.infer<typeof platformSchema>;
export type EventType = z.infer<typeof eventTypeSchema>;

const httpsUrl = z
  .string()
  .max(2048)
  .url()
  .refine((u) => u.startsWith('https://'), 'must be https');
const count = z.number().int().min(0).max(100_000_000);

/** The one event shape every overlay, game, automation and statistic consumes. */
export const universalEventSchema = z.object({
  id: z.string().min(1).max(200),
  platform: platformSchema,
  type: eventTypeSchema,
  /** `demo` events are simulated. `live` events come from a platform adapter. */
  source: z.enum(['demo', 'live']),
  timestamp: z.string().datetime({ offset: true }),
  user: z
    .object({
      id: z.string().max(200).optional(),
      name: z.string().min(1).max(100),
      avatarUrl: httpsUrl.optional(),
    })
    .optional(),
  message: z.string().max(2000).optional(),
  /** Units are platform specific and are never added together across units. */
  value: z
    .object({ amount: z.number().min(0).max(1_000_000_000), unit: z.string().min(1).max(20) })
    .optional(),
  gift: z
    .object({ id: z.string().max(200).optional(), name: z.string().min(1).max(100), count: count.min(1) })
    .optional(),
  /** Likes in this batch, viewers now, or raid size. */
  count: count.optional(),
  metadata: z.record(z.union([z.string().max(500), z.number(), z.boolean()])).default({}),
});
export type UniversalEvent = z.infer<typeof universalEventSchema>;
export type UniversalEventInput = z.input<typeof universalEventSchema>;
