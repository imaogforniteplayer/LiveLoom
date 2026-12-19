import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ShopEvent, ShopView } from '../../core/games/shop.ts';
import { playChime } from '../sound.ts';
import { CENTER, nice, type Look } from './parts.tsx';
import { Coin, glyphOf, HEAD_FONT, HOT, LIME, PINK } from './shop.tsx';

/** Every simulator overlay says so: it is a fan simulation, not a real Fortnite or Epic Games transaction. */
const Sim = ({ text = 'Simulation' }: { text?: string }) => (
  <span
    style={{
      fontSize: '.4em',
      fontWeight: 900,
      letterSpacing: '.08em',
      textTransform: 'uppercase',
      background: '#000a',
      color: LIME,
      borderRadius: '.4em',
      padding: '.1em .6em',
    }}
  >
    {text}
  </span>
);

const fill = (msg: string, name: string, item: string) =>
  msg.replaceAll('{name}', name).replaceAll('{item}', item);

/** A number that counts towards a new value, so a balance change is easy to see. */
function useTween(target: number, on: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (!on) {
      from.current = target;
      setV(target);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      const cur = Math.round(a + (target - a) * (1 - Math.pow(1 - k, 3)));
      from.current = cur;
      setV(cur);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, on]);
  return on ? v : target;
}

// ---- Overlay B: the balance --------------------------------------------------------------------

export function VBucks({
  shop,
  design,
  title,
  now,
  editing,
}: {
  shop: ShopView;
  design: string;
  look: Look;
  title: string;
  now: number;
  editing: boolean;
}) {
  const shown = useTween(shop.balance, shop.animateBalance);
  const prev = useRef(shop.balance);
  const [delta, setDelta] = useState<{ n: number; at: number } | null>(null);
  useEffect(() => {
    if (shop.balance !== prev.current) {
      if (shop.animateBalance) setDelta({ n: shop.balance - prev.current, at: Date.now() });
      prev.current = shop.balance;
    }
  }, [shop.balance, shop.animateBalance]);
  const live = delta && now - delta.at < 2600 ? delta : null;
  const hidden = !shop.showBalance && !editing;
  const value = hidden ? '•••••' : nice(shown);
  const flash = live && (
    <span
      key={live.at}
      style={{
        color: live.n < 0 ? '#ff9a9a' : '#9dff8a',
        fontWeight: 900,
        animation: 'ov-rise .5s ease-out',
        marginLeft: '.5em',
        fontSize: '.6em',
      }}
    >
      {live.n > 0 ? '+' : '−'}
      {nice(Math.abs(live.n))}
    </span>
  );
  const note = editing && !shop.showBalance ? 'Hidden on stream' : undefined;
  if (design === 'card')
    return (
      <div className="flex h-full w-full flex-col justify-center gap-1 px-5">
        <div className="flex items-center justify-between" style={{ fontSize: '.55em', fontWeight: 800 }}>
          <span style={{ textTransform: 'uppercase', opacity: 0.9 }}>{title}</span>
          <Sim />
        </div>
        <div style={{ fontFamily: HEAD_FONT, fontWeight: 900, fontSize: '1.6em', lineHeight: 1 }}>
          <Coin /> {value}
          {flash}
        </div>
        <div style={{ fontSize: '.5em', opacity: 0.85 }}>{note ?? shop.currency}</div>
      </div>
    );
  if (design === 'big')
    return (
      <div className={CENTER} style={{ gap: '.1em' }}>
        <div style={{ fontSize: '.5em', fontWeight: 800, textTransform: 'uppercase', opacity: 0.9 }}>
          {title}
        </div>
        <div
          style={{
            fontFamily: HEAD_FONT,
            fontStyle: 'italic',
            fontWeight: 900,
            fontSize: '3em',
            lineHeight: 1,
            textShadow: `0 0 .5em ${HOT}aa`,
          }}
        >
          {value}
          {flash}
        </div>
        <div style={{ fontSize: '.5em', opacity: 0.9 }}>
          <Coin /> {note ?? shop.currency} <Sim />
        </div>
      </div>
    );
  return (
    <div className="flex h-full w-full items-center justify-center gap-3 px-4">
      <Coin size="1.1em" />
      <span style={{ fontFamily: HEAD_FONT, fontWeight: 900, fontSize: '1.2em' }}>{value}</span>
      {flash}
      <span style={{ fontSize: '.55em', opacity: 0.85 }}>{note ?? shop.currency}</span>
    </div>
  );
}

