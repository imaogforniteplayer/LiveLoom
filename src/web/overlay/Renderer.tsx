import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Overlay, OverlayElement } from '../../core/overlays/schema.ts';
import type { Wheel } from '../../core/games/wheel.ts';
import { likeProgress, remaining } from '../../core/games/timers.ts';
import { topGifters, topLikers } from '../../core/stats.ts';
import { checkCss } from '../../core/overlays/css.ts';
import { fillFormat } from '../../core/overlays/format.ts';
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

const DEFAULT_ACCENT: Partial<Record<string, [string, string]>> = {
  coinjar: ['#fbbf24', '#f59e0b'],
  giftfeed: ['#f472b6', '#fb923c'],
};
const accentsOf = (el: OverlayElement): [string, string] => {
  const d = DEFAULT_ACCENT[el.kind] ?? ['#8b5cf6', '#22d3ee'];
  return [el.style.accent ?? d[0], el.style.accent2 ?? d[1]];
};
const nice = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toFixed(1));

/** The value behind a gift counter, coin jar or fireworks: gifts received, or a gift value unit. */
const giftValue = (bucket: LiveData['stats']['demo'], unit: string | undefined) =>
  unit && Object.hasOwn(bucket.valueByUnit, unit)
    ? bucket.valueByUnit[unit]!
    : unit
      ? 0
      : bucket.totals.gifts;

