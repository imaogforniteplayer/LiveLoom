import { z } from 'zod';
import type { UniversalEvent } from './events/schema.ts';

export const moderationSchema = z.object({
  enabled: z.boolean(),
  hideLinks: z.boolean(),
  blockedWords: z.array(z.string().trim().min(1).max(40)).max(200),
});
export type Moderation = z.infer<typeof moderationSchema>;
export const defaultModeration = (): Moderation => ({ enabled: false, hideLinks: true, blockedWords: [] });

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const compiled = new WeakMap<Moderation, RegExp | null>();
const wordsRegex = (m: Moderation) => {
  if (!compiled.has(m)) {
    const words = [...new Set(m.blockedWords.map((w) => w.normalize('NFKC').toLowerCase()))].filter(Boolean);
    // Whole words only, so a blocked word never breaks an innocent one that contains it.
    compiled.set(
      m,
      words.length
        ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words.map(escape).join('|')})(?![\\p{L}\\p{N}_])`, 'giu')
        : null,
    );
  }
  return compiled.get(m)!;
};
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/** Masks blocked words and links. Returns the same string when nothing needed hiding. */
export function clean(text: string, m: Moderation): { text: string; hidden: number } {
  if (!m.enabled) return { text, hidden: 0 };
  let hidden = 0;
  let out = text;
  const re = wordsRegex(m);
  if (re) out = out.replace(re, (w) => (hidden++, '*'.repeat(Math.min(w.length, 12))));
  if (m.hideLinks) out = out.replace(LINK, () => (hidden++, '[link]'));
  return { text: out, hidden };
}

/** Applies the rules to the parts of an event that viewers write. */
export function moderateEvent(e: UniversalEvent, m: Moderation): { event: UniversalEvent; hidden: number } {
  if (!m.enabled) return { event: e, hidden: 0 };
  let hidden = 0;
  const message = e.message === undefined ? undefined : clean(e.message, m);
  const name = e.user ? clean(e.user.name, m) : undefined;
  const gift = e.gift ? clean(e.gift.name, m) : undefined;
  hidden += (message?.hidden ?? 0) + (name?.hidden ?? 0) + (gift?.hidden ?? 0);
  if (!hidden) return { event: e, hidden: 0 };
  return {
    hidden,
    event: {
      ...e,
      ...(message ? { message: message.text } : {}),
      ...(e.user && name ? { user: { ...e.user, name: name.text } } : {}),
      ...(e.gift && gift ? { gift: { ...e.gift, name: gift.text } } : {}),
    },
  };
}