// ---- Overlay C: the gift animation -------------------------------------------------------------

const PARTS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2;
  const r = 150 + (i % 3) * 55;
  return {
    dx: Math.round(Math.cos(a) * r),
    dy: Math.round(Math.sin(a) * r * 0.75),
    c: [HOT, LIME, PINK, '#fff'][i % 4]!,
  };
});

const SAMPLE_EVENT: ShopEvent = {
  id: 'sample',
  at: 0,
  kind: 'gift',
  item: 'Sample Outfit',
  image: '',
  price: 1500,
  to: 'DemoPlayer',
  balance: 48500,
};

export function GiftAnimation({
  shop,
  design,
  title,
  now,
  editing,
}: {
  shop: ShopView;
  design: string;
  look: Look;
  title: string;
  now: number;
  editing: boolean;
}) {
  const real = shop.last;
  const ev = real ?? (editing ? SAMPLE_EVENT : null);
  const ms = shop.gift.seconds * 1000;
  const age = ev && real ? now - real.at : 0;
  const played = useRef('');
  useEffect(() => {
    if (!real || editing || played.current === real.id) return;
    played.current = real.id;
    if (shop.gift.sound && Date.now() - real.at < 4000) playChime(real.kind);
  }, [real, editing, shop.gift.sound]);
  if (!ev || (real && !editing && (age < -2000 || age > ms + 600))) return null;
  const gift = ev.kind === 'gift';
  const who = gift ? ev.to : '';
  const name = shop.gift.showRecipient ? who : 'a friend';
  const message = gift ? fill(shop.gift.message, name, ev.item) : `You bought ${ev.item}!`;
  const out: CSSProperties = editing ? {} : { animation: `sim-out .5s ${Math.max(0, ms - 500)}ms both` };
  const art = (
    <div className={CENTER} style={{ width: '100%', height: '100%', fontSize: '4em' }}>
      {ev.image ? (
        <img
          src={ev.image}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e: { currentTarget: { style: { display: string } } }) => {
            e.currentTarget.style.display = 'none';
          }}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      ) : (
        glyphOf('outfit')
      )}
    </div>
  );
  const money = shop.gift.showDeduction && (
    <div style={{ fontSize: '.55em', fontWeight: 800, animation: 'ov-rise .5s 1.8s both' }}>
      <span style={{ color: '#ff9a9a' }}>
        −<Coin /> {nice(ev.price)} {shop.currency}
      </span>
      <span style={{ opacity: 0.85 }}> · balance {nice(ev.balance)}</span>
    </div>
  );
  if (design === 'banner')
    return (
      <div
        className="flex h-full w-full items-center gap-4 overflow-hidden px-4"
        style={{ ...out, animation: editing ? undefined : out.animation }}
      >
        <div
          key={ev.id}
          className="flex h-full w-full items-center gap-4"
          style={{ animation: 'ov-slide .6s ease-out both' }}
        >
          <div
            style={{
              width: '4.2em',
              height: '4.2em',
              flexShrink: 0,
              filter: 'drop-shadow(0 .1em .2em #0009)',
            }}
          >
            {art}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2" style={{ fontSize: '.5em' }}>
              <b style={{ textTransform: 'uppercase', letterSpacing: '.05em' }}>
                {gift ? title : 'Purchase'}
              </b>
              <Sim text={real?.test ? 'Test · simulation' : 'Simulation'} />
            </div>
            <div
              className="truncate"
              style={{ fontFamily: HEAD_FONT, fontWeight: 900, fontStyle: 'italic', fontSize: '1.1em' }}
            >
              {message}
            </div>
            {money}
          </div>
        </div>
      </div>
    );
  return (
    <div className="relative h-full w-full overflow-hidden" style={out}>
      <div key={ev.id} className={`${CENTER} relative`} style={{ gap: '.25em' }}>
        {/* The box: it drops in, the lid flies off, and the item rises out of it. */}
        <div className="relative" style={{ width: '3.6em', height: '5.2em' }}>
          <div
            style={{
              position: 'absolute',
              inset: 'auto 0 0 0',
              height: '2.6em',
              borderRadius: '.3em',
              background: `linear-gradient(180deg, ${PINK}, #e0481c)`,
              boxShadow: '0 .2em .6em #0008',
              animation: 'ov-bounce .8s ease-out both',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: '0 auto 0 50%',
                width: '.8em',
                marginLeft: '-.4em',
                background: LIME,
              }}
            />
          </div>
          <div
            style={{
              position: 'absolute',
              left: '-.3em',
              right: '-.3em',
              bottom: '2.6em',
              height: '.8em',
              borderRadius: '.3em',
              background: `linear-gradient(180deg, #fff, ${PINK})`,
              animation: 'ov-bounce .8s ease-out both, sim-lid .7s 1s ease-in both',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: '2.2em',
              width: '4.6em',
              height: '4.6em',
              marginLeft: '-2.3em',
              animation: 'sim-rise 1s 1.1s cubic-bezier(.2,1.4,.4,1) both',
            }}
          >
            {art}
          </div>
          {PARTS.map((p, i) => (
            <span
              key={i}
              style={
                {
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: '.35em',
                  height: '.35em',
                  borderRadius: '50%',
                  background: p.c,
                  animation: `ov-spark 1.3s ${1 + (i % 6) * 0.04}s ease-out both`,
                  '--dx': `${p.dx}px`,
                  '--dy': `${p.dy}px`,
                } as CSSProperties
              }
            />
          ))}
        </div>
        <div style={{ animation: 'ov-rise .6s 1.5s both', textAlign: 'center' }}>
          <div
            style={{
              fontFamily: HEAD_FONT,
              fontStyle: 'italic',
              fontWeight: 900,
              textTransform: 'uppercase',
              fontSize: '.95em',
              textShadow: '0 .05em .2em #000a',
            }}
          >
            {message}
          </div>
          <div style={{ fontSize: '.6em', fontWeight: 700 }}>{ev.item}</div>
        </div>
        {money}
        <div style={{ animation: 'ov-rise .5s 2s both' }}>
          <Sim text={real?.test ? 'Test · simulated gift' : 'Simulated gift · not a real Epic gift'} />
        </div>
      </div>
    </div>
  );
}

