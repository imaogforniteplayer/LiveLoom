import type { CSSProperties } from 'react';
import type { ShopItem, ShopView, Rarity } from '../../core/games/shop.ts';
import { CENTER, nice, type Look } from './parts.tsx';

/** Rarity colours: a light and a dark shade for the tile, in the usual game order from grey to orange. */
export const RARITY: Record<Rarity, [string, string]> = {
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
export const glyphOf = (t: string) => GLYPH[t.toLowerCase()] ?? '⭐';
export const DEFAULT_FOOTER = 'Fan simulator · not connected to Fortnite or Epic';
const SAMPLE_REQUESTS: { name: string; epic: string; avatar?: string }[] = [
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
export const Coin = ({ size = '1em' }: { size?: string }) => (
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

export const TAG: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
  series: 'Series',
};
export const HOT = '#ffb02e';
export const PINK = '#f7b8b2';
export const LIME = '#e3f21a';
export const HEAD_FONT = '"Arial Black", "Segoe UI Black", Impact, system-ui, sans-serif';

/** One shop card: a warm red card with the item's picture, a small tag, its name and its price. */
function Tile({
  item,
  n,
  currency,
  big,
  picked,
  note,
}: {
  item: ShopItem;
  n: number;
  currency: string;
  big?: boolean;
  /** The card that was just gifted gets a pink outline and a note along the bottom. */
  picked?: boolean;
  note?: string;
}) {
  const light = item.color || RARITY[item.rarity][0];
  return (
    <div
      className="relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      style={{
        borderRadius: '.3em',
        background: `linear-gradient(180deg, ${light}66 0%, #ec4a1c 38%, #b02214 72%, #62100f 100%)`,
        boxShadow: picked
          ? `0 0 0 .12em #ff7d9c, 0 0 .8em #ff7d9caa`
          : `inset 0 0 0 .08em ${HOT}cc, 0 .15em .5em #0007`,
      }}
    >
      <div
        className={CENTER}
        style={{
          position: 'absolute',
          inset: 0,
          bottom: '28%',
          fontSize: big ? '6em' : '3em',
          filter: 'drop-shadow(0 .08em .12em #0008)',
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
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'top',
          }}
        />
      )}
      <span
        style={{
          position: 'absolute',
          right: '.35em',
          top: '.3em',
          fontSize: '.55em',
          fontWeight: 900,
          background: '#000a',
          borderRadius: '.4em',
          padding: '.05em .45em',
        }}
      >
        #{n}
      </span>
      <div
        className="relative mt-auto"
        style={{
          background: 'linear-gradient(0deg, #3a0709f2 55%, transparent)',
          padding: '1.2em .5em .3em',
        }}
      >
        <span
          style={{
            display: 'inline-block',
            background: LIME,
            color: '#241a00',
            fontSize: '.45em',
            fontWeight: 900,
            fontStyle: 'italic',
            textTransform: 'uppercase',
            borderRadius: '.3em',
            padding: '.05em .5em',
            marginBottom: '.2em',
          }}
        >
          {TAG[item.rarity]}
        </span>
        <div className="truncate" style={{ fontWeight: 800, fontSize: big ? '1.1em' : '.72em' }}>
          {item.name}
        </div>
        <div style={{ fontSize: big ? '.85em' : '.62em', fontWeight: 700 }}>
          <Coin /> {nice(item.price)}
          {item.regular > item.price && (
            <s style={{ marginLeft: '.5em', opacity: 0.65, fontWeight: 600 }}>{nice(item.regular)}</s>
          )}
          <span className="sr-only"> {currency}</span>
        </div>
        {picked && note && (
          <div
            className="truncate"
            style={{ fontSize: '.42em', fontStyle: 'italic', textTransform: 'uppercase', opacity: 0.85 }}
          >
            {note}
          </div>
        )}
      </div>
    </div>
  );
}

/** Hours, minutes and seconds as 3:05:09, or 2d 4h when it is more than a day away. */
export const hms = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  if (t >= 86_400) return `${Math.floor(t / 86_400)}d ${Math.floor((t % 86_400) / 3600)}h`;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(t / 3600)}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
};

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

