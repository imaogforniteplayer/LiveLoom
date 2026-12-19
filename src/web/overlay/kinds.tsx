import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { OverlayElement } from '../../core/overlays/schema.ts';
import { designId } from '../../core/overlays/designs.ts';
import { likeProgress, remaining } from '../../core/games/timers.ts';
import { hype, topGifters, topLikers, type Bucket } from '../../core/stats.ts';
import { fillFormat } from '../../core/overlays/format.ts';
import { useNow, type LiveData } from '../lib.ts';
import { DEFAULT_FOOTER, FriendRequests, GiftQueue, ItemShop } from './shop.tsx';
import { GiftAnimation, RecentGifts, VBucks, ViewerPick } from './simulator.tsx';
import { CoinJar, Crown, EmojiRain, Fireworks, Plinko, Ring, WheelGraphic } from './graphics.tsx';
import {
  CENTER,
  Gauge,
  nice,
  own,
  parseLines,
  Progress,
  Rows,
  StatCard,
  TimeCard,
  type Look,
  type Row,
} from './parts.tsx';

export { WheelGraphic };
export type AlertEffect = {
  id: string;
  title: string;
  message: string;
  durationSec: number;
  imageUrl?: string;
  source: 'demo' | 'live';
};
type Props = OverlayElement['props'];

export const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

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
  bossbar: ['#ef4444', '#f59e0b'],
  battle: ['#ef4444', '#3b82f6'],
  throne: ['#fbbf24', '#f59e0b'],
  podium: ['#fbbf24', '#94a3b8'],
  auction: ['#34d399', '#22d3ee'],
  hype: ['#f97316', '#ef4444'],
  plinko: ['#8b5cf6', '#22d3ee'],
  nowplaying: ['#22c55e', '#22d3ee'],
};
export const accentsOf = (el: OverlayElement): [string, string] => {
  const d = DEFAULT_ACCENT[el.kind] ?? ['#8b5cf6', '#22d3ee'];
  return [el.style.accent ?? d[0], el.style.accent2 ?? d[1]];
};

/** The value behind a gift counter, coin jar or fireworks: gifts received, or a gift value unit. */
const giftValue = (bucket: Bucket, unit: string | undefined) =>
  unit && Object.hasOwn(bucket.valueByUnit, unit)
    ? bucket.valueByUnit[unit]!
    : unit
      ? 0
      : bucket.totals.gifts;
const boardRows = (b: Bucket, board: Props['board'], limit: number) =>
  board === 'likers' ? topLikers(b, limit) : topGifters(b, limit);
const metricOf = (b: Bucket, p: Props) => b.totals[p.metric === 'custom' ? 'likes' : p.metric];
const TOTAL_OF = {
  follow: 'follows',
  subscription: 'subscriptions',
  gift: 'gifts',
  share: 'shares',
  like: 'likes',
  comment: 'comments',
} as const;

function BossBar({
  el,
  bucket,
  look,
  design,
  editing,
}: {
  el: OverlayElement;
  bucket: Bucket;
  look: Look;
  design: string;
  editing: boolean;
}) {
  const p = el.props;
  const total = editing ? Math.round(p.target * 0.62) : metricOf(bucket, p);
  const round = Math.floor(total / p.target) + 1;
  const hp = p.target - (total % p.target);
  const [beaten, setBeaten] = useState(false);
  const lastRound = useRef(round);
  useEffect(() => {
    if (round > lastRound.current) {
      setBeaten(true);
      const t = setTimeout(() => setBeaten(false), 3000);
      lastRound.current = round;
      return () => clearTimeout(t);
    }
    lastRound.current = round;
  }, [round]);
  const fraction = hp / p.target;
  const vars = { hp: nice(hp), max: nice(p.target), round, percent: `${Math.round(fraction * 100)}%` };
  return (
    <div className="flex h-full w-full flex-col">
      <div className="min-h-0 flex-1">
        <Progress
          fraction={fraction}
          left={beaten ? 'Defeated! The next one is coming' : p.text}
          right={fillFormat(p.format || 'HP {hp} / {max}', vars)}
          design={design}
          look={look}
        />
      </div>
      <div className="shrink-0 px-5 pb-1" style={{ fontSize: '.55em', opacity: 0.8 }}>
        Round {round}
      </div>
    </div>
  );
}

/** Bids are the gifts sent while this overlay is open, so an auction always starts from nothing. */
function Auction({
  el,
  bucket,
  look,
  design,
  editing,
  loadedAt,
  now,
}: {
  el: OverlayElement;
  bucket: Bucket;
  look: Look;
  design: string;
  editing: boolean;
  loadedAt: number;
  now: number;
}) {
  const p = el.props;
  const start = useRef<Record<string, number> | null>(null);
  start.current ??= { ...bucket.gifters };
  const left = Math.max(0, p.seconds * 1000 - (editing ? 0 : now - loadedAt));
  const bids = Object.entries(bucket.gifters)
    .map(([u, n]) => [u, n - own(start.current!, u)] as const)
    .filter(([, n]) => n > 0)
    .sort((a, z) => z[1] - a[1])
    .slice(0, 3);
  const shown =
    editing && !bids.length
      ? ([
          ['Viewer name', 12],
          ['Another viewer', 7],
        ] as const)
      : bids;
  const over = !editing && left === 0;
  const { accent, accent2, weight } = look;
  const header = (
    <div className="flex justify-between gap-3" style={{ fontWeight: weight ?? 800 }}>
      <span className="truncate">{p.text}</span>
      <span style={{ color: accent2, fontVariantNumeric: 'tabular-nums' }}>
        {over ? 'Sold' : clock(left)}
      </span>
    </div>
  );
  if (design === 'spotlight')
    return (
      <div className={CENTER}>
        {header && <div className="w-full px-4">{header}</div>}
        {over ? (
          <div style={{ fontWeight: 800, fontSize: '1.3em', color: accent }}>
            {shown[0] ? `${shown[0][0]} wins with ${shown[0][1]}` : 'No bids'}
          </div>
        ) : shown[0] ? (
          <>
            <div style={{ opacity: 0.8, fontSize: '.65em' }}>Leading</div>
            <div style={{ fontWeight: 900, fontSize: '1.5em', color: accent }}>{shown[0][0]}</div>
            <div style={{ fontSize: '.8em' }}>{shown[0][1]} gifts</div>
          </>
        ) : (
          <p style={{ opacity: 0.7 }}>Send gifts to bid</p>
        )}
      </div>
    );
  return (
    <div className="flex h-full flex-col gap-1 p-4">
      {header}
      {over ? (
        <div style={{ fontWeight: 800, fontSize: '1.2em', color: accent }}>
          {shown[0] ? `${shown[0][0]} wins with ${shown[0][1]}` : 'No bids'}
        </div>
      ) : shown.length ? (
        <ol className="mt-1">
          {shown.map(([name, n], i) => (
            <li
              key={name}
              className="flex justify-between gap-3"
              style={i === 0 ? { color: accent, fontWeight: 800 } : undefined}
            >
              <span className="truncate">
                {i + 1}. {name}
              </span>
              <b>{n}</b>
            </li>
          ))}
        </ol>
      ) : (
        <p style={{ opacity: 0.7 }}>Send gifts to bid</p>
      )}
    </div>
  );
}

