import { useState } from 'react';
import {
  buyItem,
  findItem,
  giveGift,
  mergeTyped,
  parseShopLines,
  REFUSAL_TEXT,
  sectionNames,
  shopItemSchema,
  shopLines,
  shopView,
  type Cosmetic,
  type Shop,
} from '../../core/games/shop.ts';
import { say, useNow, type Snapshot } from '../lib.ts';
import { GiftAnimation } from '../overlay/simulator.tsx';
import { Coin, hms, TAG } from '../overlay/shop.tsx';
import { fetchShopFeed, FEED_SITE, searchCosmetics } from '../shopFeed.ts';
import { Check, Empty, Num, Panel, Text } from '../ui.tsx';
import { Art, FriendFace, game, ItemCard, Modal, money, saveConfig } from './simulatorParts.tsx';

/** Pick a friend, check the price and the balance that would be left, confirm, and play the animation. */
export function GiftDialog({
  state,
  itemName,
  friendKey,
  onClose,
}: {
  state: Snapshot;
  itemName: string;
  friendKey?: string;
  onClose: () => void;
}) {
  const sh = state.shopAdmin;
  const item = findItem(sh, itemName);
  const [search, setSearch] = useState('');
  const [to, setTo] = useState<string | null>(friendKey ?? null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const now = useNow(250);
  if (!item) return null;
  const friend = sh.friends.find((f) => f.key === to);
  const list = sh.friends.filter((f) => f.epic.toLowerCase().includes(search.trim().toLowerCase()));
  const check = friend ? giveGift(sh, friend.key, item.name, Date.now()) : null;
  const left = sh.balance - item.price;
  const send = async () => {
    if (!friend || !check) return;
    if (!check.ok) return say(REFUSAL_TEXT[check.reason], true);
    if (await game({ type: 'shop.gift', key: friend.key, name: item.name })) setSentAt(Date.now());
  };
  if (sentAt && friend)
    return (
      <Modal title="Gift sent (simulated)" onClose={onClose} wide>
        <div
          className="mx-auto h-80 overflow-hidden rounded-lg text-2xl text-white"
          style={{ background: 'linear-gradient(160deg, #e0481c, #5a0a10)', maxWidth: 560 }}
        >
          <GiftAnimation
            shop={shopView(sh)}
            design="box"
            look={{ accent: '#ffb02e', accent2: '#ff7a2a' }}
            title="Simulated gift"
            now={now}
            editing={false}
          />
        </div>
        <p role="status" className="mt-3 text-center font-semibold">
          Simulated: {item.name} was gifted to {friend.epic}. {money(item.price)} {sh.currency} came off the
          simulated balance. Nothing was sent to Fortnite or Epic Games.
        </p>
        <div className="row mt-3 justify-center">
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </Modal>
    );
  return (
    <Modal title={`Gift ${item.name}`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">This is a simulation. It never sends anything to Fortnite.</p>
      {!friend ? (
        <>
          <Text label="Search friends" value={search} onChange={setSearch} maxLength={32} />
          <ul className="mt-2 grid max-h-64 gap-1 overflow-auto" aria-label="Friends">
            {list.map((f) => (
              <li key={f.key}>
                <button className="btn w-full justify-start" onClick={() => setTo(f.key)}>
                  <FriendFace f={f} size={28} /> {f.epic}
                  <span className="text-xs text-muted">{f.status}</span>
                </button>
              </li>
            ))}
          </ul>
          {!list.length && <Empty>No friends match. Add some on the Friends tab.</Empty>}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 rounded-lg border border-line p-3">
            <Art item={item} className="h-20 w-20 shrink-0 rounded-md bg-black/30 text-3xl" />
            <div className="min-w-0">
              <div className="truncate font-bold">{item.name}</div>
              <div className="text-sm">
                <Coin /> {money(item.price)} {sh.currency}
              </div>
              <div className="text-sm text-muted">
                To <b>{friend.epic}</b>
              </div>
            </div>
          </div>
          <dl className="my-3 grid grid-cols-2 gap-1 text-sm">
            <dt className="text-muted">Balance now</dt>
            <dd className="text-right">{money(sh.balance)}</dd>
            <dt className="text-muted">Price</dt>
            <dd className="text-right">−{money(item.price)}</dd>
            <dt className="font-semibold">Balance after</dt>
            <dd className="text-right font-semibold">{money(left)}</dd>
          </dl>
          {check && !check.ok && (
            <p role="alert" className="mb-2 text-sm text-red-400">
              {REFUSAL_TEXT[check.reason]}
            </p>
          )}
          <div className="row">
            <button className="btn btn-primary" disabled={!check?.ok} onClick={() => void send()}>
              Confirm simulated gift
            </button>
            <button className="btn" onClick={() => setTo(null)}>
              Choose someone else
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** The item's detail page: picture, description, bundle contents, and the Buy and Gift buttons. */
export function ItemDialog({
  state,
  itemName,
  onClose,
  onGift,
}: {
  state: Snapshot;
  itemName: string;
  onClose: () => void;
  onGift: (name: string) => void;
}) {
  const sh = state.shopAdmin;
  const item = findItem(sh, itemName);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState('');
  if (!item) return null;
  const owned = sh.owned.includes(item.name);
  const check = buyItem(sh, item.name, Date.now());
  const buy = async () => {
    if (!check.ok) return say(REFUSAL_TEXT[check.reason], true);
    if (await game({ type: 'shop.buy', name: item.name })) {
      setConfirm(false);
      setDone(`Simulated purchase complete. ${money(item.price)} ${sh.currency} came off the balance.`);
    }
  };
  return (
    <Modal title={item.name} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
        <Art
          item={item}
          className="aspect-[3/4] rounded-lg text-6xl"
          style={{ background: 'linear-gradient(180deg, #ff9a4a66, #ec4a1c 45%, #5a0e0e)' }}
        />
        <div className="min-w-0">
          <p className="text-sm text-muted">
            {TAG[item.rarity]} {item.type || 'item'}
            {item.section ? ` · ${item.section}` : ''}
          </p>
          <p className="my-1 text-2xl font-bold">
            <Coin /> {money(item.price)}
            {item.regular > item.price && (
              <s className="ml-3 text-base font-medium opacity-60">{money(item.regular)}</s>
            )}
            <span className="text-sm font-medium text-muted"> {sh.currency}</span>
          </p>
          {item.desc && <p className="mb-2">{item.desc}</p>}
          {item.bundle.length > 0 && (
            <>
              <h3>In this bundle</h3>
              <ul className="mb-2 list-disc pl-5 text-sm">
                {item.bundle.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </>
          )}
          {!item.giftable && <p className="text-sm text-muted">The feed says this item cannot be gifted.</p>}
          {done && (
            <p role="status" className="my-2 font-semibold">
              {done}
            </p>
          )}
          {confirm ? (
            <div className="rounded-lg border border-line p-3">
              <p className="text-sm">
                Buy {item.name} for {money(item.price)} {sh.currency}? The balance goes from{' '}
                {money(sh.balance)} to {money(sh.balance - item.price)}.
              </p>
              {!check.ok && <p className="text-sm text-red-400">{REFUSAL_TEXT[check.reason]}</p>}
              <div className="row mt-2">
                <button className="btn btn-primary" disabled={!check.ok} onClick={() => void buy()}>
                  Confirm simulated purchase
                </button>
                <button className="btn" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="row mt-2">
              <button className="btn btn-primary" disabled={owned} onClick={() => setConfirm(true)}>
                {owned ? 'Owned' : 'Buy'}
              </button>
              <button className="btn" disabled={!item.giftable} onClick={() => onGift(item.name)}>
                Gift
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            Simulation only. Nothing is bought or sent on a real Epic Games account.
          </p>
        </div>
      </div>
    </Modal>
  );
}

function Catalogue({ sh }: { sh: Shop }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Cosmetic[] | null>(null);
  const [note, setNote] = useState('');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const search = async () => {
    setNote('Searching…');
    const r = await searchCosmetics(q);
    if (!r.ok) {
      setFound(null);
      return setNote(r.error);
    }
    setFound(r.items);
    setNote(r.items.length ? '' : 'Nothing found. Try a different name.');
  };
  const add = (c: Cosmetic) => {
    const price = Number(prices[c.name]);
    if (!Number.isInteger(price) || price < 0 || price > 1_000_000) return say('Type a price first.', true);
    if (sh.items.some((i) => i.name === c.name)) return say(`${c.name} is already in the shop.`, true);
    if (sh.items.length >= 150) return say('The shop is full (150 items).', true);
    const parsed = shopItemSchema.safeParse({
      name: c.name,
      price,
      rarity: c.rarity,
      type: c.type,
      image: c.image,
      desc: c.desc,
      section: 'My picks',
    });
    if (!parsed.success) return say('That item could not be added.', true);
    void game({ type: 'shop.items', items: [...sh.items, parsed.data] });
    say(`${c.name} added to the shop.`);
  };
  return (
    <Panel title="Cosmetics catalogue">
      <p className="mb-2 text-sm text-muted">
        Search every skin, emote, pickaxe and more. The catalogue has no prices, so type one to add an item to
        your simulated shop.
      </p>
      <form
        className="row items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <Text label="Name" value={q} onChange={setQ} maxLength={40} placeholder="Peely, Renegade…" />
        <button className="btn btn-primary" type="submit">
          Search
        </button>
      </form>
      <p role="status" className="mt-2 min-h-5 text-sm">
        {note}
      </p>
      {found && found.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {found.map((c, i) => (
            <li key={`${c.name}${i}`} className="flex items-center gap-3 rounded-lg border border-line p-2">
              <Art item={c} className="h-16 w-16 shrink-0 rounded bg-black/30 text-2xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{c.name}</div>
                <div className="text-xs text-muted">
                  {TAG[c.rarity]} {c.type}
                </div>
              </div>
              <input
                className="input w-20"
                inputMode="numeric"
                aria-label={`Price for ${c.name}`}
                placeholder="Price"
                value={prices[c.name] ?? ''}
                onChange={(e) => setPrices({ ...prices, [c.name]: e.target.value.replace(/\D/g, '') })}
              />
              <button className="btn" onClick={() => add(c)}>
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ShopTab({ state, onItem }: { state: Snapshot; onItem: (name: string) => void }) {
  const sh = state.shopAdmin;
  const now = useNow(1000);
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState('');
  const [lines, setLines] = useState(shopLines(sh.items));
  const sections = sectionNames(sh.items);
  const shown = sh.items.filter((i) => i.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const refresh = async () => {
    setNote('Asking the shop feed…');
    const r = await fetchShopFeed();
    if (!r.ok) return setNote(r.error);
    await game({ type: 'shop.items', items: r.feed.items, fromFeed: true, resetAt: r.feed.resetAt });
    setLines(shopLines(r.feed.items));
    setNote(
      `${r.cached ? 'The feed could not be reached, so a saved copy was used' : 'Copied'} ${r.feed.items.length} items.`,
    );
  };
  const toggle = (name: string) =>
    saveConfig(sh, {
      sections: sh.sections.includes(name) ? sh.sections.filter((x) => x !== name) : [...sh.sections, name],
    });
  return (
    <div className="grid gap-4">
      <Panel
        title="Current Item Shop"
        actions={
          <>
            {sh.feed.resetAt > now && (
              <span className="tag">Shop changes in {hms(sh.feed.resetAt - now)}</span>
            )}
            <button className="btn btn-primary" onClick={() => void refresh()}>
              Update from the live shop
            </button>
          </>
        }
      >
        <p role="status" className="min-h-5 text-sm">
          {note}
          {sh.feed.at
            ? ` Last copied ${new Date(sh.feed.at).toLocaleTimeString()}.`
            : ' Showing your own items.'}
        </p>
        <p className="mb-3 text-xs text-muted">
          Live data and artwork from{' '}
          <a className="underline" href={FEED_SITE} target="_blank" rel="noreferrer">
            fortnite-api.com
          </a>
          , an unofficial community service that is not run by Epic Games. Pictures belong to Epic Games. It
          may be wrong, late or unavailable.
        </p>
        {sections.length > 0 && (
          <fieldset className="mb-3">
            <legend className="text-sm font-semibold">Sections shown on the overlay</legend>
            <div className="row">
              <button
                className={`btn ${sh.sections.length ? '' : 'btn-primary'}`}
                onClick={() => void saveConfig(sh, { sections: [] })}
              >
                All sections
              </button>
              {sections.map((s) => (
                <button
                  key={s}
                  className={`btn ${sh.sections.includes(s) ? 'btn-primary' : ''}`}
                  aria-pressed={sh.sections.includes(s)}
                  onClick={() => void toggle(s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">
              The overlay and the !gift numbers use only the chosen sections.
            </p>
          </fieldset>
        )}
        <Text label="Search the shop" value={filter} onChange={setFilter} maxLength={40} />
        {shown.length ? (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {shown.map((it) => (
              <ItemCard
                key={it.name}
                item={it}
                owned={sh.owned.includes(it.name)}
                onOpen={() => onItem(it.name)}
              />
            ))}
          </div>
        ) : (
          <Empty>
            {sh.items.length
              ? 'Nothing matches your search.'
              : 'The shop is empty. Update it from the live shop or add items below.'}
          </Empty>
        )}
      </Panel>
      <Catalogue sh={sh} />
      <Panel title="Edit items as text">
        <p className="mb-2 text-sm text-muted">
          One item per line: name | price | rarity | type | section. Pictures and descriptions are kept for
          items whose name does not change.
        </p>
        <textarea
          className="input"
          rows={8}
          value={lines}
          onChange={(e) => setLines(e.target.value)}
          aria-label="Items in the shop"
        />
        <div className="row mt-2">
          <button
            className="btn btn-primary"
            onClick={() => {
              const items = mergeTyped(parseShopLines(lines), sh.items);
              void game({ type: 'shop.items', items });
              setNote(`Saved ${items.length} items.`);
            }}
          >
            Save items
          </button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Check
            label="Update from the live shop automatically while the Studio is open"
            checked={sh.feed.auto}
            onChange={(v) => void saveConfig(sh, { autoFeed: v })}
          />
          <Num
            label="Minutes between updates"
            value={sh.feed.everyMin}
            min={5}
            max={180}
            onChange={(everyMin) => void saveConfig(sh, { everyMin })}
          />
        </div>
      </Panel>
    </div>
  );
}