/** The warm sunburst behind the whole shop: soft rays from the lower left and two gold streaks. */
function Backdrop() {
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: '-60%',
          background:
            'repeating-conic-gradient(from 0deg at 18% 78%, #ffb02e22 0deg 7deg, transparent 7deg 16deg)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse at 18% 78%, #ffc23acc, transparent 55%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: '-6%',
          top: '-4%',
          width: '40%',
          height: '16%',
          background: `linear-gradient(90deg, transparent, ${HOT}cc)`,
          transform: 'rotate(-32deg)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: '-6%',
          bottom: '4%',
          width: '30%',
          height: '10%',
          background: `linear-gradient(90deg, ${HOT}cc, transparent)`,
          transform: 'rotate(-32deg)',
        }}
      />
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
  const lastGift = shop.gifts[0] && now - shop.gifts[0].at < 5 * 60_000 ? shop.gifts[0] : undefined;
  const isPicked = (it: ShopItem) => !!lastGift && lastGift.item === it.name;
  const pickedNote = lastGift ? `Gifted to ${lastGift.to}` : undefined;
  /** Seven cards fill the page like the in-game shop: four across, then three with a wide card in the middle. */
  const roomy = design !== 'list' && design !== 'featured' && size === 7;
  const cols = roomy ? 4 : size <= 3 ? Math.max(1, size) : size <= 6 ? 3 : size <= 8 ? 4 : 5;
  const rows = Math.ceil(size / cols);
  const section = shown[0]?.section;
  const head = (
    <div
      className="flex shrink-0 items-center gap-2"
      style={{ fontSize: '.7em', paddingRight: shop.source === 'demo' ? '3.4em' : 0 }}
    >
      <span
        style={{
          background: PINK,
          color: '#4a0f0f',
          borderRadius: '.4em',
          padding: '.1em .8em',
          fontFamily: HEAD_FONT,
          fontWeight: look.weight ?? 900,
          textTransform: 'uppercase',
          letterSpacing: '.02em',
        }}
      >
        {title}
      </span>
      {section && (
        <span style={{ fontWeight: 800, textTransform: 'uppercase', opacity: 0.95 }}>{section}</span>
      )}
      {shop.resetAt > now && (
        <span style={{ marginLeft: 'auto', fontSize: '.8em', fontWeight: 700, opacity: 0.9 }}>
          Shop changes in {hms(shop.resetAt - now)}
        </span>
      )}
      {shop.showBalance && (
        <span style={{ marginLeft: shop.resetAt > now ? undefined : 'auto', fontWeight: 800 }}>
          <Coin /> {nice(shop.balance)}
          <span style={{ opacity: 0.75, fontWeight: 600 }}> {shop.currency}</span>
        </span>
      )}
    </div>
  );
  const foot = (
    <div className="shrink-0" style={{ textShadow: '0 .05em .2em #000a' }}>
      <Ribbon shop={shop} now={now} />
      <div style={{ fontSize: '.45em', opacity: 0.85 }}>
        {footer}
        {shown.some((i) => i.image) ? ' · Data: fortnite-api.com' : ''}
      </div>
    </div>
  );
  let body;
  if (!items.length) {
    body = <div className={CENTER}>No items in the shop yet</div>;
  } else if (design === 'list') {
    body = (
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-hidden">
        {shown.map((it, i) => {
          const [light] = RARITY[it.rarity];
          return (
            <div
              key={page * size + i}
              className="flex min-h-0 flex-1 items-center gap-3 overflow-hidden px-2"
              style={{
                borderRadius: '.3em',
                background: 'linear-gradient(90deg, #ec4a1ccc, #62100fe6)',
                borderLeft: `.25em solid ${light}`,
                boxShadow: isPicked(it) ? '0 0 0 .1em #ff7d9c' : undefined,
                fontSize: '.8em',
              }}
            >
              <b style={{ opacity: 0.75 }}>#{page * size + i + 1}</b>
              <span style={{ fontSize: '1.3em' }}>{glyphOf(it.type)}</span>
              <span className="min-w-0 flex-1 truncate" style={{ fontWeight: 800 }}>
                {it.name}
              </span>
              <span style={{ fontWeight: 800 }}>
                <Coin /> {nice(it.price)}
              </span>
            </div>
          );
        })}
      </div>
    );
  } else if (design === 'featured') {
    const it = shown[0]!;
    const others = [1, 2, 3, 4, 5].map((o) => items[(page + o) % items.length]!).filter((x) => x !== it);
    body = (
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-h-0 min-w-0 flex-[3] flex-col justify-center gap-1">
          <div style={{ fontSize: '.5em', fontStyle: 'italic', fontWeight: 800, textTransform: 'uppercase' }}>
            {TAG[it.rarity]} {it.type} · #{page + 1}
          </div>
          <div
            style={{
              fontFamily: HEAD_FONT,
              fontStyle: 'italic',
              fontWeight: 900,
              textTransform: 'uppercase',
              fontSize: '2.2em',
              lineHeight: 0.95,
              overflowWrap: 'anywhere',
              textShadow: '0 .05em .15em #0006',
            }}
          >
            {it.name}
          </div>
          <div className="flex items-center gap-2" style={{ marginTop: '.3em' }}>
            {others.slice(0, 4).map((x, i) => (
              <span
                key={i}
                className={CENTER}
                style={{
                  width: '1.7em',
                  height: '1.7em',
                  borderRadius: '.3em',
                  background: '#ec4a1c88',
                  boxShadow: `inset 0 0 0 .06em ${HOT}aa`,
                  fontSize: '.9em',
                }}
              >
                {glyphOf(x.type)}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3" style={{ marginTop: '.3em' }}>
            <span
              style={{
                background: LIME,
                color: '#241a00',
                borderRadius: '.3em',
                padding: '.1em .7em',
                fontSize: '.6em',
                fontWeight: 900,
                fontStyle: 'italic',
                textTransform: 'uppercase',
              }}
            >
              !gift {page + 1}
            </span>
            <span style={{ fontWeight: 800 }}>
              <Coin /> {nice(it.price)}
              <span className="sr-only"> {shop.currency}</span>
            </span>
          </div>
        </div>
        <div className="min-h-0 flex-[2]">
          <Tile
            item={it}
            n={page + 1}
            currency={shop.currency}
            big
            picked={isPicked(it)}
            {...(pickedNote ? { note: pickedNote } : {})}
          />
        </div>
      </div>
    );
  } else {
    const style: CSSProperties = {
      display: 'grid',
      gap: '.5em',
      gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
      gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
    };
    body = (
      <div className="min-h-0 flex-1" style={style}>
        {shown.map((it, i) => (
          <div
            key={page * size + i}
            className="min-h-0 min-w-0"
            style={roomy && i === 5 ? { gridColumn: 'span 2' } : undefined}
          >
            <Tile
              item={it}
              n={page * size + i + 1}
              currency={shop.currency}
              big={roomy && i === 5}
              picked={isPicked(it)}
              {...(pickedNote ? { note: pickedNote } : {})}
            />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="relative h-full w-full overflow-hidden">
      <Backdrop />
      <div className="relative flex h-full w-full flex-col gap-2 overflow-hidden p-3">
        {head}
        {body}
        {foot}
      </div>
    </div>
  );
}

const initial = (n: string) => n.slice(0, 1).toUpperCase();
function Avatar({ name, look, src }: { name: string; look: Look; src?: string | undefined }) {
  if (src)
    return (
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        style={{ width: '1.7em', height: '1.7em', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
      />
    );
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
  avatar?: string | undefined;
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
            <Avatar name={r.epic} look={look} src={r.avatar} />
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
                {r.done ? 'Now friends (simulated)' : r.note}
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
            <Avatar name={r.epic} look={look} src={r.avatar} />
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
  const sent = editing && !shop.sent.length ? [{ epic: 'MayaPlays', at: now, avatar: '' }] : shop.sent;
  const recent = sent.filter((x) => now - x.at < SENT_FOR_MS);
  const friends = editing && !shop.friendCount ? 3 : shop.friendCount;
  const rows: Row[] = [
    ...recent.map((x) => ({
      key: `sent-${x.epic}`,
      epic: x.epic,
      who: 'friend request accepted',
      note: '✓ accepted',
      done: true,
      avatar: x.avatar,
    })),
    ...pending.map((r) => ({
      key: r.epic,
      epic: r.epic,
      who: `chat name ${r.name}`,
      note: 'wants to be friends',
      done: false,
      avatar: r.avatar,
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