// ---- Overlay E: recent gifts --------------------------------------------------------------------

const SAMPLE_GIFTS: ShopView['gifts'] = [
  { to: 'DemoPlayer', epic: 'DemoPlayer', item: 'Sample Outfit', at: 0, price: 1500, image: '' },
  { to: 'PixelPanda', epic: 'PixelPanda', item: 'Sample Emote', at: 0, price: 500, image: '' },
  { to: 'RiftRunner', epic: 'RiftRunner', item: 'Sample Pickaxe', at: 0, price: 800, image: '' },
];

function Thumb({ image, size }: { image: string; size: string }) {
  return (
    <span
      className={CENTER}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: '.3em',
        overflow: 'hidden',
        background: '#ec4a1c88',
        boxShadow: `inset 0 0 0 .06em ${HOT}aa`,
        position: 'relative',
      }}
    >
      {glyphOf('outfit')}
      {image && (
        <img
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e: { currentTarget: { style: { display: string } } }) => {
            e.currentTarget.style.display = 'none';
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      )}
    </span>
  );
}

export function RecentGifts({
  shop,
  design,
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
  const list = (editing && !shop.gifts.length ? SAMPLE_GIFTS : shop.gifts).slice(0, limit);
  const head = (
    <div className="flex shrink-0 items-center justify-between">
      <b style={{ fontFamily: HEAD_FONT, fontStyle: 'italic', textTransform: 'uppercase' }}>{title}</b>
      <Sim />
    </div>
  );
  if (!list.length)
    return (
      <div className="flex h-full w-full flex-col gap-1 p-3">
        {head}
        <div className={CENTER} style={{ fontSize: '.7em', opacity: 0.85 }}>
          No simulated gifts yet
        </div>
      </div>
    );
  if (design === 'strip')
    return (
      <div className="flex h-full w-full flex-col gap-1 p-3">
        {head}
        <div className="flex min-h-0 flex-1 items-center gap-3 overflow-hidden">
          {list.map((g, i) => (
            <div
              key={i}
              className="flex min-w-0 flex-col items-center"
              style={{ fontSize: '.6em', flex: '1 1 0' }}
            >
              <Thumb image={g.image} size="3em" />
              <span className="w-full truncate text-center" style={{ fontWeight: 800 }}>
                {g.epic}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  return (
    <div className="flex h-full w-full flex-col gap-1 overflow-hidden p-3">
      {head}
      {list.map((g, i) => (
        <div
          key={`${g.to}${g.at}${i}`}
          className="flex min-h-0 shrink-0 items-center gap-2 overflow-hidden"
          style={{
            fontSize: '.75em',
            ...(design === 'cards'
              ? { background: '#ffffff1f', borderRadius: '.5em', padding: '.1em .5em' }
              : { borderTop: i ? '1px solid #ffffff22' : undefined, paddingTop: i ? '.15em' : 0 }),
          }}
        >
          <Thumb image={g.image} size="1.9em" />
          <span className="min-w-0 flex-1">
            <span className="block truncate" style={{ fontWeight: 800 }}>
              {g.epic}
            </span>
            <span className="block truncate" style={{ fontSize: '.65em', opacity: 0.8 }}>
              {g.item}
            </span>
          </span>
          <span className="shrink-0" style={{ fontSize: '.7em', fontWeight: 800 }}>
            <Coin /> {nice(g.price)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ---- Overlay F: viewer selection ----------------------------------------------------------------

const ROLL_MS = 3000;
const SHOW_MS = 12_000;
export function ViewerPick({
  shop,
  design,
  title,
  now,
  editing,
}: {
  shop: ShopView;
  design: string;
  look: Look;
  title: string;
  now: number;
  editing: boolean;
}) {
  const real = shop.pick;
  const pick = real ?? (editing ? { id: 'sample', name: 'ExampleViewer', at: 0 } : null);
  const age = real ? now - real.at : ROLL_MS + 1;
  const played = useRef('');
  useEffect(() => {
    if (!real || editing || played.current === real.id) return;
    played.current = real.id;
    if (shop.gift.sound && Date.now() - real.at < 4000) setTimeout(() => playChime('pick'), ROLL_MS);
  }, [real, editing, shop.gift.sound]);
  if (!pick || (real && !editing && (age < -2000 || age > ROLL_MS + SHOW_MS))) return null;
  const pool = [
    ...new Set([
      ...shop.queue.map((q) => q.to),
      ...shop.requests.map((r) => r.name),
      ...shop.sent.map((f) => f.epic),
    ]),
  ];
  const rolling = !!real && age < ROLL_MS && pool.length > 1;
  const shown = rolling ? pool[Math.floor(now / 90) % pool.length]! : pick.name;
  const line = rolling ? 'Picking…' : fill(shop.pickMessage, pick.name, '');
  if (design === 'banner')
    return (
      <div className="flex h-full w-full items-center gap-3 px-5">
        <span style={{ fontSize: '1.6em' }}>{rolling ? '🎲' : '🏆'}</span>
        <div className="min-w-0">
          <div style={{ fontSize: '.5em', fontWeight: 800, textTransform: 'uppercase' }}>{title}</div>
          <div
            className="truncate"
            style={{ fontFamily: HEAD_FONT, fontWeight: 900, fontStyle: 'italic', fontSize: '1.2em' }}
          >
            {shown}
          </div>
          <div className="truncate" style={{ fontSize: '.5em', opacity: 0.9 }}>
            {line}
          </div>
        </div>
      </div>
    );
  return (
    <div className={CENTER} style={{ gap: '.15em' }}>
      <div
        className="flex items-center gap-2"
        style={{ fontSize: '.55em', fontWeight: 800, textTransform: 'uppercase' }}
      >
        {title} <Sim />
      </div>
      <div
        key={rolling ? 'roll' : pick.id}
        style={{
          fontFamily: HEAD_FONT,
          fontStyle: 'italic',
          fontWeight: 900,
          textTransform: 'uppercase',
          fontSize: '2em',
          lineHeight: 1,
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          textShadow: `0 0 .4em ${HOT}`,
          filter: rolling ? 'blur(1px)' : undefined,
          animation: rolling ? undefined : 'ov-zoom .5s ease-out both',
        }}
      >
        {shown}
      </div>
      <div style={{ fontSize: '.6em', fontWeight: 700, color: rolling ? undefined : LIME }}>{line}</div>
    </div>
  );
}
