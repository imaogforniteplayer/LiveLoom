import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Overlay, OverlayElement } from '../../core/overlays/schema.ts';
import type { Wheel } from '../../core/games/wheel.ts';
import { likeProgress, remaining } from '../../core/games/timers.ts';
import { topGifters } from '../../core/stats.ts';
import { useNow, type LiveData } from '../lib.ts';

export type AlertEffect = {
  id: string;
  title: string;
  message: string;
  durationSec: number;
  imageUrl?: string;
  source: 'demo' | 'live';
};
const FONT: Record<string, string> = {
  System: 'Inter, ui-sans-serif, system-ui, sans-serif',
  Rounded: 'ui-rounded, "Nunito", "Arial Rounded MT Bold", sans-serif',
  Serif: 'Georgia, "Times New Roman", serif',
  Mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
  Display: '"Arial Black", "Inter Display", Impact, sans-serif',
};
export const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export function WheelGraphic({
  wheel,
  spin,
  labels = true,
}: {
  wheel: Wheel;
  spin: { angle: number; at: number } | null;
  labels?: boolean;
}) {
  const total = wheel.segments.reduce((n, s) => n + s.weight, 0);
  // Each spin adds full turns on top of the last position so the wheel always travels forwards.
  const [turn, setTurn] = useState({ at: spin?.at ?? 0, angle: spin?.angle ?? 0 });
  useEffect(() => {
    if (spin && spin.at !== turn.at)
      setTurn((t) => ({ at: spin.at, angle: Math.ceil(t.angle / 360) * 360 + spin.angle }));
    if (!spin && turn.at) setTurn({ at: 0, angle: 0 });
  }, [spin?.at]);
  let start = 0;
  const point = (deg: number, r: number) =>
    `${Math.sin((deg * Math.PI) / 180) * r},${-Math.cos((deg * Math.PI) / 180) * r}`;
  return (
    <svg viewBox="-105 -112 210 220" className="h-full w-full" role="img" aria-label="Prize wheel">
      <g
        style={{
          transform: `rotate(${turn.angle}deg)`,
          transition: 'transform 4s cubic-bezier(.12,.75,.15,1)',
        }}
      >
        {wheel.segments.map((s, i) => {
          const from = (start / total) * 360,
            to = ((start += s.weight) / total) * 360,
            mid = (from + to) / 2;
          return (
            <g key={i}>
              <path
                d={`M0,0 L${point(from, 100)} A100,100 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, 100)} Z`}
                fill={s.color}
                stroke="#fff"
                strokeWidth="0.8"
              />
              {labels && (
                <text
                  transform={`rotate(${mid - 90}) translate(92,2.5)`}
                  textAnchor="end"
                  fill="#fff"
                  fontSize="8"
                  fontWeight="700"
                >
                  {s.label.slice(0, 16)}
                </text>
              )}
            </g>
          );
        })}
        <circle r="9" fill="#fff" />
      </g>
      <path d="M-8,-110 L8,-110 L0,-92 Z" fill="#22d3ee" stroke="#0f172a" strokeWidth="1" />
    </svg>
  );
}

/** Shows queued alerts one at a time. */
function useAlertQueue(incoming: AlertEffect[]) {
  const [current, setCurrent] = useState<AlertEffect | null>(null);
  const done = useRef(new Set<string>());
  useEffect(() => {
    if (current) return;
    const next = incoming.find((a) => !done.current.has(a.id));
    if (next) {
      done.current.add(next.id);
      setCurrent(next);
    }
  }, [incoming, current]);
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => setCurrent(null), current.durationSec * 1000);
    return () => clearTimeout(t);
  }, [current]);
  return current;
}

