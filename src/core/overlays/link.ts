/**
 * An overlay link carries the whole design in the part after the #, so it needs no account and no
 * server: the page that opens it draws the overlay and connects to the platform itself. The part
 * after # is never sent to any website. Links never carry passwords, tokens or webhook addresses.
 */
import { z } from 'zod';
import { overlaySchema } from './schema.ts';
import { ruleListSchema } from '../automations/schema.ts';
import { commandListSchema } from '../chat/commands.ts';
import { wheelSchema } from '../games/wheel.ts';
import { validChannel } from '../platforms/twitchIrc.ts';
import { validTikTok } from '../platforms/tiktok.ts';

export const LINK_MODES = ['demo', 'studio', 'twitch', 'helper'] as const;
export type LinkMode = (typeof LINK_MODES)[number];

const linkObject = z.object({
  v: z.literal(1),
  o: overlaySchema,
  mode: z.enum(LINK_MODES),
  /** Twitch channel (mode "twitch") or TikTok user name (mode "helper"). */
  channel: z.string().max(40).default(''),
  /** The rules, commands and wheel the overlay runs on its own (mode "twitch" and "demo"). */
  saved: z.object({ rules: ruleListSchema, commands: commandListSchema, wheel: wheelSchema }).optional(),
});
export const linkSchema = linkObject.superRefine((l, ctx) => {
  const ok =
    l.mode === 'twitch'
      ? l.channel === '' || validChannel(l.channel)
      : l.mode === 'helper'
        ? validTikTok(l.channel)
        : l.channel === '';
  if (!ok)
    ctx.addIssue({ code: 'custom', path: ['channel'], message: 'The channel does not fit this link type' });
});
export type OverlayLink = z.infer<typeof linkSchema>;

const toB64url = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x2000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const pipe = async (data: Uint8Array, stream: CompressionStream | DecompressionStream) => {
  const writer = stream.writable.getWriter();
  void writer.write(data as unknown as BufferSource).catch(() => {});
  void writer.close().catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
};

export async function encodeLink(link: OverlayLink): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(link));
  if (typeof CompressionStream === 'undefined') return `p.${toB64url(json)}`;
  return `z.${toB64url(await pipe(json, new CompressionStream('deflate-raw')))}`;
}

const MAX_DECODED = 8_000_000;
export async function decodeLink(hash: string): Promise<OverlayLink | null> {
  try {
    const m = /^#?([pz])\.([\w-]+)$/.exec(hash);
    if (!m) return null;
    const bytes = fromB64url(m[2]!);
    const raw = m[1] === 'p' ? bytes : await pipe(bytes, new DecompressionStream('deflate-raw'));
    if (raw.length > MAX_DECODED) return null;
    const parsed = linkSchema.safeParse(JSON.parse(new TextDecoder().decode(raw)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
