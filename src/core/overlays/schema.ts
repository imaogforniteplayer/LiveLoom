import { z } from 'zod';
import { checkCss } from './css.ts';

export const ELEMENT_KINDS = [
  'text',
  'shape',
  'image',
  'video',
  'counter',
  'goal',
  'recent',
  'leaderboard',
  'chat',
  'ticker',
  'alert',
  'countdown',
  'subathon',
  'likeathon',
  'wheel',
  'giftfeed',
  'giftcounter',
  'viewers',
  'coinjar',
  'fireworks',
  'frame',
  'emojirain',
  'topgift',
  'topstreak',
  'podium',
  'ring',
  'battle',
  'auction',
  'throne',
  'poll',
  'bossbar',
  'socials',
  'lastlist',
  'eventlog',
  'stopwatch',
  'clock',
  'metrics',
  'hype',
  'quiz',
  'plinko',
  'giveaway',
  'scene',
  'nowplaying',
  'scoreboard',
  'spotlight',
  'itemshop',
  'friendreq',
  'giftqueue',
  'vbucks',
  'giftanim',
  'recentgifts',
  'viewerpick',
] as const;
export const FONTS = ['System', 'Rounded', 'Serif', 'Mono', 'Display'] as const;
export const ANIMATIONS = ['none', 'fade', 'pop', 'slide', 'bounce', 'zoom', 'glow'] as const;
export const ALIGNS = ['left', 'center', 'right'] as const;
export const TRANSFORMS = ['none', 'uppercase', 'capitalize'] as const;
const color = z.string().regex(/^(transparent|#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?)$/);
const n = (min: number, max: number) => z.number().finite().min(min).max(max);

export const elementSchema = z.object({
  id: z.string().min(1).max(60),
  kind: z.enum(ELEMENT_KINDS),
  name: z.string().min(1).max(60),
  x: n(-8000, 8000),
  y: n(-8000, 8000),
  w: n(10, 8000),
  h: n(10, 8000),
  rotation: n(-360, 360),
  opacity: n(0, 1),
  locked: z.boolean(),
  hidden: z.boolean(),
  style: z.object({
    color,
    background: color,
    borderColor: color,
    borderWidth: n(0, 40),
    radius: n(0, 1000),
    fontFamily: z.enum(FONTS),
    fontSize: n(8, 400),
    animation: z.enum(ANIMATIONS),
    /** Everything below is optional so designs saved before these existed still load. */
    gradient: z.object({ from: color, to: color, angle: n(0, 360) }).optional(),
    glow: color.optional(),
    glowBlur: n(0, 100).optional(),
    textGlow: color.optional(),
    textGlowBlur: n(0, 60).optional(),
    fontWeight: z.number().int().min(300).max(900).optional(),
    letterSpacing: n(-5, 40).optional(),
    textAlign: z.enum(ALIGNS).optional(),
    textTransform: z.enum(TRANSFORMS).optional(),
    backdropBlur: n(0, 40).optional(),
    /** Bars, names and highlights. */
    accent: color.optional(),
    accent2: color.optional(),
  }),
  props: z.object({
    text: z.string().max(500),
    src: z
      .string()
      .max(3_000_000)
      .regex(
        /^$|^https:\/\/|^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/,
        'https or PNG/JPEG/GIF/WebP/SVG data only',
      ),
    metric: z.enum(['follows', 'likes', 'gifts', 'subscriptions', 'comments', 'shares', 'custom']),
    counterKey: z.string().max(30),
    recent: z.enum(['follow', 'subscription', 'gift', 'share', 'like', 'comment']),
    target: n(1, 1_000_000_000),
    seconds: n(1, 360_000),
    limit: n(1, 20),
    source: z.enum(['demo', 'live']),
    /** Wording with {placeholders}, filled in when the overlay draws. Empty means the built-in wording. */
    format: z.string().max(200).optional(),
    board: z.enum(['gifters', 'likers', 'chatters']).optional(),
    /** Which design of this piece to draw. Unknown or missing means the first design of its kind. */
    design: z.string().max(24).optional(),
    /** One entry per line, "Label | chat word". Used by polls, battles and the socials card. */
    lines: z.string().max(500).optional(),
    /** Gift value shown by the counter, coin jar and fireworks. */
    unit: z.string().max(60).optional(),
  }),
});
export const overlaySchema = z.object({
  id: z.string().regex(/^[\w-]{1,60}$/),
  name: z.string().min(1).max(80),
  width: z.number().int().min(100).max(7680),
  height: z.number().int().min(100).max(7680),
  background: color,
  elements: z.array(elementSchema).max(100),
  /** Extra styling written by the person. Only connected accounts may save it. See css.ts. */
  css: z
    .string()
    .max(6000)
    .optional()
    .refine((v) => !v || checkCss(v).ok, 'That custom CSS is not allowed'),
  updatedAt: z.number(),
});
export type OverlayElement = z.infer<typeof elementSchema>;
export type ElementKind = OverlayElement['kind'];
export type Overlay = z.infer<typeof overlaySchema>;
/** `token` is the secret part of the browser source URL. It is assigned by the server only. */
export type StoredOverlay = Overlay & { token: string };
