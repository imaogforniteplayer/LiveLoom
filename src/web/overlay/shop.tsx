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
export const DEFAULT_FOOTER = 'Pretend shop · not connected to Fortnite';
const SAMPLE_NAMES = ['Alex', 'Sam_77', 'Jordan', 'Riley'];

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
      ? 'Type !friend, then !gift 1'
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

export function FriendRequests({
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
  const names = editing && !shop.requests.length ? SAMPLE_NAMES : shop.requests;
  const count = editing && !shop.requests.length ? SAMPLE_NAMES.length : shop.requestCount;
  const friends = editing && !shop.friendCount ? 3 : shop.friendCount;
  const shown = names.slice(0, limit);
  const avatar = (n: string) => (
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
      {n.slice(0, 1).toUpperCase()}
    </span>
  );
  if (design === 'toast') {
    const n = shown[0];
    return (
      <div className="flex h-full w-full items-center gap-3 px-4">
        {n ? (
          <>
            {avatar(n)}
            <div className="min-w-0">
              <div className="truncate" style={{ fontWeight: 800 }}>
                {n}
              </div>
              <div style={{ fontSize: '.6em', opacity: 0.85 }}>
                sent you a friend request{count > 1 ? ` (+${count - 1} more)` : ''}
              </div>
            </div>
          </>
        ) : (
          <div style={{ fontSize: '.7em', opacity: 0.8 }}>No friend requests</div>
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
        shown.map((n, i) => (
          <div
            key={`${n}${i}`}
            className="flex min-h-0 shrink-0 items-center gap-2 overflow-hidden"
            style={{
              fontSize: '.8em',
              ...(design === 'cards'
                ? { background: '#ffffff1f', borderRadius: '.5em', padding: '.2em .5em' }
                : { borderTop: i ? '1px solid #ffffff22' : undefined, paddingTop: i ? '.15em' : 0 }),
            }}
          >
            {avatar(n)}
            <span className="min-w-0 flex-1 truncate" style={{ fontWeight: 700 }}>
              {n}
            </span>
            <span style={{ fontSize: '.7em', opacity: 0.8 }}>wants to be friends</span>
          </div>
        ))
      ) : (
        <div className={CENTER} style={{ fontSize: '.7em', opacity: 0.8 }}>
          {shop.open ? 'Type !friend to send a request' : 'Friend requests are closed'}
        </div>
      )}
      <div className="mt-auto shrink-0" style={{ fontSize: '.55em', opacity: 0.8 }}>
        {friends} {friends === 1 ? 'friend' : 'friends'}
      </div>
    </div>
  );
}
