import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Wheel } from '../../core/games/wheel.ts';

export function WheelGraphic({
  wheel,
  spin,
  labels = true,
  design = 'classic',
}: {
  wheel: Wheel;
  spin: { angle: number; at: number } | null;
  labels?: boolean;
  design?: string;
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
    <svg
      viewBox={design === 'lights' ? '-112 -119 224 234' : '-105 -112 210 220'}
      className="h-full w-full"
      role="img"
      aria-label="Prize wheel"
    >
      {design === 'lights' && (
        <g aria-hidden="true">
          <circle r="106" fill="#1f1147" />
          {Array.from({ length: 20 }, (_, i) => (
            <circle
              key={i}
              cx={Math.sin((i / 20) * Math.PI * 2) * 104}
              cy={-Math.cos((i / 20) * Math.PI * 2) * 104}
              r="3.2"
              fill={i % 2 ? '#fde68a' : '#f472b6'}
            />
          ))}
        </g>
      )}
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
                stroke={design === 'flat' ? 'none' : '#fff'}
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
        <circle r={design === 'flat' ? 5 : 9} fill="#fff" />
      </g>
      <path d="M-8,-110 L8,-110 L0,-92 Z" fill="#22d3ee" stroke="#0f172a" strokeWidth="1" />
    </svg>
  );
}

