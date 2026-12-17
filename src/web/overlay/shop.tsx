import type { CSSProperties } from 'react';
import type { ShopItem, ShopView, Rarity } from '../../core/games/shop.ts';
import { CENTER, nice, type Look } from './parts.tsx';

/** Rarity colours: a light and a dark shade for the tile, in the usual game order from grey to orange. */
const RARITY: Record<Rarity, [string, string]> = {
  common: ['#b4bcc8', '#4c5565'],
  uncommon: ['#7be15a', '#1f6b2a'],
  rare: ['#4cc2ff', '#16478f'],
  epic: ['#d27bff', '#5b1f9a'],
  legendary: ['#ffb347', '#9a4d12'],
  series: ['#3df0e0', '#0f6c78'],
};
const GLYPH: Record<string, string> = {
  outfit: '🧑‍🎤',
  pickaxe: '⛏️',
  glider: '🪂',
  emote: '💃',
  wrap: '🎨',
  'back bling': '🎒',
  bundle: '🎁',
};
const glyphOf = (t: string) => GLYPH[t.toLowerCase()] ?? '⭐';
export const DEFAULT_FOOTER = 'Fan overlay · not connected to Fortnite';
const SAMPLE_REQUESTS = [
  { name: 'alex_tv', epic: 'AlexPlays' },
  { name: 'sam77', epic: 'Sam_77' },
  { name: 'jordan', epic: 'JordanRift' },
  { name: 'riley', epic: 'RileyOnTop' },
];
const SAMPLE_QUEUE = [
  { to: 'alex_tv', epic: 'AlexPlays', item: 'Sample Outfit' },
  { to: 'sam77', epic: 'Sam_77', item: 'Sample Emote' },
  { to: 'jordan', epic: 'JordanRift', item: 'Sample Pickaxe' },
];

/** A gold coin that stands for the shop's currency. It is a plain drawing, not any game's own icon. */
const Coin = ({ size = '1em' }: { size?: string }) => (
  <span
    aria-hidden
    style={{
      display: 'inline-block',
      width: size,
      height: size,
      borderRadius: '50%',
      background: 'radial-gradient(circle at 35% 30%, #fff3b0, #f6b81c 55%, #a8700a)',
      boxShadow: 'inset 0 0 0 .08em #7a4d05',
      verticalAlign: '-.12em',
    }}
  />
);

function Tile({ item, n, currency, big }: { item: ShopItem; n: number; currency: string; big?: boolean }) {
  const [light, dark] = RARITY[item.rarity];
  return (
    <div
      className="relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      style={{
        borderRadius: '.5em',
        background: `linear-gradient(160deg, ${light}, ${dark})`,
        boxShadow: `inset 0 0 0 .1em ${light}, 0 .15em .5em #0008`,
      }}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className={CENTER}
          style={{
            position: 'absolute',
            inset: 0,
            fontSize: big ? '5em' : '2.6em',
            background: `radial-gradient(circle at 50% 40%, #fff6, transparent 65%)`,
          }}
        >
          {glyphOf(item.type)}
        </div>
        {item.image && (
          <img
            src={item.image}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e: { currentTarget: { style: { display: string } } }) => {
              e.currentTarget.style.display = 'none';
            }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        )}
        <span
          style={{
            position: 'absolute',
            left: '.3em',
            top: '.25em',
            fontSize: '.55em',
            fontWeight: 900,
            background: '#000a',
            borderRadius: '.4em',
            padding: '.05em .4em',
          }}
        >
          #{n}
        </span>
      </div>
      <div style={{ background: '#0d1530e6', padding: '.2em .4em' }}>
        <div
          className="truncate"
          style={{
            fontWeight: 900,
            fontStyle: 'italic',
            fontSize: big ? '1em' : '.62em',
            textTransform: 'uppercase',
          }}
        >
          {item.name}
        </div>
        <div style={{ fontSize: big ? '.8em' : '.55em', fontWeight: 800, color: '#ffe38a' }}>
          <Coin /> {nice(item.price)}
          <span className="sr-only"> {currency}</span>
        </div>
      </div>
    </div>
  );
}

const pageOf = (now: number, total: number, size: number, editing: boolean) =>
  editing || total <= size ? 0 : Math.floor(now / 7000) % Math.ceil(total / size);

function Ribbon({ shop, now }: { shop: ShopView; now: number }) {
  const g = shop.gifts[0];
  const fresh = g && now - g.at < 5 * 60_000;
  const text = fresh
    ? `🎁 ${g.to} was gifted ${g.item}`
    : shop.open
      ? 'Type !friend YourFortniteName, then !gift 1'
      : 'The shop is closed right now';
  return (
    <div
      className="truncate"
      style={{ fontSize: '.55em', fontWeight: 700, opacity: 0.95 }}
      data-testid="shop-ribbon"
    >
      {text}
    </div>
  );
}