function Fireworks({ count, colors, editing }: { count: number; colors: string[]; editing: boolean }) {
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number; hue: string }[]>([]);
  const last = useRef(count);
  const seq = useRef(0);
  useEffect(() => {
    const gained = count - last.current;
    last.current = count;
    if (gained <= 0) return;
    const fresh = Array.from({ length: Math.min(gained, 4) }, () => ({
      id: ++seq.current,
      x: 10 + Math.random() * 80,
      y: 12 + Math.random() * 60,
      hue: colors[Math.floor(Math.random() * colors.length)]!,
    }));
    setBursts((b) => [...b, ...fresh].slice(-12));
    const ids = new Set(fresh.map((f) => f.id));
    const t = setTimeout(() => setBursts((b) => b.filter((x) => !ids.has(x.id))), 1600);
    return () => clearTimeout(t);
  }, [count]);
  const shown = editing && !bursts.length ? [{ id: -1, x: 50, y: 45, hue: colors[0]! }] : bursts;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {shown.map((b) => (
        <div key={b.id} style={{ position: 'absolute', left: `${b.x}%`, top: `${b.y}%` }}>
          {Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * Math.PI * 2,
              r = 90 + (i % 3) * 38;
            return (
              <span
                key={i}
                style={
                  {
                    position: 'absolute',
                    width: 14,
                    height: 14,
                    borderRadius: 99,
                    background: i % 5 === 0 ? '#fff' : b.hue,
                    boxShadow: `0 0 12px ${b.hue}`,
                    '--dx': `${Math.cos(a) * r}px`,
                    '--dy': `${Math.sin(a) * r + 30}px`,
                    animation: editing ? undefined : 'ov-spark 1.4s ease-out both',
                    translate: editing ? `${Math.cos(a) * r}px ${Math.sin(a) * r}px` : undefined,
                    opacity: editing ? 0.8 : undefined,
                  } as CSSProperties
                }
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CoinJar({
  fraction,
  color,
  edge,
  drop,
}: {
  fraction: number;
  color: string;
  edge: string;
  drop: number;
}) {
  const coins = fraction > 0 ? Math.max(1, Math.round(Math.min(1, fraction) * 40)) : 0;
  // Coins stack from the bottom in rows of 5, each row shifted a little so they look piled, not gridded.
  const pos = (i: number) => ({
    x: 46 + (i % 5) * 27 + (Math.floor(i / 5) % 2) * 13,
    y: 232 - Math.floor(i / 5) * 21,
  });
  return (
    <svg viewBox="0 0 200 260" className="h-full w-full" role="img" aria-label="Coin jar">
      <defs>
        <clipPath id="jar">
          <path d="M40,40 L40,226 Q40,248 62,248 L138,248 Q160,248 160,226 L160,40 Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#jar)">
        {Array.from({ length: coins }, (_, i) => {
          const c = pos(i);
          return (
            <g
              key={i}
              style={
                i === coins - 1 && drop
                  ? { animation: 'ov-coin .7s cubic-bezier(.4,0,.8,.6) both' }
                  : undefined
              }
            >
              <circle cx={c.x} cy={c.y} r="12" fill={color} stroke={edge} strokeWidth="2" />
              <circle cx={c.x} cy={c.y} r="6.5" fill="none" stroke={edge} strokeWidth="1.4" opacity=".7" />
            </g>
          );
        })}
      </g>
      <path
        d="M40,40 L40,226 Q40,248 62,248 L138,248 Q160,248 160,226 L160,40"
        fill="#ffffff14"
        stroke="#ffffffcc"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect
        x="34"
        y="26"
        width="132"
        height="14"
        rx="7"
        fill="#ffffff33"
        stroke="#ffffffcc"
        strokeWidth="3"
      />
    </svg>
  );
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
  const [accent, accent2] = accentsOf(el);
  const weight = el.style.fontWeight;
  const [bumped, setBumped] = useState(0);
  const lastValue = useRef(0);
  const jarValue = giftValue(bucket, p.unit);
  useEffect(() => {
    if (jarValue > lastValue.current && lastValue.current !== 0) setBumped((n) => n + 1);
    lastValue.current = jarValue;
  }, [jarValue]);
  const big: CSSProperties = {
    fontSize: '1.9em',
    fontWeight: weight ?? 800,
    lineHeight: 1.1,
    fontVariantNumeric: 'tabular-nums',
  };
  const center = 'flex h-full w-full flex-col items-center justify-center text-center';
  const bar = (fraction: number, left: string, right: string) => (
    <div className="flex h-full flex-col justify-center gap-2 px-5">
      <div className="flex justify-between gap-3" style={{ fontWeight: weight ?? 700 }}>
        <span className="truncate">{left}</span>
        <span>{right}</span>
      </div>
      <div style={{ height: '28%', background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
        <div
          style={{
            width: `${Math.min(100, fraction * 100)}%`,
            height: '100%',
            background: `linear-gradient(90deg,${accent},${accent2})`,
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
          <div style={big}>{p.format ? fillFormat(p.format, { count: nice(metric) }) : nice(metric)}</div>
        </div>
      );
    case 'goal':
      return bar(
        metric / p.target,
        p.text,
        fillFormat(p.format || '{count} / {target}', {
          count: nice(metric),
          target: nice(p.target),
          percent: `${Math.min(100, Math.round((metric / p.target) * 100))}%`,
          left: nice(Math.max(0, p.target - metric)),
        }),
      );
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
          <div style={{ fontWeight: weight ?? 800 }}>
            {bucket.recent[p.recent]
              ? fillFormat(p.format || '{user}', { user: bucket.recent[p.recent]! })
              : 'Waiting…'}
          </div>
        </div>
      );
    case 'leaderboard': {
      const rows = p.board === 'likers' ? topLikers(bucket, p.limit) : topGifters(bucket, p.limit);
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
            <p style={{ opacity: 0.7 }}>{p.board === 'likers' ? 'No likes yet' : 'No gifts yet'}</p>
          )}
        </div>
      );
    }
    case 'chat':
      return (
        <div className="flex h-full flex-col justify-end gap-1.5 overflow-hidden p-4">
          {bucket.chat.length === 0 && editing && <p style={{ opacity: 0.7 }}>Chat messages appear here</p>}
          {bucket.chat.slice(-p.limit).map((c) => (
            <p
              key={c.id}
              className="shrink-0 break-words"
              style={{ animation: editing ? undefined : 'ov-rise .35s both' }}
            >
              {p.format ? (
                fillFormat(p.format, { user: c.user, message: c.text })
              ) : (
                <>
                  <b style={{ color: accent2 }}>{c.user}</b> {c.text}
                </>
              )}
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
            // Alerts saved before they could be styled have a clear fill and no border: keep their look.
            background:
              el.style.background === 'transparent' && !el.style.borderWidth
                ? '#15131fee'
                : el.style.background,
            backgroundImage: gradientOf(el),
            borderRadius: el.style.radius,
            border: `${el.style.borderWidth || 3}px solid ${el.style.borderColor}`,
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
    case 'giftfeed': {
      const rows = bucket.giftLog.slice(0, p.limit);
      const line = p.format || '{user} sent {gift} x{count}';
      return (
        <div className="flex h-full flex-col gap-2 overflow-hidden p-4">
          {p.text && (
            <div style={{ fontWeight: weight ?? 800, color: accent2, fontSize: '.85em' }}>{p.text}</div>
          )}
          {rows.length === 0 && <p style={{ opacity: 0.7 }}>Gifts show up here</p>}
          {rows.map((g) => (
            <div
              key={g.id}
              className="shrink-0 rounded-lg px-3 py-1.5"
              style={{
                background: '#ffffff12',
                borderLeft: `5px solid ${accent}`,
                animation: editing ? undefined : 'ov-rise .45s both',
              }}
            >
              {fillFormat(line, {
                user: g.user,
                gift: g.gift,
                count: g.count,
                amount: g.amount === undefined ? '' : nice(g.amount),
                unit: g.unit ?? '',
              })}
            </div>
          ))}
        </div>
      );
    }
    case 'giftcounter':
      return (
        <div className={center}>
          <div style={{ opacity: 0.8, fontSize: '.7em' }}>{p.text}</div>
          <div style={big}>
            {fillFormat(p.format || '{count}', { count: nice(jarValue), unit: p.unit ?? '' })}
          </div>
        </div>
      );
    case 'viewers': {
      const counts = Object.values(bucket.viewers);
      const total = counts.reduce((a, b) => a + b, 0);
      return (
        <div className={center}>
          <div className="flex items-center gap-2" style={{ opacity: 0.85, fontSize: '.7em' }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 99,
                background: counts.length ? '#ef4444' : '#9ca3af',
                animation: counts.length && !editing ? 'ov-live 1.6s infinite' : undefined,
              }}
            />
            {p.text}
          </div>
          <div style={big}>
            {counts.length ? fillFormat(p.format || '{count}', { count: nice(total) }) : '–'}
          </div>
        </div>
      );
    }
    case 'coinjar': {
      const fraction = Math.min(1, jarValue / p.target);
      return (
        <div className="flex h-full flex-col items-center gap-1 p-3">
          <div style={{ fontWeight: weight ?? 800, textAlign: 'center' }}>{p.text}</div>
          <div className="min-h-0 flex-1" style={{ aspectRatio: '200 / 260' }}>
            <CoinJar fraction={fraction} color={accent} edge={accent2} drop={editing ? 0 : bumped} />
          </div>
          <div style={{ fontVariantNumeric: 'tabular-nums', fontWeight: weight ?? 700 }}>
            {fillFormat(p.format || '{count} / {target}', {
              count: nice(jarValue),
              target: nice(p.target),
              percent: `${Math.round(fraction * 100)}%`,
              unit: p.unit ?? '',
            })}
          </div>
        </div>
      );
    }
    case 'fireworks': {
      const m = p.metric === 'custom' ? 'gifts' : p.metric;
      return (
        <Fireworks
          count={bucket.totals[m]}
          colors={[accent, accent2, '#fbbf24', '#f472b6']}
          editing={editing}
        />
      );
    }
    case 'frame': {
      const bw = Math.max(1, el.style.borderWidth);
      const g = el.style.gradient ?? { from: accent, to: accent2, angle: 135 };
      const rad = (g.angle * Math.PI) / 180;
      // A ring drawn as a stroke, so rounded corners and gradients work in every browser, OBS included.
      return (
        <>
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${el.w} ${el.h}`}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
          >
            <defs>
              <linearGradient
                id={`ring-${el.id}`}
                x1={0.5 - Math.sin(rad) / 2}
                y1={0.5 + Math.cos(rad) / 2}
                x2={0.5 + Math.sin(rad) / 2}
                y2={0.5 - Math.cos(rad) / 2}
              >
                <stop offset="0" stopColor={g.from} />
                <stop offset="1" stopColor={g.to} />
              </linearGradient>
            </defs>
            <rect
              x={bw / 2}
              y={bw / 2}
              width={Math.max(1, el.w - bw)}
              height={Math.max(1, el.h - bw)}
              rx={Math.max(0, Math.min(el.style.radius, (el.w - bw) / 2, (el.h - bw) / 2))}
              fill="none"
              stroke={`url(#ring-${el.id})`}
              strokeWidth={bw}
            />
          </svg>
          {p.text && (
            <div
              style={{
                position: 'absolute',
                left: bw + 12,
                bottom: bw + 12,
                padding: '4px 14px',
                borderRadius: 99,
                background: '#000000a8',
                fontWeight: weight ?? 700,
                fontSize: '.6em',
              }}
            >
              {p.text}
            </div>
          )}
        </>
      );
    }
  }
}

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
  const demoData =
    (DATA_KINDS.has(el.kind) && el.kind !== 'fireworks' && el.props.source === 'demo') ||
    (el.kind === 'subathon' && live.subathon.source === 'demo') ||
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
        backgroundImage: isAlert || el.kind === 'frame' ? undefined : gradientOf(el),
        border:
          !isAlert && el.kind !== 'frame' && s.borderWidth
            ? `${s.borderWidth}px solid ${s.borderColor}`
            : undefined,
        borderRadius: s.radius,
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
