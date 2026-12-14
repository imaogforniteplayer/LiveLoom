import type { CSSProperties, ReactNode } from 'react';

/** Building blocks shared by many overlay pieces. Each one has several designs, chosen by `design`. */
export const CENTER = 'flex h-full w-full flex-col items-center justify-center text-center';
export const nice = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toFixed(1));
export const own = (o: Record<string, number> | undefined, k: string) =>
  o && Object.hasOwn(o, k) ? o[k]! : 0;

/** "Label | word" lines. A line with no word gets its line number. */
export const parseLines = (lines: string | undefined, max = 8) =>
  (lines ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, max)
    .map((l, i) => {
      const [label, ...rest] = l.split('|');
      const word = rest.join('|').trim();
      return { label: label!.trim() || `Option ${i + 1}`, key: word || String(i + 1), word };
    });

export interface Look {
  accent: string;
  accent2: string;
  weight?: number | undefined;
}
const num = (weight?: number): CSSProperties => ({
  fontWeight: weight ?? 800,
  fontVariantNumeric: 'tabular-nums',
  lineHeight: 1.1,
});

/** A label and a value: counters, viewers, top gift and so on. */
export function StatCard({
  label,
  value,
  design,
  look,
  live,
}: {
  label: ReactNode;
  value: ReactNode;
  design: string;
  look: Look;
  live?: boolean;
}) {
  const { accent, accent2, weight } = look;
  switch (design) {
    case 'inline':
      return (
        <div className="flex h-full items-center justify-between gap-4 px-5">
          <span style={{ opacity: 0.85 }}>{label}</span>
          <b style={{ ...num(weight), fontSize: '1.6em', color: accent2 }}>{value}</b>
        </div>
      );
    case 'badge':
      return (
        <div className="flex h-full items-center justify-center gap-3 px-4">
          <span
            aria-hidden="true"
            style={{
              width: '.55em',
              height: '.55em',
              borderRadius: 99,
              background: live ? '#ef4444' : accent,
            }}
          />
          <span style={{ opacity: 0.9 }}>{label}</span>
          <b style={{ ...num(weight), fontSize: '1.3em' }}>{value}</b>
        </div>
      );
    case 'big':
      return (
        <div className={CENTER}>
          <div style={{ ...num(weight), fontSize: '2.5em' }}>{value}</div>
          <div style={{ opacity: 0.8, fontSize: '.6em' }}>{label}</div>
        </div>
      );
    case 'split':
      return (
        <div className="flex h-full overflow-hidden" style={{ borderRadius: 'inherit' }}>
          <div
            className="flex items-center justify-center px-5"
            style={{
              ...num(weight),
              fontSize: '1.5em',
              background: `linear-gradient(135deg,${accent},${accent2})`,
            }}
          >
            {value}
          </div>
          <div className="flex min-w-0 flex-1 items-center px-4">
            <span className="leading-tight" style={{ fontSize: '.8em' }}>
              {label}
            </span>
          </div>
        </div>
      );
    default:
      return (
        <div className={CENTER}>
          <div style={{ opacity: 0.85, fontSize: '.75em' }}>{label}</div>
          <div style={{ ...num(weight), fontSize: '1.9em' }}>{value}</div>
        </div>
      );
  }
}

/** A clock face: countdown, subathon, stopwatch and the time of day. `text` looks like 01:02:03. */
export function TimeCard({
  label,
  text,
  design,
  look,
}: {
  label: ReactNode;
  text: string;
  design: string;
  look: Look;
}) {
  const { accent, accent2, weight } = look;
  if (design === 'boxes')
    return (
      <div className={CENTER}>
        <div style={{ opacity: 0.85, fontSize: '.75em' }}>{label}</div>
        <div className="mt-1 flex items-center gap-1.5" style={num(weight)}>
          {text.split(':').map((part, i, all) => (
            <span key={i} className="flex items-center gap-1.5">
              <span
                style={{
                  fontSize: '1.7em',
                  padding: '.05em .3em',
                  borderRadius: '.25em',
                  background: `linear-gradient(180deg,${accent}55,${accent2}33)`,
                  border: `2px solid ${accent}`,
                }}
              >
                {part}
              </span>
              {i < all.length - 1 && <b style={{ fontSize: '1.4em' }}>:</b>}
            </span>
          ))}
        </div>
      </div>
    );
  return (
    <StatCard label={label} value={text} design={design === 'inline' ? 'inline' : 'stack'} look={look} />
  );
}

