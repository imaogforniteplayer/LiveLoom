import { z } from 'zod';
import type { UniversalEvent } from '../events/schema.ts';
import { render } from '../automations/engine.ts';

export const commandListSchema = z
  .array(
    z.object({
      command: z.string().regex(/^![\w-]{1,30}$/, 'looks like !word'),
      response: z.string().min(1).max(300),
      cooldownSec: z.number().min(0).max(3600),
      enabled: z.boolean(),
    }),
  )
  .max(100);
export type Command = z.infer<typeof commandListSchema>[number];
export interface Reply {
  at: number;
  command: string;
  user: string;
  platform: string;
  source: 'demo' | 'live';
  text: string;
}

export class CommandBot {
  private last = new Map<string, number>();
  constructor(public commands: Command[] = []) {}
  handle(e: UniversalEvent, now: number): Reply | null {
    if (e.type !== 'comment' || !e.message || !e.user) return null;
    const word = e.message.trim().split(/\s+/)[0]!.toLowerCase();
    const c = this.commands.find((x) => x.enabled && x.command.toLowerCase() === word);
    if (!c) return null;
    const key = `${e.source}:${word}`;
    if (now - (this.last.get(key) ?? -Infinity) < c.cooldownSec * 1000) return null;
    this.last.set(key, now);
    return {
      at: now,
      command: c.command,
      user: e.user.name,
      platform: e.platform,
      source: e.source,
      text: render(c.response, e),
    };
  }
}