export function ItemShop({
  shop,
  design,
  look,
  title,
  footer,
  limit,
  now,
  editing,
}: {
  shop: ShopView;
  design: string;
  look: Look;
  title: string;
  footer: string;
  limit: number;
  now: number;
  editing: boolean;
}) {
  const items = shop.items;
  const size = design === 'featured' ? 1 : design === 'list' ? Math.max(1, Math.min(limit, 8)) : limit;
  const page = pageOf(now, items.length, size, editing);
  const shown = items.slice(page * size, page * size + size);
  const cols = size <= 3 ? Math.max(1, size) : size <= 6 ? 3 : size <= 8 ? 4 : 5;
  const rows = Math.ceil(size / cols);
  const head = (
    <div className="flex shrink-0 items-center justify-between gap-3">
      <div
        style={{
          fontWeight: look.weight ?? 900,
          fontStyle: 'italic',
          textTransform: 'uppercase',
          fontSize: '1.1em',
          letterSpacing: 1,
        }}
      >
        {title}
        {shown[0]?.section && (
          <span
            style={{
              marginLeft: '.6em',
              fontSize: '.5em',
              background: look.accent,
              color: '#08122e',
              borderRadius: '.3em',
              padding: '.1em .6em',
              verticalAlign: '.2em',
            }}
          >
            {shown[0].section}
          </span>
        )}
      </div>
      <div
        style={{
          background: '#0d1530cc',
          borderRadius: 99,
          padding: '.1em .7em',
          fontSize: '.75em',
          fontWeight: 800,
          boxShadow: `inset 0 0 0 .1em ${look.accent}`,
        }}
      >
        <Coin /> {nice(shop.balance)} {shop.currency}
      </div>
    </div>
  );
  const foot = (
    <div className="shrink-0">
      <Ribbon shop={shop} now={now} />
      <div style={{ fontSize: '.45em', opacity: 0.7 }}>{footer}</div>
    </div>
  );
  let body;
  if (!items.length) {
    body = <div className={CENTER}>No items in the shop yet</div>;
  } else if (design === 'list') {
    body = (
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
        {shown.map((it, i) => {
          const [light, dark] = RARITY[it.rarity];
          return (
            <div
              key={page * size + i}
              className="flex min-h-0 flex-1 items-center gap-3 overflow-hidden px-2"
              style={{
                borderRadius: '.4em',
                background: `linear-gradient(90deg, ${dark}, #0d1530cc)`,
                borderLeft: `.25em solid ${light}`,
                fontSize: '.8em',
              }}
            >
              <b style={{ opacity: 0.7 }}>#{page * size + i + 1}</b>
              <span style={{ fontSize: '1.3em' }}>{glyphOf(it.type)}</span>
              <span className="min-w-0 flex-1 truncate" style={{ fontWeight: 800, fontStyle: 'italic' }}>
                {it.name}
              </span>
              <span style={{ color: '#ffe38a', fontWeight: 800 }}>
                <Coin /> {nice(it.price)}
              </span>
            </div>
          );
        })}
      </div>
    );
  } else if (design === 'featured') {
    const it = shown[0]!;
    const next = [1, 2, 3, 4].map((o) => items[(page + o) % items.length]!).filter((x) => x !== it);
    body = (
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="min-h-0 flex-[3]">
          <Tile item={it} n={page + 1} currency={shop.currency} big />
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden" style={{ fontSize: '.8em' }}>
          {next.slice(0, 3).map((x, i) => (
            <div key={i} className="min-h-0 flex-1">
              <Tile item={x} n={((page + i + 1) % items.length) + 1} currency={shop.currency} />
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    const style: CSSProperties = {
      display: 'grid',
      gap: '.4em',
      gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
      gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
    };
    body = (
      <div className="min-h-0 flex-1" style={style}>
        {shown.map((it, i) => (
          <Tile key={page * size + i} item={it} n={page * size + i + 1} currency={shop.currency} />
        ))}
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col gap-2 overflow-hidden p-3">
      {head}
      {body}
      {foot}
    </div>
  );
}

const initial = (n: string) => n.slice(0, 1).toUpperCase();
function Avatar({ name, look }: { name: string; look: Look }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center"
      style={{
        width: '1.7em',
        height: '1.7em',
        borderRadius: '50%',
        background: `linear-gradient(135deg, ${look.accent}, ${look.accent2})`,
        fontWeight: 900,
      }}
    >
      {initial(name)}
    </span>
  );
}

interface Row {
  key: string;
  epic: string;
  who: string;
  note: string;
  /** True for something already done, drawn with a green tick. */
  done?: boolean;
}
/** The shared look of the two waiting lists: friend requests to send, and gifts to send. */
function Waiting({
  rows,
  count,
  design,
  look,
  title,
  limit,
  empty,
  foot,
}: {
  rows: Row[];
  count: number;
  design: string;
  look: Look;
  title: string;
  limit: number;
  empty: string;
  foot: string;
}) {
  const shown = rows.slice(0, limit);
  if (design === 'toast') {
    const r = shown[0];
    return (
      <div className="flex h-full w-full items-center gap-3 px-4">
        {r ? (
          <>
            <Avatar name={r.epic} look={look} />
            <div className="min-w-0">
              <div className="truncate" style={{ fontWeight: 800 }}>
                {r.epic}
              </div>
              <div
                className="truncate"
                style={{
                  fontSize: '.6em',
                  opacity: 0.9,
                  ...(r.done ? { color: '#7be15a', fontWeight: 800 } : {}),
                }}
              >
                {r.done ? 'Friend request sent' : r.note}
                {count > 1 ? ` (+${count - 1} more)` : ''}
              </div>
            </div>
          </>
        ) : (
          <div style={{ fontSize: '.7em', opacity: 0.8 }}>{empty}</div>
        )}
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col gap-1 overflow-hidden p-3">
      <div className="flex shrink-0 items-baseline justify-between">
        <b style={{ fontStyle: 'italic', textTransform: 'uppercase' }}>{title}</b>
        <span style={{ fontSize: '.6em', opacity: 0.8 }}>{count} waiting</span>
      </div>
      {shown.length ? (
        shown.map((r, i) => (
          <div
            key={`${r.key}${i}`}
            className="flex min-h-0 shrink-0 items-center gap-2 overflow-hidden"
            style={{
              fontSize: '.8em',
              ...(design === 'cards'
                ? { background: '#ffffff1f', borderRadius: '.5em', padding: '.05em .5em' }
                : { borderTop: i ? '1px solid #ffffff22' : undefined, paddingTop: i ? '.15em' : 0 }),
            }}
          >
            <Avatar name={r.epic} look={look} />
            <span className="min-w-0 flex-1">
              <span className="block truncate" style={{ fontWeight: 800 }}>
                {r.epic}
              </span>
              <span className="block truncate" style={{ fontSize: '.6em', opacity: 0.75 }}>
                {r.who}
              </span>
            </span>
            <span
              className="shrink-0"
              style={{
                fontSize: '.65em',
                opacity: 0.95,
                ...(r.done ? { color: '#7be15a', fontWeight: 800 } : {}),
              }}
            >
              {r.note}
            </span>
          </div>
        ))
      ) : (
        <div className={CENTER} style={{ fontSize: '.7em', opacity: 0.8 }}>
          {empty}
        </div>
      )}
      <div className="mt-auto shrink-0" style={{ fontSize: '.55em', opacity: 0.8 }}>
        {foot}
      </div>
    </div>
  );
}

const SENT_FOR_MS = 5 * 60_000;
export function FriendRequests({
  shop,
  design,
  look,
  title,
  limit,
  editing,
  now,
}: {
  shop: ShopView;
  design: string;
  look: Look;
  title: string;
  limit: number;
  editing: boolean;
  now: number;
}) {
  const sample = editing && !shop.requests.length;
  const pending = sample ? SAMPLE_REQUESTS : shop.requests;
  // Requests the streamer has marked as sent stay on the list for a few minutes, with a tick.
  const sent = editing && !shop.sent.length ? [{ epic: 'MayaPlays', at: now }] : shop.sent;
  const recent = sent.filter((x) => now - x.at < SENT_FOR_MS);
  const friends = editing && !shop.friendCount ? 3 : shop.friendCount;
  const rows: Row[] = [
    ...recent.map((x) => ({
      key: `sent-${x.epic}`,
      epic: x.epic,
      who: 'friend request sent',
      note: '✓ sent',
      done: true,
    })),
    ...pending.map((r) => ({
      key: r.epic,
      epic: r.epic,
      who: `chat name ${r.name}`,
      note: 'wants to be friends',
      done: false,
    })),
  ];
  return (
    <Waiting
      rows={rows}
      count={sample ? SAMPLE_REQUESTS.length : shop.requestCount}
      design={design}
      look={look}
      title={title}
      limit={limit}
      empty={shop.open ? 'Type !friend YourFortniteName' : 'Friend requests are closed'}
      foot={`${friends} ${friends === 1 ? 'friend' : 'friends'}`}
    />
  );
}

export function GiftQueue({
  shop,
  design,
  look,
  title,
  limit,
  editing,
}: {
  shop: ShopView;
  design: string;
  look: Look;
  title: string;
  limit: number;
  editing: boolean;
}) {
  const sample = editing && !shop.queue.length;
  const list: ShopView['queue'] = sample ? SAMPLE_QUEUE : shop.queue;
  return (
    <Waiting
      rows={list.map((q, i) => ({
        key: `${q.epic}${i}`,
        epic: q.epic,
        who: q.tag ? `${q.item} · ${q.tag}` : q.item,
        note: `#${i + 1} in line`,
      }))}
      count={sample ? SAMPLE_QUEUE.length : shop.queueCount}
      design={design}
      look={look}
      title={title}
      limit={limit}
      empty={
        !shop.open
          ? 'The shop is closed right now'
          : shop.queueFor === 'subscribers'
            ? 'Subscribers can type !gift 1'
            : shop.queueFor === 'followers'
              ? 'Followers can type !gift 1'
              : 'Friends can type !gift 1'
      }
      foot={
        shop.gifts[0] ? `Last gifted: ${shop.gifts[0].to} got ${shop.gifts[0].item}` : 'Nothing gifted yet'
      }
    />
  );
}
