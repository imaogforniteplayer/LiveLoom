import { z } from 'zod';
import { universalEventSchema, type UniversalEvent } from '../events/schema.ts';

/** TikTok user names: 2 to 24 letters, numbers, underscores and periods, not ending in a period. */
export const cleanTikTok = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
export const validTikTok = (s: string) => /^[a-z0-9_.]{2,24}$/.test(s) && !s.endsWith('.');

/** Where LiveLoom Helper listens on the streamer's own computer. */
export const HELPER_PORT = 47321;
export const HELPER_URL = `ws://127.0.0.1:${HELPER_PORT}`;

export const helperStates = ['connecting', 'offline', 'live', 'ended', 'error', 'no_connector'] as const;
export const helperMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), version: z.string().max(20), connector: z.boolean() }),
  z.object({
    type: z.literal('status'),
    username: z.string().max(30),
    state: z.enum(helperStates),
    error: z.string().max(300).optional(),
  }),
  z.object({ type: z.literal('event'), username: z.string().max(30), event: z.unknown() }),
]);
export type HelperMessage = z.infer<typeof helperMessage>;

/**
 * Events from the helper come from software outside this page, so they are checked like any other input
 * and are always labelled TikTok and live, whatever the helper claims.
 */
export function acceptHelperEvent(raw: unknown): UniversalEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = universalEventSchema.safeParse({
    ...(raw as object),
    platform: 'tiktok',
    source: 'live',
    metadata: {},
  });
  return parsed.success ? parsed.data : null;
}
