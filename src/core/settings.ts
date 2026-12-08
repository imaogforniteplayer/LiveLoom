import { z } from 'zod';
import { CATEGORIES } from './library/catalog.ts';
import { gearListSchema, sampleGear } from './gear.ts';

const destinationSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  kind: z.enum(['discord', 'webhook']),
  name: z.string().trim().min(1).max(60),
  /** A secret: Discord and webhook addresses can act as passwords. Shown on screen as the host name only. */
  url: z.string().max(2000),
});
const tokensSchema = z.object({
  clientId: z.string(),
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.number(),
  scopes: z.array(z.string()),
  userId: z.string(),
  login: z.string(),
});
const uploadSchema = z.object({
  id: z.string().regex(/^up-[\w-]{1,40}$/),
  name: z.string().max(80),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string().max(30)).max(10),
  colors: z.tuple([z.string(), z.string()]),
  width: z.number(),
  height: z.number(),
  source: z.literal('upload'),
  license: z.string(),
  order: z.number(),
  ext: z.enum(['png', 'jpeg', 'gif', 'webp']),
});
export const settingsSchema = z.object({
  destinations: z.array(destinationSchema).max(20),
  obs: z
    .object({ host: z.string(), port: z.number().int(), password: z.string(), auto: z.boolean() })
    .nullable(),
  twitch: z.object({ clientId: z.string(), tokens: tokensSchema.nullable() }).nullable(),
  lock: z.object({ salt: z.string(), hash: z.string() }).nullable(),
  /** Secret part of the local incoming-webhook address. Empty until first needed. */
  hookToken: z.string().default(''),
  gear: gearListSchema,
  library: z.object({
    favourites: z.array(z.string().max(60)).max(500),
    collections: z
      .array(
        z.object({
          id: z.string().regex(/^[\w-]{1,40}$/),
          name: z.string().trim().min(1).max(60),
          items: z.array(z.string().max(60)).max(200),
        }),
      )
      .max(30),
    uploads: z.array(uploadSchema).max(100),
  }),
});
export type Settings = z.infer<typeof settingsSchema>;
export type Upload = z.infer<typeof uploadSchema>;
export const defaultSettings = (): Settings => ({
  destinations: [],
  obs: null,
  twitch: null,
  lock: null,
  hookToken: '',
  gear: sampleGear(),
  library: { favourites: [], collections: [], uploads: [] },
});