/** Shows the newest follower, gifter and so on big for a few seconds each time there is a new one. */
function Spotlight({
  el,
  bucket,
  look,
  design,
  editing,
}: {
  el: OverlayElement;
  bucket: Bucket;
  look: Look;
  design: string;
  editing: boolean;
}) {
  const p = el.props;
  const total = bucket.totals[TOTAL_OF[p.recent]];
  const name = bucket.recentLog?.[p.recent]?.[0] ?? bucket.recent[p.recent];
  const last = useRef(total);
  const [shownAt, setShownAt] = useState(0);
  useEffect(() => {
    if (total > last.current) {
      setShownAt(Date.now());
      const t = setTimeout(() => setShownAt(0), p.seconds * 1000);
      last.current = total;
      return () => clearTimeout(t);
    }
    last.current = total;
  }, [total]);
  const person = editing ? 'Viewer name' : shownAt ? name : null;
  if (!person) return null;
  const { accent, accent2, weight } = look;
  const pop = editing ? undefined : 'ov-pop .6s both';
  if (design === 'banner')
    return (
      <div className="flex h-full items-center gap-4 px-6" style={{ animation: pop }}>
        <div
          style={{
            width: 8,
            alignSelf: 'stretch',
            background: `linear-gradient(${accent},${accent2})`,
            borderRadius: 4,
          }}
        />
        <div className="min-w-0">
          <div style={{ opacity: 0.85, fontSize: '.6em' }}>{p.text}</div>
          <div className="truncate" style={{ fontWeight: weight ?? 900, fontSize: '1.5em' }}>
            {person}
          </div>
        </div>
      </div>
    );
  if (design === 'burst')
    return (
      <div className={CENTER} style={{ animation: pop }}>
        <div style={{ opacity: 0.9, fontSize: '.6em', color: accent2 }}>{p.text}</div>
        <div
          style={{
            fontWeight: weight ?? 900,
            fontSize: '1.7em',
            maxWidth: '100%',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            paddingBottom: '.1em',
            backgroundImage: `linear-gradient(90deg,${accent},${accent2})`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            WebkitTextFillColor: 'transparent',
            filter: `drop-shadow(0 0 10px ${accent})`,
          }}
        >
          {person}
        </div>
      </div>
    );
  return (
    <div className={CENTER} style={{ animation: pop }}>
      <div style={{ opacity: 0.85, fontSize: '.65em' }}>{p.text}</div>
      <div style={{ fontWeight: weight ?? 900, fontSize: '1.7em', color: accent2 }}>{person}</div>
    </div>
  );
}