export function Fireworks({
  count,
  colors,
  editing,
  mode = 'fireworks',
  height = 640,
}: {
  count: number;
  colors: string[];
  editing: boolean;
  mode?: string;
  height?: number;
}) {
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
  if (mode === 'confetti')
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {shown.flatMap((b) =>
          Array.from({ length: 26 }, (_, i) => (
            <span
              key={`${b.id}-${i}`}
              style={
                {
                  position: 'absolute',
                  left: `${Math.min(96, Math.max(2, b.x + ((i * 37) % 31) - 15))}%`,
                  top: editing ? `${20 + ((i * 17) % 50)}%` : 0,
                  width: 10,
                  height: 16,
                  borderRadius: 2,
                  background: i % 4 === 0 ? '#fff' : colors[(i + b.id) % colors.length],
                  rotate: `${(i * 53) % 180}deg`,
                  '--fall': `${height + 40}px`,
                  animation: editing ? undefined : `ov-fall ${1.8 + (i % 5) * 0.35}s ease-in both`,
                } as CSSProperties
              }
            />
          )),
        )}
      </div>
    );
  const spark = mode === 'sparkles';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {shown.map((b) => (
        <div key={b.id} style={{ position: 'absolute', left: `${b.x}%`, top: `${b.y}%` }}>
          {Array.from({ length: spark ? 10 : 22 }, (_, i) => {
            const a = (i / (spark ? 10 : 22)) * Math.PI * 2,
              r = (spark ? 50 : 90) + (i % 3) * (spark ? 22 : 38);
            return (
              <span
                key={i}
                style={
                  {
                    position: 'absolute',
                    width: spark ? 20 : 14,
                    height: spark ? 20 : 14,
                    borderRadius: spark ? 2 : 99,
                    clipPath: spark
                      ? 'polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%)'
                      : undefined,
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

export function CoinJar({
  fraction,
  color,
  edge,
  drop,
  design = 'jar',
}: {
  fraction: number;
  color: string;
  edge: string;
  drop: number;
  design?: string;
}) {
  const vial = design === 'vial';
  const coins = fraction > 0 ? Math.max(1, Math.round(Math.min(1, fraction) * (vial ? 24 : 40))) : 0;
  // Coins stack from the bottom in rows of 5, each row shifted a little so they look piled, not gridded.
  const pos = (i: number) =>
    vial
      ? { x: 86 + (i % 2) * 28 + (Math.floor(i / 2) % 2) * 0, y: 236 - Math.floor(i / 2) * 17 }
      : { x: 46 + (i % 5) * 27 + (Math.floor(i / 5) % 2) * 13, y: 232 - Math.floor(i / 5) * 21 };
  const body = vial
    ? 'M68,30 L68,236 Q68,250 84,250 L116,250 Q132,250 132,236 L132,30'
    : 'M40,40 L40,226 Q40,248 62,248 L138,248 Q160,248 160,226 L160,40';
  return (
    <svg viewBox="0 0 200 260" className="h-full w-full" role="img" aria-label="Coin jar">
      <defs>
        <clipPath id="jar">
          <path d={`${body} Z`} />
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
              <circle cx={c.x} cy={c.y} r={vial ? 11 : 12} fill={color} stroke={edge} strokeWidth="2" />
              <circle
                cx={c.x}
                cy={c.y}
                r={vial ? 6 : 6.5}
                fill="none"
                stroke={edge}
                strokeWidth="1.4"
                opacity=".7"
              />
            </g>
          );
        })}
      </g>
      <path d={body} fill="#ffffff14" stroke="#ffffffcc" strokeWidth="4" strokeLinecap="round" />
      <rect
        x={vial ? 62 : 34}
        y={vial ? 16 : 26}
        width={vial ? 76 : 132}
        height="14"
        rx="7"
        fill="#ffffff33"
        stroke="#ffffffcc"
        strokeWidth="3"
      />
    </svg>
  );
}

export function EmojiRain({
  count,
  emojis,
  editing,
  height,
  mode = 'rain',
}: {
  count: number;
  emojis: string[];
  editing: boolean;
  height: number;
  mode?: string;
}) {
  const [drops, setDrops] = useState<{ id: number; x: number; e: string; secs: number; spin: number }[]>([]);
  const last = useRef(count);
  const seq = useRef(0);
  useEffect(() => {
    const gained = count - last.current;
    last.current = count;
    if (gained <= 0 || !emojis.length) return;
    const fresh = Array.from({ length: Math.min(gained, 8) }, () => ({
      id: ++seq.current,
      x: 3 + Math.random() * 90,
      e: emojis[Math.floor(Math.random() * emojis.length)]!,
      secs: 2.6 + Math.random() * 2.4,
      spin: Math.round(Math.random() * 120 - 60),
    }));
    setDrops((d) => [...d, ...fresh].slice(-60));
    const ids = new Set(fresh.map((f) => f.id));
    const t = setTimeout(() => setDrops((d) => d.filter((x) => !ids.has(x.id))), 5200);
    return () => clearTimeout(t);
  }, [count]);
  const shown = editing
    ? emojis.slice(0, 6).map((e, i) => ({ id: -i - 1, x: 10 + i * 15, e, secs: 0, spin: i * 12 - 30 }))
    : drops;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {shown.map((d) => (
        <span
          key={d.id}
          style={
            {
              position: 'absolute',
              left: `${d.x}%`,
              top: editing ? '35%' : mode === 'float' ? undefined : mode === 'burst' ? '50%' : 0,
              bottom: !editing && mode === 'float' ? 0 : undefined,
              fontSize: '1.6em',
              rotate: `${d.spin}deg`,
              '--fall': `${height + 90}px`,
              '--rise': `${-(height + 90)}px`,
              '--dx': `${(d.x - 50) * 5}px`,
              '--dy': `${d.spin * 4}px`,
              ...(mode === 'burst' && !editing ? { left: '50%' } : {}),
              animation: editing
                ? undefined
                : mode === 'float'
                  ? `ov-float ${d.secs}s ease-out both`
                  : mode === 'burst'
                    ? `ov-spark ${Math.min(d.secs, 2.2)}s ease-out both`
                    : `ov-fall ${d.secs}s ease-in both`,
            } as CSSProperties
          }
        >
          {d.e}
        </span>
      ))}
    </div>
  );
}

export function Ring({
  fraction,
  a,
  b,
  id,
  children,
  thick = false,
}: {
  fraction: number;
  a: string;
  b: string;
  id: string;
  children: ReactNode;
  thick?: boolean;
}) {
  const r = thick ? 37 : 44,
    sw = thick ? 17 : 9,
    c = 2 * Math.PI * r;
  return (
    <div className="relative h-full w-full">
      <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label="Goal ring">
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#ffffff22" strokeWidth={sw} />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={`url(#g-${id})`}
          strokeWidth={sw}
          strokeLinecap={thick ? 'butt' : 'round'}
          strokeDasharray={`${c * Math.min(1, Math.max(0, fraction))} ${c}`}
          transform="rotate(-90 50 50)"
          style={{ transition: 'stroke-dasharray .6s' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export function Crown({ color }: { color: string }) {
  return (
    <svg
      viewBox="0 0 64 40"
      width="1.6em"
      height="1em"
      aria-hidden="true"
      style={{ filter: `drop-shadow(0 0 6px ${color})` }}
    >
      <path
        d="M4 36 L8 8 L22 22 L32 4 L42 22 L56 8 L60 36 Z"
        fill={color}
        stroke="#0008"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Plinko: every new gift (or like) drops a ball through the pegs. Slots keep a tally of where balls landed. */
export function Plinko({
  count,
  colors,
  editing,
  dense,
}: {
  count: number;
  colors: [string, string];
  editing: boolean;
  dense: boolean;
}) {
  const rows = dense ? 9 : 6;
  const slots = rows + 1;
  const [balls, setBalls] = useState<{ id: number; path: number[]; step: number }[]>([]);
  const [tally, setTally] = useState<number[]>(() => Array.from({ length: slots }, () => 0));
  const last = useRef(count);
  const seq = useRef(0);
  useEffect(() => {
    const gained = count - last.current;
    last.current = count;
    if (gained <= 0 || editing) return;
    const fresh = Array.from({ length: Math.min(gained, 3) }, () => {
      let x = 0;
      const path = [0];
      for (let r = 0; r < rows; r++) {
        x += Math.random() < 0.5 ? -0.5 : 0.5;
        path.push(x);
      }
      return { id: ++seq.current, path, step: 0 };
    });
    setBalls((b) => [...b, ...fresh].slice(-8));
  }, [count]);
  useEffect(() => {
    if (!balls.length) return;
    const t = setTimeout(() => {
      const landed: number[] = [];
      setBalls((all) =>
        all
          .map((b) => ({ ...b, step: b.step + 1 }))
          .filter((b) => {
            if (b.step > rows) {
              landed.push(Math.round(b.path[rows]! + rows / 2));
              return false;
            }
            return true;
          }),
      );
      if (landed.length)
        setTally((t0) =>
          t0.map((n, i) => n + landed.filter((l) => Math.min(slots - 1, Math.max(0, l)) === i).length),
        );
    }, 170);
    return () => clearTimeout(t);
  }, [balls]);
  const gap = 180 / slots;
  const px = (x: number) => 100 + x * gap;
  const py = (r: number) => 22 + r * (190 / (rows + 1));
  const shown = editing
    ? [{ id: -1, path: Array.from({ length: rows + 1 }, (_, i) => (i % 2 ? 0.5 : 0)), step: 3 }]
    : balls;
  const sample = editing
    ? Array.from({ length: slots }, (_, i) => (i === Math.floor(slots / 2) ? 5 : i % 3))
    : tally;
  return (
    <svg viewBox="0 0 200 270" className="h-full w-full" role="img" aria-label="Plinko">
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: r + 2 }, (_, i) => (
          <circle
            key={`${r}-${i}`}
            cx={px(i - (r + 1) / 2)}
            cy={py(r + 1)}
            r={dense ? 2.4 : 3.4}
            fill="#ffffffcc"
          />
        )),
      )}
      {sample.map((n, i) => (
        <g key={i}>
          <rect
            x={px(i - slots / 2) + 1.5}
            y="226"
            width={gap - 3}
            height="34"
            rx="5"
            fill={i % 2 ? colors[1] : colors[0]}
            opacity=".85"
          />
          <text
            x={px(i - slots / 2) + gap / 2}
            y="248"
            textAnchor="middle"
            fontSize="11"
            fontWeight="800"
            fill="#fff"
          >
            {n}
          </text>
        </g>
      ))}
      {shown.map((b) => {
        const row = Math.min(b.step, rows);
        return (
          <circle
            key={b.id}
            cx={px(b.path[row]!)}
            cy={b.step > rows ? 232 : py(row)}
            r={dense ? 4.5 : 6}
            fill="#fbbf24"
            stroke="#fff"
            strokeWidth="1.5"
            style={{ transition: 'cx .17s linear, cy .17s linear' }}
          />
        );
      })}
    </svg>
  );
}
