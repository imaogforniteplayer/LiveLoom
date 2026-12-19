import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Shop, ShopFriend, ShopItem } from '../../core/games/shop.ts';
import { post } from '../lib.ts';
import { Coin, glyphOf, RARITY, TAG } from '../overlay/shop.tsx';

export const game = (body: Record<string, unknown>) => post('/api/games', body);
export const money = (n: number) => n.toLocaleString('en-US');

type ConfigPatch = Partial<{
  currency: string;
  open: boolean;
  source: 'demo' | 'live';
  autoAccept: boolean;
  maxGiftsPerFriend: number;
  autoFeed: boolean;
  queueFor: 'everyone' | 'followers' | 'subscribers';
  jump: number;
  startBalance: number;
  allowNegative: boolean;
  showBalance: boolean;
  animateBalance: boolean;
  sections: string[];
  giftSeconds: number;
  giftMessage: string;
  giftSound: boolean;
  showDeduction: boolean;
  showRecipient: boolean;
  pickMessage: string;
  everyMin: number;
}>;
/** Saves the simulator's settings. Anything not in the patch keeps its current value. */
export const saveConfig = (sh: Shop, patch: ConfigPatch) =>
  game({
    type: 'shop.config',
    currency: sh.currency,
    open: sh.open,
    source: sh.source,
    autoAccept: sh.autoAccept,
    maxGiftsPerFriend: sh.maxGiftsPerFriend,
    autoFeed: sh.feed.auto,
    ...patch,
  });

export const ago = (at: number, now: number) => {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString();
};

/** The item's picture, or a plain icon when it has none. */
export function Art({
  item,
  className = '',
  style,
}: {
  item: Pick<ShopItem, 'image' | 'type'>;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`relative flex items-center justify-center ${className}`} style={style}>
      <span aria-hidden style={{ fontSize: '2.2em' }}>
        {glyphOf(item.type)}
      </span>
      {item.image && (
        <img
          src={item.image}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={(e: { currentTarget: { style: { display: string } } }) => {
            e.currentTarget.style.display = 'none';
          }}
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
    </span>
  );
}

/** A shop card: large artwork, the name, the price and the rarity. */
export function ItemCard({
  item,
  owned,
  onOpen,
  n,
}: {
  item: ShopItem;
  owned?: boolean;
  onOpen: () => void;
  n?: number;
}) {
  const tint = item.color || RARITY[item.rarity][0];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${item.name}, ${money(item.price)}. Open details`}
      className="group relative flex aspect-[3/4] flex-col overflow-hidden rounded-lg text-left text-white transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2"
      style={{
        background: `linear-gradient(180deg, ${tint}88 0%, #ec4a1c 40%, #a82214 75%, #5a0e0e 100%)`,
        boxShadow: `inset 0 0 0 2px ${tint}`,
      }}
    >
      <Art item={item} className="min-h-0 flex-1 p-2 text-4xl" />
      {n !== undefined && (
        <span className="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 text-xs font-black">#{n}</span>
      )}
      <span
        className="px-2.5 pb-2 pt-5"
        style={{ background: 'linear-gradient(0deg, #3a0709f2 60%, transparent)' }}
      >
        <span
          className="mb-1 inline-block rounded px-1.5 text-[10px] font-black uppercase italic"
          style={{ background: '#e3f21a', color: '#241a00' }}
        >
          {owned ? 'Owned' : TAG[item.rarity]}
        </span>
        <span className="block truncate text-sm font-bold">{item.name}</span>
        <span className="block text-xs font-semibold">
          <Coin /> {money(item.price)}
          {item.regular > item.price && <s className="ml-2 opacity-60">{money(item.regular)}</s>}
        </span>
      </span>
    </button>
  );
}

/** A dialog that closes with Escape and returns focus when it goes away. */
export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => {
      removeEventListener('keydown', key);
      before?.focus?.();
    };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3"
      onMouseDown={(e: { target: unknown; currentTarget: unknown }) =>
        e.target === e.currentTarget && onClose()
      }
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`panel max-h-[92vh] w-full overflow-auto outline-none ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2>{title}</h2>
          <button className="btn" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const STATUS_COLOR = { online: '#4ade80', away: '#facc15', offline: '#6b7280' } as const;
export function FriendFace({
  f,
  size = 36,
}: {
  f: Pick<ShopFriend, 'epic' | 'avatar' | 'status'>;
  size?: number;
}) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {f.avatar ? (
        <img
          src={f.avatar}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <span
          className="flex h-full w-full items-center justify-center rounded-full font-black text-white"
          style={{ background: 'linear-gradient(135deg, #ff7a2a, #e0481c)', fontSize: size * 0.45 }}
        >
          {f.epic.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span
        role="img"
        aria-label={f.status}
        className="absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-[var(--panel,#1c1a26)]"
        style={{ width: size * 0.34, height: size * 0.34, background: STATUS_COLOR[f.status] }}
      />
    </span>
  );
}