/** A single bar for a goal, likeathon or boss: bar, segments, slim line or pill. */
export function Progress({
  fraction,
  left,
  right,
  design,
  look,
}: {
  fraction: number;
  left: ReactNode;
  right: ReactNode;
  design: string;
  look: Look;
}) {
  const { accent, accent2, weight } = look;
  const f = Math.min(1, Math.max(0, fraction));
  const fill = `linear-gradient(90deg,${accent},${accent2})`;
  if (design === 'segments') {
    const on = Math.round(f * 14);
    return (
      <div className="flex h-full flex-col justify-center gap-2 px-5">
        <div className="flex justify-between gap-3" style={{ fontWeight: weight ?? 700 }}>
          <span className="truncate">{left}</span>
          <span>{right}</span>
        </div>
        <div className="flex gap-1" style={{ height: '30%' }}>
          {Array.from({ length: 14 }, (_, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                borderRadius: 4,
                background: i < on ? (i < 7 ? accent : accent2) : '#ffffff22',
                transition: 'background .4s',
              }}
            />
          ))}
        </div>
      </div>
    );
  }
  if (design === 'slim')
    return (
      <div className="flex h-full flex-col justify-center gap-1 px-5">
        <div className="flex justify-between gap-3" style={{ fontWeight: weight ?? 700, fontSize: '.8em' }}>
          <span className="truncate">{left}</span>
          <span>{right}</span>
        </div>
        <div style={{ height: 8, background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ width: `${f * 100}%`, height: '100%', background: fill, transition: 'width .5s' }} />
        </div>
      </div>
    );
  if (design === 'pill')
    return (
      <div className="flex h-full items-center px-4">
        <div
          className="relative w-full overflow-hidden"
          style={{ height: '62%', background: '#ffffff22', borderRadius: 99 }}
        >
          <div style={{ width: `${f * 100}%`, height: '100%', background: fill, transition: 'width .5s' }} />
          <div
            className="absolute inset-0 flex items-center justify-between gap-3 px-5"
            style={{ fontWeight: weight ?? 800, textShadow: '0 1px 6px #000a' }}
          >
            <span className="truncate">{left}</span>
            <span>{right}</span>
          </div>
        </div>
      </div>
    );
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-5">
      <div className="flex justify-between gap-3" style={{ fontWeight: weight ?? 700 }}>
        <span className="truncate">{left}</span>
        <span>{right}</span>
      </div>
      <div style={{ height: '28%', background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
        <div style={{ width: `${f * 100}%`, height: '100%', background: fill, transition: 'width .5s' }} />
      </div>
    </div>
  );
}

export interface Row {
  id: string;
  left: ReactNode;
  right?: ReactNode;
  /** 0 to 1, for the bars design. */
  fraction?: number;
}

