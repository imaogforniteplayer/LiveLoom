import { useState, type CSSProperties } from 'react';
import type { Overlay, OverlayElement } from '../../core/overlays/schema.ts';
import { checkCss } from '../../core/overlays/css.ts';
import { designId } from '../../core/overlays/designs.ts';
import type { LiveData } from '../lib.ts';
import { accentsOf, clock, Content, WheelGraphic, type AlertEffect } from './kinds.tsx';

export { clock, WheelGraphic };
export type { AlertEffect };

const FONT: Record<string, string> = {
  System: 'Inter, ui-sans-serif, system-ui, sans-serif',
  Rounded: 'ui-rounded, "Nunito", "Arial Rounded MT Bold", sans-serif',
  Serif: 'Georgia, "Times New Roman", serif',
  Mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
  Display: '"Arial Black", "Inter Display", Impact, sans-serif',
};

const DATA_KINDS = new Set([
  'counter',
  'goal',
  'recent',
  'leaderboard',
  'chat',
  'ticker',
  'giftfeed',
  'giftcounter',
  'viewers',
  'coinjar',
  'fireworks',
  'topgift',
  'topstreak',
  'podium',
  'ring',
  'battle',
  'auction',
  'throne',
  'poll',
  'bossbar',
  'emojirain',
  'lastlist',
  'eventlog',
  'stopwatch',
  'metrics',
  'hype',
  'quiz',
  'plinko',
  'scoreboard',
  'spotlight',
]);

const gradientOf = (el: OverlayElement) => {
  const g = el.style.gradient;
  return g ? `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})` : undefined;
};

export function ElementView({
  el,
  live,
  alerts,
  editing,
  loadedAt,
}: {
  el: OverlayElement;
  live: LiveData;
  alerts: AlertEffect[];
  editing: boolean;
  loadedAt: number;
}) {
  const s = el.style,
    isAlert = el.kind === 'alert';
  const shape = el.kind === 'shape' ? designId('shape', el.props.design) : '';
  const [shapeA, shapeB] = accentsOf(el);
  const demoData =
    (DATA_KINDS.has(el.kind) &&
      el.kind !== 'fireworks' &&
      el.kind !== 'emojirain' &&
      el.kind !== 'spotlight' &&
      el.props.source === 'demo') ||
    (el.kind === 'subathon' && live.subathon.source === 'demo') ||
    ((el.kind === 'itemshop' ||
      el.kind === 'friendreq' ||
      el.kind === 'giftqueue' ||
      el.kind === 'recentgifts') &&
      live.shop.source === 'demo') ||
    (el.kind === 'likeathon' && live.likeathon.source === 'demo');
  return (
    <div
      className={`lo-el lo-${el.kind} relative h-full w-full`}
      style={{
        color: s.color,
        fontFamily: FONT[s.fontFamily],
        fontSize: s.fontSize,
        fontWeight: s.fontWeight,
        letterSpacing: s.letterSpacing ? `${s.letterSpacing}px` : undefined,
        textAlign: s.textAlign,
        textTransform: s.textTransform,
        textShadow: s.textGlow && s.textGlowBlur ? `0 0 ${s.textGlowBlur}px ${s.textGlow}` : undefined,
        opacity: el.opacity,
        background: isAlert || el.kind === 'frame' ? 'transparent' : s.background,
        backgroundImage:
          isAlert || el.kind === 'frame'
            ? undefined
            : shape === 'stripes'
              ? `repeating-linear-gradient(45deg, ${shapeA} 0 14px, ${shapeB} 14px 28px)`
              : gradientOf(el),
        border:
          !isAlert && el.kind !== 'frame' && s.borderWidth
            ? `${s.borderWidth}px solid ${s.borderColor}`
            : undefined,
        borderRadius: shape === 'circle' ? '50%' : s.radius,
        boxShadow: s.glow && s.glowBlur ? `0 0 ${s.glowBlur}px ${s.glow}` : undefined,
        backdropFilter: s.backdropBlur ? `blur(${s.backdropBlur}px)` : undefined,
        animation: !isAlert && !editing && s.animation !== 'none' ? `ov-${s.animation} .7s both` : undefined,
      }}
    >
      <Content el={el} live={live} alerts={alerts} editing={editing} loadedAt={loadedAt} />
      {demoData && (
        <span
          style={{
            position: 'absolute',
            right: 6,
            top: 4,
            fontSize: 14,
            color: '#fbbf24',
            background: '#000a',
            borderRadius: 4,
            padding: '0 5px',
          }}
        >
          Demo
        </span>
      )}
    </div>
  );
}

export const boxStyle = (el: OverlayElement): CSSProperties => ({
  position: 'absolute',
  left: el.x,
  top: el.y,
  width: el.w,
  height: el.h,
  transform: `rotate(${el.rotation}deg)`,
});

export function OverlayStage({
  doc,
  live,
  alerts,
  preview = false,
}: {
  doc: Overlay;
  live: LiveData;
  alerts: AlertEffect[];
  /** Shows placeholders for things that only appear during a stream. Used for thumbnails. */
  preview?: boolean;
}) {
  const [loadedAt] = useState(Date.now());
  const css = doc.css ? checkCss(doc.css) : null;
  return (
    <div
      style={{
        position: 'relative',
        width: doc.width,
        height: doc.height,
        background: doc.background,
        overflow: 'hidden',
      }}
    >
      {css?.ok && <style>{css.css}</style>}
      {doc.elements
        .filter((e) => !e.hidden)
        .map((el) => (
          <div key={el.id} style={boxStyle(el)}>
            <ElementView el={el} live={live} alerts={alerts} editing={preview} loadedAt={loadedAt} />
          </div>
        ))}
    </div>
  );
}
