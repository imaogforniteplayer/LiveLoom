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

export { settingsSchema, defaultSettings, type Settings, type Upload } from '../core/settings.ts';
import { settingsSchema, defaultSettings } from '../core/settings.ts';
import type { Settings } from '../core/settings.ts';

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
