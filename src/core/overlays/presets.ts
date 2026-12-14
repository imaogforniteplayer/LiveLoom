import type { OverlayElement } from './schema.ts';

type Style = OverlayElement['style'];
export interface Preset {
  id: string;
  name: string;
  /** Applied to boxes such as goals, counters and feeds. */
  box: Partial<Style>;
  /** Text colour for pieces with no box (headlines, fireworks labels). */
  text: Partial<Style>;
}
const clearGlowKeep = { gradient: undefined, backdropBlur: undefined } as const;
const clearGlow = {
  glow: undefined,
  glowBlur: undefined,
  gradient: undefined,
  backdropBlur: undefined,
} as const;

/** One-click looks. They only set style fields, so everything stays editable afterwards. */
export const PRESETS: Preset[] = [
  {
    id: 'neon',
    name: 'Neon night',
    box: {
      color: '#ffffff',
      background: '#0b0618e6',
      borderColor: '#e879f9',
      borderWidth: 3,
      radius: 22,
      glow: '#e879f9',
      glowBlur: 28,
      accent: '#e879f9',
      accent2: '#22d3ee',
      textGlow: '#e879f9',
      textGlowBlur: 10,
      fontWeight: 800,
    },
    text: { color: '#ffffff', textGlow: '#e879f9', textGlowBlur: 18, fontWeight: 900 },
  },
  {
    id: 'glass',
    name: 'Frosted glass',
    box: {
      color: '#ffffff',
      background: '#ffffff26',
      borderColor: '#ffffff55',
      borderWidth: 2,
      radius: 28,
      backdropBlur: 18,
      glow: undefined,
      glowBlur: undefined,
      gradient: undefined,
      accent: '#ffffff',
      accent2: '#a5f3fc',
      fontWeight: 700,
    },
    text: { color: '#ffffff', fontWeight: 800 },
  },
  {
    id: 'candy',
    name: 'Candy pop',
    box: {
      color: '#ffffff',
      background: '#ff4f9a',
      gradient: { from: '#ff4f9a', to: '#ffb36b', angle: 135 },
      borderColor: '#ffffff',
      borderWidth: 4,
      radius: 40,
      glow: '#ff4f9a',
      glowBlur: 20,
      accent: '#ffffff',
      accent2: '#ffe08a',
      fontFamily: 'Rounded',
      fontWeight: 900,
    },
    text: { color: '#ffffff', fontFamily: 'Rounded', fontWeight: 900, textGlow: '#ff4f9a', textGlowBlur: 14 },
  },
  {
    id: 'gold',
    name: 'Gold rush',
    box: {
      color: '#fff7d6',
      background: '#1c1405e6',
      gradient: undefined,
      borderColor: '#fbbf24',
      borderWidth: 3,
      radius: 14,
      glow: '#f59e0b',
      glowBlur: 18,
      accent: '#fbbf24',
      accent2: '#f59e0b',
      fontFamily: 'Serif',
      fontWeight: 800,
    },
    text: { color: '#fde68a', fontFamily: 'Serif', fontWeight: 800, textGlow: '#f59e0b', textGlowBlur: 12 },
  },
  {
    id: 'clean',
    name: 'Clean light',
    box: {
      color: '#111827',
      background: '#ffffffee',
      borderColor: '#e5e7eb',
      borderWidth: 2,
      radius: 16,
      accent: '#6366f1',
      accent2: '#06b6d4',
      fontWeight: 700,
      ...clearGlow,
    },
    text: { color: '#111827', fontWeight: 800, textGlow: undefined, textGlowBlur: undefined },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    box: {
      color: '#e5e7eb',
      background: '#0f172ae6',
      borderColor: '#334155',
      borderWidth: 2,
      radius: 10,
      accent: '#38bdf8',
      accent2: '#818cf8',
      fontWeight: 600,
      ...clearGlow,
    },
    text: { color: '#e5e7eb', fontWeight: 700, textGlow: undefined, textGlowBlur: undefined },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    box: {
      color: '#fff7ed',
      background: '#3b0d2ee6',
      borderColor: '#fb923c',
      borderWidth: 3,
      radius: 20,
      glow: '#f97316',
      glowBlur: 22,
      accent: '#fb923c',
      accent2: '#f43f5e',
      fontWeight: 800,
      ...clearGlowKeep,
    },
    text: { color: '#ffedd5', fontWeight: 900, textGlow: '#f97316', textGlowBlur: 14 },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    box: {
      color: '#ecfeff',
      background: '#082f49e6',
      borderColor: '#22d3ee',
      borderWidth: 2,
      radius: 18,
      glow: '#06b6d4',
      glowBlur: 20,
      accent: '#22d3ee',
      accent2: '#3b82f6',
      fontWeight: 700,
      ...clearGlowKeep,
    },
    text: { color: '#cffafe', fontWeight: 800, textGlow: '#06b6d4', textGlowBlur: 12 },
  },
  {
    id: 'forest',
    name: 'Forest',
    box: {
      color: '#f0fdf4',
      background: '#052e16e6',
      borderColor: '#4ade80',
      borderWidth: 2,
      radius: 14,
      accent: '#4ade80',
      accent2: '#a3e635',
      fontWeight: 700,
      ...clearGlow,
    },
    text: { color: '#dcfce7', fontWeight: 800, textGlow: undefined, textGlowBlur: undefined },
  },
  {
    id: 'candy',
    name: 'Candy',
    box: {
      color: '#4a044e',
      background: '#fdf4ffee',
      borderColor: '#e879f9',
      borderWidth: 4,
      radius: 30,
      accent: '#ec4899',
      accent2: '#8b5cf6',
      fontFamily: 'Rounded',
      fontWeight: 800,
      ...clearGlow,
    },
    text: { color: '#fdf4ff', fontFamily: 'Rounded', fontWeight: 900, textGlow: '#ec4899', textGlowBlur: 12 },
  },
  {
    id: 'arcade',
    name: 'Retro arcade',
    box: {
      color: '#fef08a',
      background: '#111827f2',
      borderColor: '#facc15',
      borderWidth: 4,
      radius: 0,
      accent: '#facc15',
      accent2: '#ef4444',
      fontFamily: 'Mono',
      fontWeight: 800,
      textTransform: 'uppercase',
      letterSpacing: 1,
      ...clearGlow,
    },
    text: {
      color: '#fef08a',
      fontFamily: 'Mono',
      fontWeight: 900,
      textGlow: undefined,
      textGlowBlur: undefined,
    },
  },
  {
    id: 'mono',
    name: 'Black and white',
    box: {
      color: '#ffffff',
      background: '#000000e6',
      borderColor: '#ffffff',
      borderWidth: 2,
      radius: 8,
      accent: '#ffffff',
      accent2: '#9ca3af',
      fontWeight: 700,
      ...clearGlow,
    },
    text: { color: '#ffffff', fontWeight: 800, textGlow: undefined, textGlowBlur: undefined },
  },
];
const BARE = new Set([
  'text',
  'image',
  'video',
  'wheel',
  'fireworks',
  'frame',
  'emojirain',
  'scene',
  'plinko',
]);

/** The look applied to one element. Pieces without a box only take the text and accent colours. */
export function applyPreset(el: OverlayElement, preset: Preset): OverlayElement['style'] {
  const merged: Style = { ...el.style };
  const patch = BARE.has(el.kind)
    ? { ...preset.text, accent: preset.box.accent, accent2: preset.box.accent2 }
    : preset.box;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete (merged as Record<string, unknown>)[k];
    else (merged as Record<string, unknown>)[k] = v;
  }
  if (el.kind === 'frame') {
    merged.gradient = {
      from: preset.box.accent ?? '#8b5cf6',
      to: preset.box.accent2 ?? '#22d3ee',
      angle: 135,
    };
    merged.borderColor = preset.box.accent ?? merged.borderColor;
  }
  return merged;
}