function Quiz({
  el,
  bucket,
  look,
  design,
  editing,
  loadedAt,
  now,
}: {
  el: OverlayElement;
  bucket: Bucket;
  look: Look;
  design: string;
  editing: boolean;
  loadedAt: number;
  now: number;
}) {
  const p = el.props;
  const options = parseLines(p.lines);
  const right = (p.unit || '').trim().toLowerCase();
  const revealed = !editing && now - loadedAt >= p.seconds * 1000;
  const preview = editing && options.every((o) => own(bucket.words, o.key.toLowerCase()) === 0);
  const votes = options.map((o, i) =>
    preview ? [6, 3, 2, 1, 1, 1, 1, 1][i]! : own(bucket.words, o.key.toLowerCase()),
  );
  const total = votes.reduce((a, b) => a + b, 0);
  const { accent, accent2, weight } = look;
  const mark = (i: number) =>
    revealed && right ? (options[i]!.key.toLowerCase() === right ? '#22c55e' : '#ffffff55') : accent;
  const cards = design === 'cards';
  return (
    <div className="flex h-full flex-col gap-2 p-4">
      <div style={{ fontWeight: weight ?? 800 }}>{p.text}</div>
      <div className={cards ? 'grid flex-1 grid-cols-2 gap-2' : 'flex flex-1 flex-col gap-2'}>
        {options.map((o, i) => {
          const pct = total ? Math.round((votes[i]! / total) * 100) : 0;
          return cards ? (
            <div
              key={o.key}
              className="flex flex-col items-center justify-center rounded-xl text-center"
              style={{ background: `${mark(i)}33`, border: `3px solid ${mark(i)}` }}
            >
              <b style={{ color: accent2 }}>{o.key}</b>
              <span>{o.label}</span>
              <span style={{ fontSize: '.8em', opacity: 0.85 }}>{pct}%</span>
            </div>
          ) : (
            <div key={o.key} className="min-h-0 flex-1">
              <div className="flex justify-between gap-3" style={{ fontSize: '.8em' }}>
                <span className="truncate">
                  <b style={{ color: accent2 }}>{o.key}</b> {o.label}
                </span>
                <span>{pct}%</span>
              </div>
              <div style={{ height: 10, background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{ width: `${pct}%`, height: '100%', background: mark(i), transition: 'width .5s' }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: '.55em', opacity: 0.8 }}>
        {revealed
          ? right
            ? `Answer: ${options.find((o) => o.key.toLowerCase() === right)?.label ?? right}`
            : 'Time is up'
          : `Type your answer in chat. Answer in ${clock(Math.max(0, p.seconds * 1000 - (editing ? 0 : now - loadedAt)))}`}
      </div>
    </div>
  );
}

/** One piece of an overlay, drawn in the design the person chose. */
export function Content({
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
  const look: Look = { accent, accent2, weight };
  const design = designId(el.kind, p.design);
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
  const goalText = (v: number) => ({
    count: nice(v),
    target: nice(p.target),
    percent: `${Math.min(100, Math.round((v / p.target) * 100))}%`,
    left: nice(Math.max(0, p.target - v)),
  });
  const nothing = (o: object | undefined) => !o || Object.keys(o).length === 0;
  switch (el.kind) {
    case 'text': {
      const t: CSSProperties =
        design === 'outline'
          ? { WebkitTextStroke: `3px ${accent}`, paintOrder: 'stroke fill' }
          : design === 'gradient'
            ? {
                backgroundImage: `linear-gradient(90deg,${accent},${accent2})`,
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                WebkitTextFillColor: 'transparent',
              }
            : design === 'retro'
              ? { textShadow: `4px 4px 0 ${accent}, 8px 8px 0 ${accent2}` }
              : {};
      return (
        <div className={CENTER} style={{ whiteSpace: 'pre-wrap', fontWeight: 750, lineHeight: 1.15, ...t }}>
          {p.text}
        </div>
      );
    }
    case 'shape':
      return null;
    case 'image':
    case 'video': {
      const framed: CSSProperties =
        design === 'framed'
          ? { border: `6px solid ${accent}`, borderRadius: 16, padding: 6, background: '#0006' }
          : design === 'circle'
            ? { borderRadius: '50%', objectFit: 'cover', border: `4px solid ${accent}` }
            : design === 'polaroid'
              ? {
                  background: '#fff',
                  padding: '10px 10px 36px',
                  rotate: '-2deg',
                  boxShadow: '0 6px 18px #0008',
                  objectFit: 'cover',
                }
              : {};
      if (el.kind === 'image')
        return p.src ? (
          <img src={p.src} alt="" draggable={false} className="h-full w-full object-contain" style={framed} />
        ) : editing ? (
          <div className={CENTER}>Add an image address or file</div>
        ) : null;
      // Muted and looping so it can start by itself inside OBS. Only https addresses pass the schema.
      return /^https:\/\//.test(p.src) ? (
        <video
          src={p.src}
          muted
          loop
          autoPlay
          playsInline
          className="h-full w-full object-contain"
          style={framed}
        />
      ) : editing ? (
        <div className={CENTER}>Add a video address (https, .mp4 or .webm)</div>
      ) : null;
    }
    case 'counter':
      return (
        <StatCard
          label={p.text}
          value={p.format ? fillFormat(p.format, { count: nice(metric) }) : nice(metric)}
          design={design}
          look={look}
        />
      );
    case 'goal':
      return (
        <Progress
          fraction={metric / p.target}
          left={p.text}
          right={fillFormat(p.format || '{count} / {target}', goalText(metric))}
          design={design}
          look={look}
        />
      );
    case 'likeathon': {
      const l = live.likeathon,
        pr = likeProgress(l);
      return (
        <Progress
          fraction={pr.fraction}
          left={pr.next ? `${p.text}: ${pr.next.reward}` : `${p.text} complete`}
          right={`${l.likes} / ${pr.goal}`}
          design={design}
          look={look}
        />
      );
    }
    case 'recent':
      return (
        <StatCard
          label={p.text}
          value={
            bucket.recent[p.recent]
              ? fillFormat(p.format || '{user}', { user: bucket.recent[p.recent]! })
              : 'Waiting…'
          }
          design={design}
          look={look}
        />
      );
    case 'leaderboard': {
      const found = boardRows(bucket, p.board, p.limit);
      const max = Math.max(1, ...found.map((r) => r[1]));
      return (
        <Rows
          title={p.text}
          rows={found.map(([name, n], i) => ({
            id: name,
            left: `${i + 1}. ${name}`,
            right: n,
            fraction: n / max,
          }))}
          design={design}
          look={look}
          empty={p.board === 'likers' ? 'No likes yet' : 'No gifts yet'}
          editing={editing}
        />
      );
    }
    case 'chat': {
      const shown = bucket.chat.slice(-p.limit);
      const line = (c: (typeof shown)[number]) =>
        p.format ? (
          fillFormat(p.format, { user: c.user, message: c.text })
        ) : design === 'minimal' ? (
          <>
            <span style={{ opacity: 0.6 }}>{c.user}</span> {c.text}
          </>
        ) : (
          <>
            <b style={{ color: accent2 }}>{c.user}</b> {c.text}
          </>
        );
      const rise = editing ? undefined : 'ov-rise .35s both';
      return (
        <div className="flex h-full flex-col justify-end gap-1.5 overflow-hidden p-4">
          {bucket.chat.length === 0 && editing && <p style={{ opacity: 0.7 }}>Chat messages appear here</p>}
          {shown.map((c) => (
            <p
              key={c.id}
              className="shrink-0 break-words"
              style={{
                animation: rise,
                ...(design === 'bubbles'
                  ? {
                      background: '#ffffff1c',
                      borderRadius: 18,
                      padding: '6px 14px',
                      alignSelf: 'flex-start',
                      maxWidth: '92%',
                    }
                  : design === 'cards'
                    ? {
                        background: '#ffffff12',
                        borderLeft: `5px solid ${accent}`,
                        borderRadius: 8,
                        padding: '6px 12px',
                      }
                    : {}),
              }}
            >
              {line(c)}
            </p>
          ))}
        </div>
      );
    }
    case 'ticker': {
      const items = [
        p.text,
        bucket.recent.follow && `Latest follower: ${bucket.recent.follow}`,
        bucket.recent.subscription && `Latest subscriber: ${bucket.recent.subscription}`,
        bucket.recent.gift && `Latest gift: ${bucket.recent.gift}`,
      ].filter((x): x is string => Boolean(x));
      if (design === 'rotate') {
        const at = Math.floor(now / 3500) % Math.max(1, items.length);
        return (
          <div className="flex h-full items-center justify-center px-4 text-center">
            <div key={at} style={{ animation: editing ? undefined : 'ov-rise .5s both' }}>
              {items[editing ? 0 : at]}
            </div>
          </div>
        );
      }
      return (
        <div className="flex h-full items-center overflow-hidden">
          <div
            className="flex w-full items-center gap-6 whitespace-nowrap"
            style={{ animation: editing ? undefined : 'ov-ticker 18s linear infinite' }}
          >
            {design === 'chips'
              ? items.map((t, i) => (
                  <span
                    key={i}
                    className="rounded-full px-4 py-1"
                    style={{ background: `${accent}33`, border: `2px solid ${accent}` }}
                  >
                    {t}
                  </span>
                ))
              : items.join('     •     ')}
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
      const g = el.style.gradient;
      const grad = g ? `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})` : undefined;
      const burst = design === 'burst';
      const banner = design === 'banner';
      return (
        <div
          key={shown.id}
          className={banner ? 'flex h-full w-full items-center gap-5 text-left' : CENTER}
          style={{
            animation: `ov-${el.style.animation === 'none' ? (burst ? 'zoom' : 'fade') : el.style.animation} .5s both`,
            // Alerts saved before they could be styled have a clear fill and no border: keep their look.
            background: burst
              ? 'transparent'
              : el.style.background === 'transparent' && !el.style.borderWidth
                ? '#15131fee'
                : el.style.background,
            backgroundImage: burst ? undefined : grad,
            borderRadius: el.style.radius,
            border: burst ? 'none' : `${el.style.borderWidth || 3}px solid ${el.style.borderColor}`,
            padding: banner ? '12px 24px' : 20,
            overflow: 'hidden',
            filter: burst ? `drop-shadow(0 0 18px ${accent})` : undefined,
          }}
        >
          {shown.imageUrl && (
            <img
              src={shown.imageUrl}
              alt=""
              className={banner ? 'h-full w-auto shrink-0 object-contain' : 'min-h-0 flex-1 object-contain'}
            />
          )}
          <div className={banner ? 'min-w-0' : undefined}>
            <div style={{ ...big, fontSize: burst ? '2.2em' : '1.4em' }}>{shown.title}</div>
            <div>{shown.message}</div>
            {shown.source === 'demo' && <div style={{ fontSize: '.5em', color: '#fbbf24' }}>Demo event</div>}
          </div>
        </div>
      );
    }
    case 'countdown': {
      const left = Math.max(0, p.seconds * 1000 - (editing ? 0 : now - loadedAt));
      return <TimeCard label={p.text} text={clock(left)} design={design} look={look} />;
    }
    case 'subathon':
      return (
        <TimeCard label={p.text} text={clock(remaining(live.subathon, now))} design={design} look={look} />
      );
    case 'stopwatch': {
      const started = bucket.startedAt ? Date.parse(bucket.startedAt) : NaN;
      const ms = editing ? 5025000 : Number.isFinite(started) ? Math.max(0, now - started) : 0;
      return <TimeCard label={p.text} text={clock(ms)} design={design} look={look} />;
    }
    case 'clock': {
      const t = new Date(editing ? 1_700_000_000_000 : now).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: p.unit === '12h',
      });
      return <TimeCard label={p.text} text={t} design={design} look={look} />;
    }
    case 'wheel':
      return <WheelGraphic wheel={live.wheel} spin={live.lastSpin} design={design} />;
    case 'giftfeed': {
      const line = p.format || '{user} sent {gift} x{count}';
      return (
        <Rows
          title={p.text}
          rows={bucket.giftLog.slice(0, p.limit).map((g) => ({
            id: g.id,
            left: fillFormat(line, {
              user: g.user,
              gift: g.gift,
              count: g.count,
              amount: g.amount === undefined ? '' : nice(g.amount),
              unit: g.unit ?? '',
            }),
          }))}
          design={design}
          look={look}
          empty="Gifts show up here"
          editing={editing}
        />
      );
    }
    case 'giftcounter':
      return (
        <StatCard
          label={p.text}
          value={fillFormat(p.format || '{count}', { count: nice(jarValue), unit: p.unit ?? '' })}
          design={design}
          look={look}
        />
      );
    case 'viewers': {
      const counts = Object.values(bucket.viewers);
      const total = counts.reduce((a, b) => a + b, 0);
      const dot = (
        <span
          style={{
            display: 'inline-block',
            width: 12,
            height: 12,
            borderRadius: 99,
            background: counts.length ? '#ef4444' : '#9ca3af',
            animation: counts.length && !editing ? 'ov-live 1.6s infinite' : undefined,
          }}
        />
      );
      return (
        <StatCard
          label={
            design === 'badge' ? (
              p.text
            ) : (
              <span className="inline-flex items-center gap-2">
                {dot}
                {p.text}
              </span>
            )
          }
          value={counts.length ? fillFormat(p.format || '{count}', { count: nice(total) }) : '–'}
          design={design}
          look={look}
          live={counts.length > 0}
        />
      );
    }
    case 'coinjar': {
      const fraction = Math.min(1, jarValue / p.target);
      return (
        <div className="flex h-full flex-col items-center gap-1 p-3">
          <div style={{ fontWeight: weight ?? 800, textAlign: 'center' }}>{p.text}</div>
          <div className="min-h-0 flex-1" style={{ aspectRatio: '200 / 260' }}>
            <CoinJar
              fraction={fraction}
              color={accent}
              edge={accent2}
              drop={editing ? 0 : bumped}
              design={design}
            />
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
          mode={design}
          height={el.h}
        />
      );
    }
    case 'frame': {
      const bw = Math.max(1, el.style.borderWidth);
      const g = el.style.gradient ?? { from: accent, to: accent2, angle: 135 };
      const rad = (g.angle * Math.PI) / 180;
      const rx = Math.max(0, Math.min(el.style.radius, (el.w - bw) / 2, (el.h - bw) / 2));
      const arm = Math.min(el.w, el.h) * 0.18;
      const stroke = `url(#ring-${el.id})`;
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
            {design === 'corners' ? (
              <path
                d={`M${bw / 2},${arm} V${bw / 2} H${arm} M${el.w - arm},${bw / 2} H${el.w - bw / 2} V${arm} M${el.w - bw / 2},${el.h - arm} V${el.h - bw / 2} H${el.w - arm} M${arm},${el.h - bw / 2} H${bw / 2} V${el.h - arm}`}
                fill="none"
                stroke={stroke}
                strokeWidth={bw}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <>
                <rect
                  x={bw / 2}
                  y={bw / 2}
                  width={Math.max(1, el.w - bw)}
                  height={Math.max(1, el.h - bw)}
                  rx={rx}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={design === 'double' ? Math.max(1, bw * 0.4) : bw}
                />
                {design === 'double' && (
                  <rect
                    x={bw * 1.3}
                    y={bw * 1.3}
                    width={Math.max(1, el.w - bw * 2.6)}
                    height={Math.max(1, el.h - bw * 2.6)}
                    rx={Math.max(0, rx - bw)}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={Math.max(1, bw * 0.4)}
                  />
                )}
              </>
            )}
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
    case 'emojirain': {
      const emojis =
        typeof Intl !== 'undefined' && 'Segmenter' in Intl
          ? Array.from(
              new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(p.text || '❤️'),
              (s) => s.segment,
            ).filter((s) => s.trim())
          : Array.from(p.text || '❤️').filter((s) => s.trim());
      return (
        <EmojiRain
          count={metricOf(bucket, p)}
          emojis={emojis.slice(0, 20)}
          editing={editing}
          height={el.h}
          mode={design}
        />
      );
    }
    case 'topgift': {
      const g = bucket.topGift;
      return (
        <StatCard
          label={p.text}
          value={
            g
              ? fillFormat(p.format || '{user}: {gift} x{count}', {
                  user: g.user,
                  gift: g.gift,
                  count: g.count,
                  amount: g.amount === undefined ? '' : nice(g.amount),
                  unit: g.unit ?? '',
                })
              : 'Waiting…'
          }
          design={design === 'big' ? 'stack' : design}
          look={look}
        />
      );
    }
    case 'topstreak': {
      const g = bucket.topStreak;
      return (
        <StatCard
          label={p.text}
          value={
            g
              ? fillFormat(p.format || '{user}: {count}x {gift}', {
                  user: g.user,
                  gift: g.gift,
                  count: g.count,
                })
              : 'Waiting…'
          }
          design={design === 'big' ? 'stack' : design}
          look={look}
        />
      );
    }
    case 'podium': {
      const rows = boardRows(bucket, p.board, 3);
      const empty = p.board === 'likers' ? 'No likes yet' : 'No gifts yet';
      if (design === 'bars') {
        const max = Math.max(1, ...rows.map((r) => r[1]));
        return (
          <Rows
            title={p.text}
            rows={rows.map(([name, n], i) => ({
              id: name,
              left: `${i + 1}. ${name}`,
              right: n,
              fraction: n / max,
            }))}
            design="bars"
            look={look}
            empty={empty}
            editing={editing}
          />
        );
      }
      const heights = [100, 72, 54];
      const order = [1, 0, 2];
      const colors = [accent, accent2, '#c2410c'];
      return (
        <div className="flex h-full flex-col p-4">
          <div style={{ fontWeight: weight ?? 800, textAlign: 'center' }}>{p.text}</div>
          {rows.length === 0 ? (
            <p style={{ opacity: 0.7, textAlign: 'center' }}>{empty}</p>
          ) : (
            <div className="mt-2 flex min-h-0 flex-1 items-end justify-center gap-2">
              {order.map((i) => {
                const r = rows[i];
                return (
                  <div
                    key={i}
                    className="flex min-w-0 flex-1 flex-col items-center justify-end"
                    style={{ height: `${heights[i]}%` }}
                  >
                    {r &&
                      (design === 'orbs' ? (
                        <>
                          <div
                            className="flex aspect-square items-center justify-center rounded-full"
                            style={{
                              width: `${[100, 80, 66][i]}%`,
                              maxHeight: '70%',
                              background: `radial-gradient(circle at 30% 30%, ${colors[i]}, ${colors[i]}66)`,
                              fontWeight: 900,
                              fontSize: '1.4em',
                              boxShadow: `0 0 18px ${colors[i]}88`,
                            }}
                          >
                            {i + 1}
                          </div>
                          <div className="mt-1 max-w-full truncate" style={{ fontSize: '.8em' }}>
                            {r[0]}
                          </div>
                          <div style={{ fontSize: '.8em', fontWeight: 700 }}>{r[1]}</div>
                        </>
                      ) : (
                        <>
                          <div className="max-w-full truncate" style={{ fontSize: '.8em' }}>
                            {r[0]}
                          </div>
                          <div
                            className="flex w-full flex-1 items-start justify-center pt-1"
                            style={{
                              background: `linear-gradient(180deg,${colors[i]},${colors[i]}55)`,
                              borderRadius: '10px 10px 0 0',
                              fontWeight: 900,
                            }}
                          >
                            {i + 1}
                          </div>
                          <div style={{ fontSize: '.8em', fontWeight: 700 }}>{r[1]}</div>
                        </>
                      ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }
    case 'ring': {
      const v = editing ? Math.round(p.target * 0.66) : metricOf(bucket, p);
      const f = v / p.target;
      const text = (
        <>
          <div style={{ ...big, fontSize: '1.5em' }}>{fillFormat(p.format || '{percent}', goalText(v))}</div>
          <div style={{ fontSize: '.6em', opacity: 0.85 }}>{p.text}</div>
        </>
      );
      return design === 'arc' ? (
        <Gauge fraction={f} a={accent} b={accent2} id={el.id}>
          {text}
        </Gauge>
      ) : (
        <Ring fraction={f} a={accent} b={accent2} id={el.id} thick={design === 'donut'}>
          {text}
        </Ring>
      );
    }
    case 'battle': {
      const teams = parseLines(p.lines, 2).slice(0, 2);
      while (teams.length < 2)
        teams.push({ label: `Team ${teams.length + 1}`, key: String(teams.length + 1), word: '' });
      const sample = editing && bucket.totals.comments === 0 && nothing(bucket.said);
      const score = (key: string) => {
        const k = key.toLowerCase();
        if (sample) return k === teams[0]!.key.toLowerCase() ? 62 : 38;
        if (p.board === 'chatters') return own(bucket.words, k);
        const by = p.board === 'likers' ? bucket.likers : bucket.gifters;
        let sum = 0;
        for (const [user, word] of Object.entries(bucket.said ?? {})) if (word === k) sum += own(by, user);
        return sum;
      };
      const s = teams.map((t) => score(t.key));
      const total = s[0]! + s[1]!;
      const share = total ? s[0]! / total : 0.5;
      const what = p.board === 'chatters' ? 'members' : p.board === 'likers' ? 'likes' : 'gifts';
      const hint = (
        <div style={{ fontSize: '.55em', opacity: 0.75 }}>
          Type {teams[0]!.key} or {teams[1]!.key} in chat to join a team. Score: {what}.
        </div>
      );
      if (design === 'versus')
        return (
          <div className="flex h-full min-h-0 flex-col justify-center gap-1 overflow-hidden px-4">
            <div
              className="flex min-h-0 items-stretch gap-2"
              style={{ fontWeight: weight ?? 800, fontSize: '.85em' }}
            >
              <div
                className="flex flex-1 flex-col items-center rounded-xl py-1 leading-tight"
                style={{ background: `${accent}33`, border: `3px solid ${accent}` }}
              >
                <span className="max-w-full truncate px-2">{teams[0]!.label}</span>
                <b style={{ fontSize: '1.5em' }}>{nice(s[0]!)}</b>
              </div>
              <div className="flex items-center" style={{ opacity: 0.8 }}>
                {p.text}
              </div>
              <div
                className="flex flex-1 flex-col items-center rounded-xl py-1 leading-tight"
                style={{ background: `${accent2}33`, border: `3px solid ${accent2}` }}
              >
                <span className="max-w-full truncate px-2">{teams[1]!.label}</span>
                <b style={{ fontSize: '1.5em' }}>{nice(s[1]!)}</b>
              </div>
            </div>
            {hint}
          </div>
        );
      if (design === 'tug')
        return (
          <div className="flex h-full flex-col justify-center gap-2 px-6">
            <div className="flex justify-between gap-3" style={{ fontWeight: weight ?? 800 }}>
              <span style={{ color: accent }} className="truncate">
                {teams[0]!.label} {nice(s[0]!)}
              </span>
              <span style={{ color: accent2 }} className="truncate">
                {nice(s[1]!)} {teams[1]!.label}
              </span>
            </div>
            <div
              className="relative"
              style={{
                height: 12,
                background: `linear-gradient(90deg,${accent},${accent2})`,
                borderRadius: 99,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: `${share * 100}%`,
                  top: '50%',
                  width: 30,
                  height: 30,
                  marginLeft: -15,
                  marginTop: -15,
                  borderRadius: 99,
                  background: '#fff',
                  border: '4px solid #0f172a',
                  transition: 'left .5s',
                }}
              />
            </div>
            {hint}
          </div>
        );
      return (
        <div className="flex h-full flex-col justify-center gap-2 px-5">
          <div className="flex items-end justify-between gap-3" style={{ fontWeight: weight ?? 800 }}>
            <span style={{ color: accent }} className="truncate">
              {teams[0]!.label} <b style={{ fontSize: '1.3em' }}>{nice(s[0]!)}</b>
            </span>
            <span style={{ opacity: 0.7, fontSize: '.6em' }}>{p.text}</span>
            <span style={{ color: accent2 }} className="truncate">
              <b style={{ fontSize: '1.3em' }}>{nice(s[1]!)}</b> {teams[1]!.label}
            </span>
          </div>
          <div
            className="flex"
            style={{ height: '28%', background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}
          >
            <div style={{ width: `${share * 100}%`, background: accent, transition: 'width .5s' }} />
            <div style={{ flex: 1, background: accent2 }} />
          </div>
          {hint}
        </div>
      );
    }
    case 'auction':
      return (
        <Auction
          el={el}
          bucket={bucket}
          look={look}
          design={design}
          editing={editing}
          loadedAt={loadedAt}
          now={now}
        />
      );
    case 'throne': {
      const rows = boardRows(bucket, p.board, 2);
      const king = rows[0] ?? (editing ? (['Viewer name', 12] as const) : null);
      const next = rows[1];
      const need = king && next ? king[1] - next[1] + 1 : null;
      const gap = king && next && (
        <div style={{ fontSize: '.55em', opacity: 0.85 }}>
          {next[0]} needs {need} more to take it
        </div>
      );
      if (design === 'banner')
        return (
          <div className="flex h-full items-center gap-4 px-6">
            <Crown color={accent} />
            <div className="min-w-0">
              <div style={{ opacity: 0.8, fontSize: '.55em' }}>{p.text}</div>
              <div className="truncate" style={{ fontWeight: weight ?? 900, color: accent }}>
                {king ? king[0] : 'The throne is empty'}
              </div>
              {gap}
            </div>
          </div>
        );
      return (
        <div className={CENTER}>
          {design === 'crown' && <Crown color={accent} />}
          <div style={{ opacity: 0.8, fontSize: '.65em' }}>{p.text}</div>
          <div style={{ fontWeight: weight ?? 900, color: accent }}>
            {king ? king[0] : 'The throne is empty'}
          </div>
          {design === 'crown' && gap}
        </div>
      );
    }
    case 'poll': {
      const options = parseLines(p.lines);
      const votes = options.map((o) => own(bucket.words, o.key.toLowerCase()));
      const preview = editing && votes.every((v) => v === 0);
      const shownVotes = preview ? options.map((_, i) => [8, 5, 3, 2, 1, 1, 1, 1][i]!) : votes;
      const total = shownVotes.reduce((a, b) => a + b, 0);
      const lead = Math.max(...shownVotes);
      const pct = (i: number) => (total ? (shownVotes[i]! / total) * 100 : 0);
      const fill = (i: number) =>
        shownVotes[i] === lead && lead > 0 ? `linear-gradient(90deg,${accent},${accent2})` : '#ffffff66';
      const foot = (
        <div style={{ fontSize: '.55em', opacity: 0.75 }}>
          {total} {total === 1 ? 'vote' : 'votes'}. Type the number or word in chat.
        </div>
      );
      if (design === 'columns')
        return (
          <div className="flex h-full flex-col gap-2 p-4">
            <div style={{ fontWeight: weight ?? 800 }}>{p.text}</div>
            <div className="flex min-h-0 flex-1 items-end gap-3">
              {options.map((o, i) => (
                <div key={o.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                  <span style={{ fontSize: '.8em' }}>{Math.round(pct(i))}%</span>
                  <div
                    style={{
                      width: '100%',
                      height: `${Math.max(3, pct(i))}%`,
                      background: fill(i),
                      borderRadius: '8px 8px 0 0',
                      transition: 'height .5s',
                    }}
                  />
                  <span className="max-w-full truncate" style={{ fontSize: '.8em' }}>
                    <b style={{ color: accent2 }}>{o.key}</b> {o.label}
                  </span>
                </div>
              ))}
            </div>
            {foot}
          </div>
        );
      if (design === 'pills')
        return (
          <div className="flex h-full flex-col gap-2 p-4">
            <div style={{ fontWeight: weight ?? 800 }}>{p.text}</div>
            {options.map((o, i) => (
              <div
                key={o.key}
                className="flex min-h-0 flex-1 items-center justify-between gap-3 px-4"
                style={{
                  borderRadius: 99,
                  border: `2px solid ${accent}`,
                  background: `linear-gradient(90deg,${accent}77 ${pct(i)}%,#ffffff12 ${pct(i)}%)`,
                  transition: 'background .5s',
                }}
              >
                <span className="truncate">
                  <b style={{ color: accent2 }}>{o.key}</b> {o.label}
                </span>
                <b>{Math.round(pct(i))}%</b>
              </div>
            ))}
            {foot}
          </div>
        );
      return (
        <div className="flex h-full flex-col gap-2 p-4">
          <div style={{ fontWeight: weight ?? 800 }}>{p.text}</div>
          {options.map((o, i) => (
            <div key={o.key} className="min-h-0 flex-1">
              <div className="flex justify-between gap-3" style={{ fontSize: '.8em' }}>
                <span className="truncate">
                  <b style={{ color: accent2 }}>{o.key}</b> {o.label}
                </span>
                <span>{Math.round(pct(i))}%</span>
              </div>
              <div style={{ height: 10, background: '#ffffff22', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${pct(i)}%`,
                    height: '100%',
                    background: fill(i),
                    transition: 'width .5s',
                  }}
                />
              </div>
            </div>
          ))}
          {foot}
        </div>
      );
    }
    case 'bossbar':
      return <BossBar el={el} bucket={bucket} look={look} design={design} editing={editing} />;
    case 'socials': {
      const rows = (p.lines ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 6)
        .map((l) => {
          const [label, ...rest] = l.split('|');
          return { label: label!.trim(), handle: rest.join('|').trim() };
        });
      if (design === 'inline')
        return (
          <div className="flex h-full flex-wrap items-center justify-center gap-x-6 gap-y-1 px-4">
            {rows.map((r) => (
              <span key={r.label + r.handle}>
                <b style={{ color: accent }}>{r.label}</b> {r.handle}
              </span>
            ))}
          </div>
        );
      if (design === 'chips')
        return (
          <div className="flex h-full flex-col justify-center gap-2 p-4">
            {p.text && <div style={{ fontWeight: weight ?? 800, color: accent2 }}>{p.text}</div>}
            <div className="flex flex-wrap gap-2">
              {rows.map((r) => (
                <span
                  key={r.label + r.handle}
                  className="rounded-full px-3 py-1"
                  style={{ background: `${accent}33`, border: `2px solid ${accent}` }}
                >
                  <b>{r.label}</b> {r.handle}
                </span>
              ))}
            </div>
          </div>
        );
      return (
        <div className="flex h-full flex-col justify-center gap-1.5 p-4">
          {p.text && <div style={{ fontWeight: weight ?? 800, color: accent2 }}>{p.text}</div>}
          {rows.map((r) => (
            <div key={r.label + r.handle} className="flex items-baseline gap-3">
              <span style={{ color: accent, fontWeight: 800 }}>{r.label}</span>
              <span className="truncate">{r.handle}</span>
            </div>
          ))}
        </div>
      );
    }
    case 'lastlist':
      return (
        <Rows
          title={p.text}
          rows={(bucket.recentLog?.[p.recent] ?? []).slice(0, p.limit).map((n) => ({ id: n, left: n }))}
          design={design}
          look={look}
          empty="Waiting…"
          editing={editing}
        />
      );
    case 'eventlog':
      return (
        <Rows
          title={p.text}
          rows={(bucket.activity ?? [])
            .slice(0, p.limit)
            .map((a) => ({ id: a.id, left: `${a.user} ${a.text}` }))}
          design={design}
          look={look}
          empty="Events show up here"
          editing={editing}
        />
      );
    case 'metrics': {
      const viewers = Object.values(bucket.viewers).reduce((a, b) => a + b, 0);
      const cells: [string, string][] = [
        ['Viewers', Object.keys(bucket.viewers).length ? nice(viewers) : '–'],
        ['Likes', nice(bucket.totals.likes)],
        ['Gifts', nice(bucket.totals.gifts)],
        ['Follows', nice(bucket.totals.follows)],
        ['Shares', nice(bucket.totals.shares)],
        ['Comments', nice(bucket.totals.comments)],
      ];
      if (design === 'list')
        return (
          <div className="h-full overflow-hidden" style={{ fontSize: '.78em' }}>
            <Rows
              title={p.text}
              rows={cells.map(([l, v]) => ({ id: l, left: l, right: v }))}
              design="compact"
              look={look}
              empty=""
              editing={editing}
            />
          </div>
        );
      if (design === 'strip')
        return (
          <div className="flex h-full items-center justify-around gap-4 px-4">
            {cells.map(([l, v]) => (
              <span key={l} className="text-center">
                <b style={{ fontSize: '1.2em', color: accent2 }}>{v}</b>
                <span style={{ display: 'block', fontSize: '.55em', opacity: 0.8 }}>{l}</span>
              </span>
            ))}
          </div>
        );
      return (
        <div className="flex h-full flex-col gap-2 p-3">
          {p.text && <div style={{ fontWeight: weight ?? 800 }}>{p.text}</div>}
          <div className="grid min-h-0 flex-1 grid-cols-3 gap-2">
            {cells.map(([l, v]) => (
              <div
                key={l}
                className="flex flex-col items-center justify-center rounded-lg"
                style={{ background: '#ffffff12', borderTop: `4px solid ${accent}` }}
              >
                <b style={{ fontSize: '1.2em' }}>{v}</b>
                <span style={{ fontSize: '.55em', opacity: 0.8 }}>{l}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'hype': {
      const f = editing ? 0.7 : hype(bucket, now);
      const level = f >= 0.85 ? 'Legendary' : f >= 0.6 ? 'On fire' : f >= 0.3 ? 'Warming up' : 'Calm';
      if (design === 'gauge')
        return (
          <Gauge fraction={f} a={accent} b={accent2} id={el.id}>
            <div style={{ fontWeight: weight ?? 800, fontSize: '.7em', lineHeight: 1.1 }}>{level}</div>
            <div style={{ fontSize: '.45em', opacity: 0.85 }}>{p.text}</div>
          </Gauge>
        );
      return (
        <Progress
          fraction={f}
          left={`${p.text}: ${level}`}
          right={`${Math.round(f * 100)}%`}
          design={design}
          look={look}
        />
      );
    }
    case 'quiz':
      return (
        <Quiz
          el={el}
          bucket={bucket}
          look={look}
          design={design}
          editing={editing}
          loadedAt={loadedAt}
          now={now}
        />
      );
    case 'plinko':
      return (
        <div className="flex h-full flex-col items-center gap-1 p-3">
          {p.text && <div style={{ fontWeight: weight ?? 800 }}>{p.text}</div>}
          <div className="min-h-0 w-full flex-1">
            <Plinko
              count={metricOf(bucket, p)}
              colors={[accent, accent2]}
              editing={editing}
              dense={design === 'dense'}
            />
          </div>
        </div>
      );
    case 'giveaway': {
      const r = editing
        ? { open: true, keyword: '!enter', entries: 12, winner: null, source: 'demo' as const }
        : live.raffle;
      const line = r.winner
        ? `Winner: ${r.winner}`
        : r.open
          ? `Type ${r.keyword} to enter`
          : 'No giveaway right now';
      const sub = r.winner ? 'Congratulations!' : r.open ? `${r.entries} entered` : 'Check back soon';
      if (design === 'banner')
        return (
          <div className="flex h-full items-center justify-between gap-4 px-6">
            <b className="shrink-0" style={{ color: accent2 }}>
              {p.text}
            </b>
            <span className="min-w-0 truncate">{line}</span>
            <span className="shrink-0 whitespace-nowrap" style={{ opacity: 0.85, fontSize: '.8em' }}>
              {sub}
            </span>
          </div>
        );
      if (design === 'ticket')
        return (
          <div
            className={CENTER}
            style={{
              border: `3px dashed ${accent}`,
              borderRadius: 14,
              margin: 8,
              height: 'calc(100% - 16px)',
              width: 'calc(100% - 16px)',
            }}
          >
            <div style={{ fontSize: '.6em', letterSpacing: 2, opacity: 0.8 }}>{p.text}</div>
            <div style={{ fontWeight: weight ?? 900, color: accent }}>{line}</div>
            <div style={{ fontSize: '.7em' }}>{sub}</div>
          </div>
        );
      return (
        <div className={CENTER}>
          <div style={{ opacity: 0.85, fontSize: '.7em' }}>{p.text}</div>
          <div style={{ fontWeight: weight ?? 800, color: accent2 }}>{line}</div>
          <div style={{ fontSize: '.7em' }}>{sub}</div>
        </div>
      );
    }
    case 'itemshop':
      return (
        <ItemShop
          shop={live.shop}
          design={design}
          look={look}
          title={p.text}
          footer={(p.unit ?? '').trim() || DEFAULT_FOOTER}
          limit={p.limit}
          now={now}
          editing={editing}
        />
      );
    case 'giftqueue':
      return (
        <GiftQueue
          shop={live.shop}
          design={design}
          look={look}
          title={p.text}
          limit={p.limit}
          editing={editing}
        />
      );
    case 'vbucks':
      return (
        <VBucks shop={live.shop} design={design} look={look} title={p.text} now={now} editing={editing} />
      );
    case 'giftanim':
      return (
        <GiftAnimation
          shop={live.shop}
          design={design}
          look={look}
          title={p.text}
          now={now}
          editing={editing}
        />
      );
    case 'recentgifts':
      return (
        <RecentGifts
          shop={live.shop}
          design={design}
          look={look}
          title={p.text}
          limit={p.limit}
          editing={editing}
        />
      );
    case 'viewerpick':
      return (
        <ViewerPick shop={live.shop} design={design} look={look} title={p.text} now={now} editing={editing} />
      );
    case 'friendreq':
      return (
        <FriendRequests
          shop={live.shop}
          design={design}
          look={look}
          title={p.text}
          limit={p.limit}
          editing={editing}
          now={now}
        />
      );
    case 'scene': {
      const subs = (p.lines ?? '').split('\n').filter((l) => l.trim());
      const line = (
        <div
          style={{
            height: 6,
            width: design === 'split' ? 6 : 140,
            background: `linear-gradient(90deg,${accent},${accent2})`,
            borderRadius: 99,
            transformOrigin: 'left',
            animation: editing ? undefined : 'ov-line .8s both',
            alignSelf: design === 'split' ? 'stretch' : undefined,
          }}
        />
      );
      if (design === 'split')
        return (
          <div className="flex h-full items-center gap-6 px-8">
            <div style={{ fontWeight: weight ?? 900, fontSize: '1.4em', lineHeight: 1.05 }}>{p.text}</div>
            {line}
            <div className="min-w-0" style={{ opacity: 0.9 }}>
              {subs.map((s) => (
                <div key={s}>{s}</div>
              ))}
            </div>
          </div>
        );
      return (
        <div
          className={`flex h-full flex-col justify-center gap-3 px-8 ${design === 'left' ? 'items-start text-left' : 'items-center text-center'}`}
        >
          <div style={{ fontWeight: weight ?? 900, fontSize: '1.5em', lineHeight: 1.05 }}>{p.text}</div>
          {line}
          {subs.map((s) => (
            <div key={s} style={{ opacity: 0.9 }}>
              {s}
            </div>
          ))}
        </div>
      );
    }
    case 'nowplaying': {
      const [song = 'Song title', artist = ''] = (p.lines ?? '')
        .split('\n')[0]!
        .split('|')
        .map((x) => x.trim());
      const bars = (
        <div className="flex h-8 items-end gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              style={{
                width: 6,
                height: '100%',
                background: accent,
                borderRadius: 2,
                transformOrigin: 'bottom',
                animation: editing ? undefined : `ov-eq ${0.7 + i * 0.15}s ease-in-out ${i * 0.1}s infinite`,
                transform: editing ? `scaleY(${0.4 + i * 0.15})` : undefined,
              }}
            />
          ))}
        </div>
      );
      if (design === 'vinyl')
        return (
          <div className="flex h-full items-center gap-4 px-4">
            <div
              style={{
                height: '86%',
                aspectRatio: '1',
                borderRadius: '50%',
                background: `radial-gradient(circle, ${accent} 0 16%, #111 17% 38%, #222 39% 41%, #111 42% 100%)`,
                animation: editing ? undefined : 'ov-spin 4s linear infinite',
                boxShadow: `0 0 14px ${accent}66`,
                flexShrink: 0,
              }}
            />
            <div className="min-w-0">
              <div style={{ opacity: 0.8, fontSize: '.55em' }}>{p.text}</div>
              <div className="truncate" style={{ fontWeight: weight ?? 800 }}>
                {song}
              </div>
              <div className="truncate" style={{ opacity: 0.85, fontSize: '.75em' }}>
                {artist}
              </div>
            </div>
          </div>
        );
      if (design === 'slim')
        return (
          <div className="flex h-full items-center gap-3 px-5">
            {bars}
            <span className="truncate">
              <b>{song}</b>
              {artist && <span style={{ opacity: 0.8 }}> – {artist}</span>}
            </span>
          </div>
        );
      return (
        <div className="flex h-full items-center gap-4 px-5">
          {bars}
          <div className="min-w-0">
            <div style={{ opacity: 0.8, fontSize: '.55em' }}>{p.text}</div>
            <div className="truncate" style={{ fontWeight: weight ?? 800 }}>
              {song}
            </div>
            <div className="truncate" style={{ opacity: 0.85, fontSize: '.75em' }}>
              {artist}
            </div>
          </div>
        </div>
      );
    }
    case 'scoreboard': {
      const rows = parseLines(p.lines, 6).map((l) => ({
        label: l.label,
        value: Object.hasOwn(counters, l.word || l.key) ? counters[l.word || l.key]! : 0,
      }));
      if (design === 'tiles')
        return (
          <div className="grid h-full grid-cols-2 gap-2 p-3">
            {rows.map((r) => (
              <div
                key={r.label}
                className="flex flex-col items-center justify-center rounded-lg"
                style={{ background: '#ffffff12', borderTop: `4px solid ${accent}` }}
              >
                <b style={{ fontSize: '1.4em' }}>{nice(r.value)}</b>
                <span style={{ fontSize: '.6em', opacity: 0.85 }}>{r.label}</span>
              </div>
            ))}
          </div>
        );
      if (design === 'versus' && rows.length >= 2)
        return (
          <div className="flex h-full items-center justify-around gap-3 px-4">
            <div className="text-center">
              <div style={{ color: accent, fontSize: '.7em' }}>{rows[0]!.label}</div>
              <b style={{ fontSize: '2.2em' }}>{nice(rows[0]!.value)}</b>
            </div>
            <span style={{ opacity: 0.7 }}>{p.text || 'vs'}</span>
            <div className="text-center">
              <div style={{ color: accent2, fontSize: '.7em' }}>{rows[1]!.label}</div>
              <b style={{ fontSize: '2.2em' }}>{nice(rows[1]!.value)}</b>
            </div>
          </div>
        );
      return (
        <Rows
          title={p.text}
          rows={rows.map((r) => ({ id: r.label, left: r.label, right: nice(r.value) }))}
          design="plain"
          look={look}
          empty="Add lines like: Wins | wins"
          editing={editing}
        />
      );
    }
    case 'spotlight':
      return <Spotlight el={el} bucket={bucket} look={look} design={design} editing={editing} />;
  }
}

export type { ReactNode, Row };