/** A list of rows: leaderboards, gift feeds, recent lists, event logs and so on. */
export function Rows({
  title,
  rows,
  design,
  look,
  empty,
  editing,
}: {
  title?: string | undefined;
  rows: Row[];
  design: string;
  look: Look;
  empty: string;
  editing: boolean;
}) {
  const { accent, accent2, weight } = look;
  const head = title ? (
    <div
      style={{
        fontWeight: weight ?? 800,
        color: design === 'cards' ? accent2 : undefined,
        fontSize: design === 'cards' ? '.85em' : undefined,
      }}
    >
      {title}
    </div>
  ) : null;
  const rise = editing ? undefined : 'ov-rise .45s both';
  if (!rows.length)
    return (
      <div className="flex h-full flex-col gap-2 p-4">
        {head}
        <p style={{ opacity: 0.7 }}>{empty}</p>
      </div>
    );
  if (design === 'cards')
    return (
      <div className="flex h-full flex-col gap-1 overflow-hidden p-4">
        {head}
        {rows.map((r) => (
          <div
            key={r.id}
            className="flex shrink-0 justify-between gap-3 rounded-lg px-3 py-0.5"
            style={{ background: '#ffffff12', borderLeft: `5px solid ${accent}`, animation: rise }}
          >
            <span className="min-w-0 break-words">{r.left}</span>
            {r.right !== undefined && <b>{r.right}</b>}
          </div>
        ))}
      </div>
    );
  if (design === 'bars')
    return (
      <div className="flex h-full flex-col gap-2 overflow-hidden p-4">
        {head}
        {rows.map((r) => (
          <div key={r.id} className="shrink-0" style={{ animation: rise }}>
            <div className="flex justify-between gap-3" style={{ fontSize: '.85em' }}>
              <span className="truncate">{r.left}</span>
              {r.right !== undefined && <b>{r.right}</b>}
            </div>
            <div style={{ height: 10, background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.min(1, Math.max(0.04, r.fraction ?? 0.5)) * 100}%`,
                  height: '100%',
                  background: `linear-gradient(90deg,${accent},${accent2})`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  if (design === 'chips')
    return (
      <div className="flex h-full flex-col gap-2 overflow-hidden p-4">
        {head}
        <div className="flex flex-wrap gap-2">
          {rows.map((r) => (
            <span
              key={r.id}
              className="rounded-full px-3 py-1"
              style={{ background: `${accent}33`, border: `2px solid ${accent}`, animation: rise }}
            >
              {r.left}
              {r.right !== undefined && <b style={{ marginLeft: 8, color: accent2 }}>{r.right}</b>}
            </span>
          ))}
        </div>
      </div>
    );
  if (design === 'compact')
    return (
      <div className="flex h-full flex-col gap-0.5 overflow-hidden p-3" style={{ fontSize: '.85em' }}>
        {head}
        {rows.map((r) => (
          <div key={r.id} className="flex shrink-0 items-center gap-2" style={{ animation: rise }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: accent }} />
            <span className="min-w-0 flex-1 truncate">{r.left}</span>
            {r.right !== undefined && <b>{r.right}</b>}
          </div>
        ))}
      </div>
    );
  return (
    <div className="p-4">
      {head}
      <ol className="mt-2">
        {rows.map((r) => (
          <li key={r.id} className="flex justify-between gap-3">
            <span className="truncate">{r.left}</span>
            {r.right !== undefined && <b>{r.right}</b>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A half circle dial from 0 to 1. */
export function Gauge({
  fraction,
  a,
  b,
  id,
  children,
}: {
  fraction: number;
  a: string;
  b: string;
  id: string;
  children: ReactNode;
}) {
  const len = Math.PI * 40;
  const f = Math.min(1, Math.max(0, fraction));
  return (
    <div className="relative h-full w-full">
      <svg viewBox="0 0 100 62" className="h-full w-full" role="img" aria-label="Dial">
        <defs>
          <linearGradient id={`gg-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        </defs>
        <path
          d="M10,52 A40,40 0 0 1 90,52"
          fill="none"
          stroke="#ffffff22"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          d="M10,52 A40,40 0 0 1 90,52"
          fill="none"
          stroke={`url(#gg-${id})`}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${len * f} ${len}`}
          style={{ transition: 'stroke-dasharray .6s' }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-[3%] flex flex-col items-center text-center">{children}</div>
    </div>
  );
}
