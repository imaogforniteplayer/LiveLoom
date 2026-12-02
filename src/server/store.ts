import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { defaultSaved, type Saved } from '../core/runtime.ts';
import { overlaySchema, type StoredOverlay } from '../core/overlays/schema.ts';
import { fromTemplate } from '../core/overlays/templates.ts';
import { ruleListSchema } from '../core/automations/schema.ts';
import { commandListSchema } from '../core/chat/commands.ts';
import { wheelSchema } from '../core/games/wheel.ts';
import { CATEGORIES } from '../core/library/catalog.ts';
import { gearListSchema, sampleGear } from '../core/gear.ts';

const destinationSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  kind: z.enum(['discord', 'webhook']),
  name: z.string().trim().min(1).max(60),
  /** A secret: Discord and webhook addresses can act as passwords. Never sent to the browser. */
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

export interface Data {
  version: 1;
  saved: Saved;
  overlays: StoredOverlay[];
  /** Connections, secrets, gear and library choices. Lives only in this machine's data folder. */
  settings: Settings;
}
export const newToken = () => randomBytes(24).toString('base64url');

const storedOverlay = overlaySchema.extend({ token: z.string().min(20) });
const dataSchema = z.object({
  version: z.literal(1),
  saved: z.object({ rules: ruleListSchema, commands: commandListSchema, wheel: wheelSchema }).passthrough(),
  overlays: z.array(storedOverlay),
  settings: settingsSchema.optional(),
});

const initial = (): Data => ({
  version: 1,
  saved: defaultSaved(),
  overlays: [{ ...fromTemplate('alerts', 'starter', Date.now()), token: newToken() }],
  settings: defaultSettings(),
});

/** Single-user local storage: one JSON file, written atomically. Supabase replaces this later. */
export class Store {
  private readonly file: string;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = join(dir, 'state.json');
  }
  load(): Data {
    let text: string;
    try {
      text = readFileSync(this.file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return initial();
      throw err;
    }
    try {
      const raw = JSON.parse(text);
      dataSchema.parse(raw);
      return {
        ...raw,
        saved: { ...defaultSaved(), ...raw.saved },
        settings: { ...defaultSettings(), ...raw.settings },
      };
    } catch {
      // Keep the unreadable file for recovery rather than overwriting the user's work.
      const backup = `${this.file}.corrupt-${Date.now()}`;
      renameSync(this.file, backup);
      console.warn(`Saved data could not be read. It was moved to ${backup} and defaults were loaded.`);
      return initial();
    }
  }
  write(data: Data) {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    renameSync(tmp, this.file);
  }
}