function Content({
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
  const now = useNow(250);
  const alert = useAlertQueue(alerts);
  const p = el.props,
    bucket = live.stats[p.source];
  const counters = live.counters[p.source];
  const metric =
    p.metric !== 'custom'
      ? bucket.totals[p.metric]
      : Object.hasOwn(counters, p.counterKey)
        ? counters[p.counterKey]!
        : 0;
  const big: CSSProperties = {
    fontSize: '1.9em',
    fontWeight: 800,
    lineHeight: 1.1,
    fontVariantNumeric: 'tabular-nums',
  };
  const center = 'flex h-full w-full flex-col items-center justify-center text-center';
  const bar = (fraction: number, left: string, right: string) => (
    <div className="flex h-full flex-col justify-center gap-2 px-5">
      <div className="flex justify-between gap-3" style={{ fontWeight: 700 }}>
        <span className="truncate">{left}</span>
        <span>{right}</span>
      </div>
      <div style={{ height: '28%', background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
        <div
          style={{
            width: `${Math.min(100, fraction * 100)}%`,
            height: '100%',
            background: 'linear-gradient(90deg,#8b5cf6,#22d3ee)',
            transition: 'width .5s',
          }}
        />
      </div>
    </div>
  );
  switch (el.kind) {
    case 'text':
      return (
        <div className={center} style={{ whiteSpace: 'pre-wrap', fontWeight: 750, lineHeight: 1.15 }}>
          {p.text}
        </div>
      );
    case 'shape':
      return null;
    case 'image':
      return p.src ? (
        <img src={p.src} alt="" draggable={false} className="h-full w-full object-contain" />
      ) : editing ? (
        <div className={center}>Add an image address or file</div>
      ) : null;
    case 'video':
      // Muted and looping so it can start by itself inside OBS. Only https addresses pass the schema.
      return /^https:\/\//.test(p.src) ? (
        <video src={p.src} muted loop autoPlay playsInline className="h-full w-full object-contain" />
      ) : editing ? (
        <div className={center}>Add a video address (https, .mp4 or .webm)</div>
      ) : null;
    case 'counter':
      return (
        <div className={center}>
          <div>{p.text}</div>
          <div style={big}>{metric}</div>
        </div>
      );
    case 'goal':
      return bar(metric / p.target, p.text, `${metric} / ${p.target}`);
    case 'likeathon': {
      const l = live.likeathon,
        pr = likeProgress(l);
      return bar(
        pr.fraction,
        pr.next ? `${p.text}: ${pr.next.reward}` : `${p.text} complete`,
        `${l.likes} / ${pr.goal}`,
      );
    }
    case 'recent':
      return (
        <div className={center}>
          <div style={{ opacity: 0.75, fontSize: '.75em' }}>{p.text}</div>
          <div style={{ fontWeight: 800 }}>{bucket.recent[p.recent] ?? 'Waiting…'}</div>
        </div>
      );
    case 'leaderboard': {
      const rows = topGifters(bucket, p.limit);
      return (
        <div className="p-4">
          <div style={{ fontWeight: 800 }}>{p.text}</div>
          {rows.length ? (
            <ol className="mt-2">
              {rows.map(([name, n], i) => (
                <li key={name} className="flex justify-between gap-3">
                  <span className="truncate">
                    {i + 1}. {name}
                  </span>
                  <b>{n}</b>
                </li>
              ))}
            </ol>
          ) : (
            <p style={{ opacity: 0.7 }}>No gifts yet</p>
          )}
        </div>
      );
    }
    case 'chat':
      return (
        <div className="flex h-full flex-col justify-end gap-1.5 overflow-hidden p-4">
          {bucket.chat.length === 0 && editing && <p style={{ opacity: 0.7 }}>Chat messages appear here</p>}
          {bucket.chat.slice(-p.limit).map((c) => (
            <p key={c.id} className="shrink-0 break-words">
              <b style={{ color: '#67e8f9' }}>{c.user}</b> {c.text}
            </p>
          ))}
        </div>
      );
    case 'ticker': {
      const items = [
        p.text,
        bucket.recent.follow && `Latest follower: ${bucket.recent.follow}`,
        bucket.recent.subscription && `Latest subscriber: ${bucket.recent.subscription}`,
        bucket.recent.gift && `Latest gift: ${bucket.recent.gift}`,
      ].filter(Boolean);
      return (
        <div className="flex h-full items-center overflow-hidden">
          <div
            className="w-full whitespace-nowrap"
            style={{ animation: editing ? undefined : 'ov-ticker 18s linear infinite' }}
          >
            {items.join('     •     ')}
          </div>
        </div>
      );
    }
    case 'alert': {
      const shown =
        alert ??
        (editing
          ? {
              id: 'preview',
              title: 'Alert title',
              message: 'Alerts appear here',
              durationSec: 5,
              source: 'demo' as const,
              imageUrl: undefined,
            }
          : null);
      if (!shown) return null;
      return (
        <div
          key={shown.id}
          className={center}
          style={{
            animation: `ov-${el.style.animation === 'none' ? 'fade' : el.style.animation} .5s both`,
            background: '#15131fee',
            borderRadius: el.style.radius,
            border: '3px solid #8b5cf6',
            padding: 20,
            overflow: 'hidden',
          }}
        >
          {shown.imageUrl && <img src={shown.imageUrl} alt="" className="min-h-0 flex-1 object-contain" />}
          <div style={{ ...big, fontSize: '1.4em' }}>{shown.title}</div>
          <div>{shown.message}</div>
          {shown.source === 'demo' && <div style={{ fontSize: '.5em', color: '#fbbf24' }}>Demo event</div>}
        </div>
      );
    }
    case 'countdown': {
      const left = Math.max(0, p.seconds * 1000 - (editing ? 0 : now - loadedAt));
      return (
        <div className={center}>
          <div>{p.text}</div>
          <div style={big}>{clock(left)}</div>
        </div>
      );
    }
    case 'subathon':
      return (
        <div className={center}>
          <div>{p.text}</div>
          <div style={big}>{clock(remaining(live.subathon, now))}</div>
        </div>
      );
    case 'wheel':
      return <WheelGraphic wheel={live.wheel} spin={live.lastSpin} />;
  }
}

const DATA_KINDS = new Set(['counter', 'goal', 'recent', 'leaderboard', 'chat', 'ticker']);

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
  const demoData =
    (DATA_KINDS.has(el.kind) && el.props.source === 'demo') ||
    (el.kind === 'subathon' && live.subathon.source === 'demo') ||
    (el.kind === 'likeathon' && live.likeathon.source === 'demo');
  return (
    <div
      className="relative h-full w-full"
      style={{
        color: s.color,
        fontFamily: FONT[s.fontFamily],
        fontSize: s.fontSize,
        opacity: el.opacity,
        background: isAlert ? 'transparent' : s.background,
        border: !isAlert && s.borderWidth ? `${s.borderWidth}px solid ${s.borderColor}` : undefined,
        borderRadius: s.radius,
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
