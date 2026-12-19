import { useState } from 'react';
import {
  acceptOutgoing,
  addOutgoing,
  findItem,
  PRESENCE,
  REFUSAL_TEXT,
  visibleItems,
  type Presence,
  type ShopFriend,
} from '../../core/games/shop.ts';
import type { ElementKind, StoredOverlay } from '../../core/overlays/schema.ts';
import { TEMPLATES } from '../../core/overlays/templates.ts';
import { demo, navigate, post, say, useNow, type Snapshot } from '../lib.ts';
import { Coin, hms } from '../overlay/shop.tsx';
import { playChime } from '../sound.ts';
import { Check, Empty, Link, Num, PageHead, Panel, Select, SourceTag, Text } from '../ui.tsx';
import { GiftDialog, ItemDialog, ShopTab } from './simulatorShop.tsx';
import { ago, FriendFace, game, ItemCard, money, saveConfig } from './simulatorParts.tsx';

const TABS = [
  ['dashboard', 'Dashboard'],
  ['wallet', 'Wallet'],
  ['shop', 'Shop'],
  ['friends', 'Friends'],
  ['gifts', 'Gifts'],
  ['stream', 'Stream'],
  ['overlays', 'Overlays'],
  ['settings', 'Settings'],
] as const;
type Tab = (typeof TABS)[number][0];

const OVERLAYS: { kind: ElementKind; template: string; name: string; what: string }[] = [
  {
    kind: 'itemshop',
    template: 'sim-shop',
    name: 'A · Item shop',
    what: 'The current shop with artwork and prices.',
  },
  {
    kind: 'vbucks',
    template: 'sim-balance',
    name: 'B · V-Bucks balance',
    what: 'The simulated balance, with animated changes.',
  },
  {
    kind: 'giftanim',
    template: 'sim-gift',
    name: 'C · Gift animation',
    what: 'Plays when a simulated gift or purchase happens, then disappears.',
  },
  {
    kind: 'friendreq',
    template: 'sim-friends',
    name: 'D · Friend requests',
    what: 'Incoming simulated friend requests and new friends.',
  },
  {
    kind: 'recentgifts',
    template: 'sim-recent',
    name: 'E · Recent gifts',
    what: 'The latest simulated gifts with their pictures.',
  },
  {
    kind: 'viewerpick',
    template: 'sim-pick',
    name: 'F · Viewer selection',
    what: 'A randomly picked viewer with a rolling reveal.',
  },
];

function Dashboard({
  state,
  go,
  onItem,
}: {
  state: Snapshot;
  go: (t: Tab) => void;
  onItem: (n: string) => void;
}) {
  const sh = state.shopAdmin;
  const now = useNow(1000);
  const buys = sh.history.filter((t) => t.kind === 'purchase').slice(0, 5);
  const active = OVERLAYS.filter((o) =>
    state.overlays.some((d) => d.elements.some((e) => e.kind === o.kind && !e.hidden)),
  );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <Panel
        title="V-Bucks balance"
        actions={
          <button className="btn" onClick={() => go('wallet')}>
            Edit wallet
          </button>
        }
      >
        <p className="text-3xl font-black" aria-live="polite">
          <Coin /> {money(sh.balance)}
        </p>
        <p className="text-sm text-muted">
          {sh.currency} · simulated{sh.showBalance ? '' : ' · hidden on stream'}
        </p>
        {sh.feed.resetAt > now && (
          <p className="mt-2 text-sm">Shop changes in {hms(sh.feed.resetAt - now)}</p>
        )}
      </Panel>
      <Panel title="Recent purchases">
        {buys.length ? (
          <ul className="grid gap-1 text-sm">
            {buys.map((t) => (
              <li key={t.id} className="flex justify-between gap-2">
                <span className="truncate">{t.note}</span>
                <span className="shrink-0 text-muted">{ago(t.at, now)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No simulated purchases yet.</Empty>
        )}
      </Panel>
      <Panel title="Recent gifts">
        {sh.gifts.length ? (
          <ul className="grid gap-1 text-sm">
            {sh.gifts.slice(0, 5).map((g) => (
              <li key={g.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {g.item} → {g.epic}
                </span>
                <span className="shrink-0 text-muted">{ago(g.at, now)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No simulated gifts yet.</Empty>
        )}
      </Panel>
      <Panel
        title="Friend requests"
        actions={
          <button className="btn" onClick={() => go('friends')}>
            Manage
          </button>
        }
      >
        {sh.requests.length ? (
          <ul className="grid gap-2">
            {sh.requests.slice(0, 5).map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-semibold">{r.epic}</span>
                <span className="row">
                  <button className="btn" onClick={() => void game({ type: 'shop.accept', key: r.key })}>
                    Accept
                  </button>
                  <button className="btn" onClick={() => void game({ type: 'shop.decline', key: r.key })}>
                    Decline
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No requests waiting.</Empty>
        )}
      </Panel>
      <Panel
        title="Active overlays"
        actions={
          <button className="btn" onClick={() => go('overlays')}>
            Open
          </button>
        }
      >
        {active.length ? (
          <ul className="grid gap-1 text-sm">
            {active.map((o) => (
              <li key={o.kind}>{o.name}</li>
            ))}
          </ul>
        ) : (
          <Empty>No simulator overlay is set up yet.</Empty>
        )}
      </Panel>
      <Panel title="Stream status">
        <p className="text-sm">
          Viewers can use <b>!friend</b> and <b>!gift</b>: <b>{sh.open ? 'yes' : 'no'}</b>
        </p>
        <p className="text-sm">
          {sh.friends.length} friends · {sh.queue.length} in the gift queue
        </p>
        <SourceTag source={sh.source} />
      </Panel>
      <Panel
        className="lg:col-span-3"
        title="Current shop"
        actions={
          <button className="btn" onClick={() => go('shop')}>
            Browse
          </button>
        }
      >
        {sh.items.length ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {sh.items.slice(0, 6).map((it) => (
              <ItemCard
                key={it.name}
                item={it}
                owned={sh.owned.includes(it.name)}
                onOpen={() => onItem(it.name)}
              />
            ))}
          </div>
        ) : (
          <Empty>The shop is empty.</Empty>
        )}
      </Panel>
    </div>
  );
}

function Wallet({ state }: { state: Snapshot }) {
  const sh = state.shopAdmin;
  const [amount, setAmount] = useState(1000);
  const [start, setStart] = useState(sh.startBalance);
  const edit = (mode: 'add' | 'remove' | 'set' | 'reset') =>
    game({ type: 'shop.balance', mode, amount: mode === 'reset' ? 0 : amount });
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Balance" actions={<span className="tag">Simulated</span>}>
        <p className="my-1 text-4xl font-black" aria-live="polite">
          <Coin /> {money(sh.balance)} <span className="text-base font-medium text-muted">{sh.currency}</span>
        </p>
        <p className="mb-3 text-sm text-muted">
          This is a number stored in LiveLoom. It is never connected to a real Epic Games wallet.
        </p>
        <Num label="Amount" value={amount} min={0} max={1_000_000_000} onChange={setAmount} />
        <div className="row mt-2">
          <button className="btn btn-primary" onClick={() => void edit('add')}>
            Add
          </button>
          <button className="btn" onClick={() => void edit('remove')}>
            Remove
          </button>
          <button className="btn" onClick={() => void edit('set')}>
            Set balance
          </button>
          <button
            className="btn"
            onClick={() => confirm(`Reset the balance to ${money(sh.startBalance)}?`) && void edit('reset')}
          >
            Reset
          </button>
        </div>
        <hr className="my-4 border-line" />
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Num
            label="Starting balance (used by Reset)"
            value={start}
            min={0}
            max={1_000_000_000}
            onChange={setStart}
          />
          <button className="btn" onClick={() => void saveConfig(sh, { startBalance: start })}>
            Save
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          <Check
            label="Show the balance on stream"
            checked={sh.showBalance}
            onChange={(v) => void saveConfig(sh, { showBalance: v })}
          />
          <Check
            label="Animate balance changes"
            checked={sh.animateBalance}
            onChange={(v) => void saveConfig(sh, { animateBalance: v })}
          />
          <Check
            label="Admin testing override: allow a negative balance"
            checked={sh.allowNegative}
            onChange={(v) => void saveConfig(sh, { allowNegative: v })}
          />
        </div>
      </Panel>
      <Panel title="Transactions">
        {sh.history.length ? (
          <div className="max-h-[32rem] overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col">When</th>
                  <th scope="col">What</th>
                  <th scope="col" className="text-right">
                    Change
                  </th>
                  <th scope="col" className="text-right">
                    Balance
                  </th>
                </tr>
              </thead>
              <tbody>
                {sh.history.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <td className="py-1 pr-2 whitespace-nowrap">{new Date(t.at).toLocaleTimeString()}</td>
                    <td className="pr-2">{t.note}</td>
                    <td className="text-right">
                      {t.delta > 0 ? '+' : t.delta < 0 ? '−' : ''}
                      {money(Math.abs(t.delta))}
                    </td>
                    <td className="text-right">{money(t.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No transactions yet. Every balance change, purchase and gift is listed here.</Empty>
        )}
      </Panel>
    </div>
  );
}

function FriendCard({ f, onGift }: { f: ShopFriend; onGift: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(f.epic);
  const [pic, setPic] = useState(f.avatar);
  return (
    <li className="rounded-lg border border-line p-3">
      <div className="flex items-center gap-3">
        <FriendFace f={f} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{f.epic}</div>
          <div className="truncate text-xs text-muted">
            {f.status} · {f.made ? 'demo profile' : `chat name ${f.name}`}
          </div>
        </div>
        <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          Profile
        </button>
        <button className="btn" onClick={() => onGift(f.key)}>
          Gift
        </button>
      </div>
      {open && (
        <div className="mt-3 grid gap-2 border-t border-line pt-3">
          <Text label="Display name" value={name} onChange={setName} maxLength={32} />
          <Text
            label="Profile picture address (https)"
            value={pic}
            onChange={setPic}
            maxLength={380}
            placeholder="https://…"
          />
          <Select
            label="Status"
            value={f.status}
            options={PRESENCE as readonly Presence[]}
            onChange={(status) => void game({ type: 'shop.profile', key: f.key, status })}
          />
          <div className="row">
            <button
              className="btn btn-primary"
              onClick={() => {
                if (pic && !/^https:\/\/\S+$/.test(pic))
                  return say('The picture address must start with https://', true);
                void game({ type: 'shop.profile', key: f.key, epic: name, avatar: pic });
              }}
            >
              Save profile
            </button>
            <button
              className="btn"
              onClick={() => confirm(`Remove ${f.epic}?`) && void game({ type: 'shop.unfriend', key: f.key })}
            >
              Remove
            </button>
            <button
              className="btn"
              onClick={() =>
                confirm(`Block ${f.epic}? They cannot use !friend or !gift.`) &&
                void game({ type: 'shop.block', key: f.key })
              }
            >
              Block
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function Friends({ state, onGift }: { state: Snapshot; onGift: (key: string) => void }) {
  const sh = state.shopAdmin;
  const [name, setName] = useState('');
  const [find, setFind] = useState('');
  const list = sh.friends.filter((f) => f.epic.toLowerCase().includes(find.trim().toLowerCase()));
  const add = () => {
    const r = addOutgoing(sh, name, Date.now());
    if (!r.ok)
      return say(
        r.reason === 'bad_name'
          ? 'Type a display name of 3 to 32 letters, numbers, spaces, _ . or -'
          : 'That name is already on a list.',
        true,
      );
    void game({ type: 'shop.add', name });
    setName('');
  };
  const recent = sh.friends.slice(0, 5);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="grid gap-4">
        <Panel
          title="Friends"
          actions={
            <button className="btn" onClick={() => void game({ type: 'shop.demo' })}>
              Add demo profiles
            </button>
          }
        >
          <form
            className="grid grid-cols-[1fr_auto] items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Text
              label="Add a friend by display name"
              value={name}
              onChange={setName}
              maxLength={32}
              placeholder="Their Fortnite name"
            />
            <button className="btn btn-primary" type="submit">
              Send simulated request
            </button>
          </form>
          <p className="mt-1 text-xs text-muted">
            The request stays on LiveLoom. Nothing goes to Epic Games.
          </p>
          <div className="mt-3">
            <Text label="Search friends" value={find} onChange={setFind} maxLength={32} />
          </div>
          {list.length ? (
            <ul className="mt-3 grid gap-2">
              {list.map((f) => (
                <FriendCard key={f.key} f={f} onGift={onGift} />
              ))}
            </ul>
          ) : (
            <Empty>
              {sh.friends.length
                ? 'No friends match.'
                : 'No friends yet. Add demo profiles to try everything.'}
            </Empty>
          )}
        </Panel>
      </div>
      <div className="grid gap-4">
        <Panel
          title="Incoming requests"
          actions={
            sh.requests.length > 1 && (
              <button className="btn" onClick={() => void game({ type: 'shop.acceptAll' })}>
                Accept all
              </button>
            )
          }
        >
          {sh.requests.length ? (
            <ul className="grid gap-2">
              {sh.requests.map((r) => (
                <li key={r.key} className="rounded-lg border border-line p-2 text-sm">
                  <b>{r.epic}</b> <span className="text-muted">chat name {r.name}</span>
                  <div className="row mt-1">
                    <button
                      className="btn btn-primary"
                      onClick={() => void game({ type: 'shop.accept', key: r.key })}
                    >
                      Accept
                    </button>
                    <button className="btn" onClick={() => void game({ type: 'shop.decline', key: r.key })}>
                      Decline
                    </button>
                    <button className="btn" onClick={() => void game({ type: 'shop.block', key: r.key })}>
                      Block
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>None waiting.</Empty>
          )}
        </Panel>
        <Panel title="Outgoing requests">
          {sh.outgoing.length ? (
            <ul className="grid gap-2">
              {sh.outgoing.map((o) => (
                <li key={o.key} className="rounded-lg border border-line p-2 text-sm">
                  <b>{o.epic}</b> <span className="text-muted">pending</span>
                  <div className="row mt-1">
                    <button
                      className="btn"
                      onClick={() => {
                        void acceptOutgoing(sh, o.key, Date.now());
                        void game({ type: 'shop.outAccept', key: o.key });
                      }}
                    >
                      Simulate accepted
                    </button>
                    <button className="btn" onClick={() => void game({ type: 'shop.outCancel', key: o.key })}>
                      Cancel
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>None pending.</Empty>
          )}
        </Panel>
        <Panel title="Recently added">
          {recent.length ? (
            <ul className="grid gap-1 text-sm">
              {recent.map((f) => (
                <li key={f.key} className="flex items-center gap-2">
                  <FriendFace f={f} size={24} /> {f.epic}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nobody yet.</Empty>
          )}
        </Panel>
        <Panel title="Blocked">
          {sh.blocked.length ? (
            <ul className="grid gap-1 text-sm">
              {sh.blocked.map((b) => (
                <li key={b.key} className="flex items-center justify-between gap-2">
                  {b.epic}
                  <button className="btn" onClick={() => void game({ type: 'shop.unblock', key: b.key })}>
                    Unblock
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nobody is blocked.</Empty>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Gifts({ state, onGift }: { state: Snapshot; onGift: (item: string, key?: string) => void }) {
  const sh = state.shopAdmin;
  const now = useNow(1000);
  const giftable = visibleItems(sh).filter((i) => i.giftable);
  const [item, setItem] = useState(giftable[0]?.name ?? '');
  const [to, setTo] = useState('');
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Send a simulated gift">
        {!giftable.length || !sh.friends.length ? (
          <Empty>You need at least one giftable item and one friend.</Empty>
        ) : (
          <>
            <Select
              label="Item"
              value={findItem(sh, item) ? item : giftable[0]!.name}
              options={giftable.map((i) => [i.name, `${i.name} (${money(i.price)})`] as [string, string])}
              onChange={setItem}
            />
            <Select
              label="Recipient"
              value={sh.friends.some((f) => f.key === to) ? to : sh.friends[0]!.key}
              options={sh.friends.map((f) => [f.key, f.epic] as [string, string])}
              onChange={setTo}
            />
            <div className="row mt-3">
              <button
                className="btn btn-primary"
                onClick={() =>
                  onGift(
                    findItem(sh, item) ? item : giftable[0]!.name,
                    sh.friends.some((f) => f.key === to) ? to : sh.friends[0]!.key,
                  )
                }
              >
                Review and send
              </button>
            </div>
          </>
        )}
      </Panel>
      <Panel title="Gift queue (!gift)">
        {sh.queue.length ? (
          <ul className="grid gap-2">
            {sh.queue.map((q, i) => (
              <li key={q.id} className="rounded-lg border border-line p-2 text-sm">
                <b>#{i + 1}</b> {q.epic} wants <b>{q.item}</b> ({money(q.price)}){q.tag ? ` · ${q.tag}` : ''}
                <div className="row mt-1">
                  <button
                    className="btn btn-primary"
                    onClick={() => void game({ type: 'shop.fulfil', id: q.id })}
                  >
                    Send simulated gift
                  </button>
                  <button className="btn" onClick={() => void game({ type: 'shop.unqueue', id: q.id })}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nobody is in the queue. Viewers type !gift 1 in chat.</Empty>
        )}
      </Panel>
      <Panel className="lg:col-span-2" title="Gift history">
        {sh.gifts.length ? (
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col">When</th>
                  <th scope="col">To</th>
                  <th scope="col">Item</th>
                  <th scope="col" className="text-right">
                    Price
                  </th>
                  <th scope="col" className="text-right">
                    Balance after
                  </th>
                  <th scope="col">How</th>
                </tr>
              </thead>
              <tbody>
                {sh.gifts.map((g) => (
                  <tr key={g.id} className="border-t border-line">
                    <td className="py-1 pr-2 whitespace-nowrap">{ago(g.at, now)}</td>
                    <td className="pr-2">{g.epic}</td>
                    <td className="pr-2">{g.item}</td>
                    <td className="text-right">{money(g.price)}</td>
                    <td className="text-right">{money(g.balanceAfter)}</td>
                    <td className="pl-2">{g.by === 'chat' ? 'Chat queue' : 'Panel'} · simulated</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No simulated gifts yet.</Empty>
        )}
      </Panel>
    </div>
  );
}

function Stream({ state }: { state: Snapshot }) {
  const sh = state.shopAdmin;
  const [maxGifts, setMaxGifts] = useState(sh.maxGiftsPerFriend);
  const [jump, setJump] = useState(sh.jump);
  const [pickText, setPickText] = useState(sh.pickMessage);
  const testMode = sh.source === 'demo';
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Viewers" actions={<SourceTag source={sh.source} />}>
        <p className="mb-3 text-sm text-muted">
          Viewers type <b>!friend YourFortniteName</b> to become a simulated friend and <b>!gift 1</b> to join
          the gift queue. Chat comes from the platforms you connect in LiveLoom (Twitch chat, TikTok LIVE
          through the helper, and others). Nothing is scraped from private accounts.
        </p>
        <div className="row">
          <button className="btn btn-primary" onClick={() => void saveConfig(sh, { open: !sh.open })}>
            {sh.open ? 'Close the shop to viewers' : 'Open the shop to viewers'}
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          <Select
            label="Viewers from"
            value={sh.source}
            options={[
              ['demo', 'Test viewers (demo)'],
              ['live', 'Live chat'],
            ]}
            onChange={(source) => {
              if (
                source !== sh.source &&
                !confirm('Switching clears the friends, requests and gift queue. Continue?')
              )
                return;
              void saveConfig(sh, { source: source as 'demo' | 'live' });
            }}
          />
          <Check
            label="Accept friend requests automatically"
            checked={sh.autoAccept}
            onChange={(v) => void saveConfig(sh, { autoAccept: v })}
          />
          <Select
            label="Who can join the gift queue"
            value={sh.queueFor}
            options={[
              ['everyone', 'Everyone'],
              ['followers', 'Followers and subscribers'],
              ['subscribers', 'Subscribers only'],
            ]}
            onChange={(queueFor) => void saveConfig(sh, { queueFor: queueFor as 'everyone' })}
          />
          <Num
            label="Gifts per friend"
            value={maxGifts}
            min={1}
            max={50}
            onChange={(v) => {
              setMaxGifts(v);
              void saveConfig(sh, { maxGiftsPerFriend: v });
            }}
          />
          <Num
            label="Places followers and subscribers move up (0 is off)"
            value={jump}
            min={0}
            max={10}
            onChange={(v) => {
              setJump(v);
              void saveConfig(sh, { jump: v });
            }}
          />
        </div>
      </Panel>
      <Panel title="Manual testing mode">
        <p className="mb-3 text-sm text-muted">
          Try every feature without a livestream. The viewer buttons need the shop open with test viewers.
        </p>
        <div className="row">
          <button
            className="btn"
            disabled={!testMode || !sh.open}
            onClick={() => void demo({ type: 'comment', message: '!friend DemoPlayer' })}
          >
            Test viewer types !friend
          </button>
          <button
            className="btn"
            disabled={!testMode || !sh.open}
            onClick={() => void demo({ type: 'comment', message: '!gift 1' })}
          >
            Test viewer types !gift 1
          </button>
          <button className="btn" onClick={() => void game({ type: 'shop.test', kind: 'gift' })}>
            Play the gift animation
          </button>
          <button className="btn" onClick={() => void game({ type: 'shop.test', kind: 'purchase' })}>
            Play the purchase animation
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">The animation tests change nothing and charge nothing.</p>
      </Panel>
      <Panel title="Viewer selection">
        <p className="mb-2 text-sm text-muted">
          Picks one name at random from the gift queue, the friend requests and the friends.
        </p>
        <Text
          label="Announcement ({name} is replaced)"
          value={pickText}
          onChange={setPickText}
          maxLength={80}
        />
        <div className="row mt-2">
          <button className="btn" onClick={() => void saveConfig(sh, { pickMessage: pickText })}>
            Save announcement
          </button>
          <button className="btn btn-primary" onClick={() => void game({ type: 'shop.pick' })}>
            Pick a random viewer
          </button>
        </div>
        {sh.pick && (
          <p className="mt-2 text-sm">
            Last pick: <b>{sh.pick.name}</b>
          </p>
        )}
      </Panel>
      <Panel title="Viewers who follow or subscribe">
        {sh.friends.length ? (
          <ul className="grid gap-1 text-sm">
            {sh.friends.slice(0, 12).map((f) => (
              <li key={f.key} className="flex items-center justify-between gap-2">
                {f.epic}
                <span className="row">
                  {(['follower', 'subscriber'] as const).map((lv) => (
                    <button
                      key={lv}
                      className="btn"
                      aria-pressed={sh.supporters[f.key] === lv}
                      onClick={() =>
                        void game({
                          type: 'shop.supporter',
                          key: f.key,
                          level: sh.supporters[f.key] === lv ? 'none' : lv,
                        })
                      }
                    >
                      {sh.supporters[f.key] === lv ? `${lv} ✓` : lv}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No friends yet.</Empty>
        )}
      </Panel>
    </div>
  );
}

function Overlays({ state }: { state: Snapshot }) {
  const sh = state.shopAdmin;
  const has = (o: StoredOverlay, k: ElementKind) => o.elements.some((e) => e.kind === k);
  const create = async (template: string) => {
    const o = await post<StoredOverlay>('/api/overlays', { template });
    if (o) navigate(`/app/overlays/${o.id}`);
  };
  const toggle = (o: StoredOverlay, kind: ElementKind) => {
    const { token: _t, ...doc } = o;
    const hide = doc.elements.some((e) => e.kind === kind && !e.hidden);
    void post(`/api/overlays/${o.id}`, {
      ...doc,
      elements: doc.elements.map((e) => (e.kind === kind ? { ...e, hidden: hide } : e)),
    });
  };
  const together = TEMPLATES.find((t) => t.id === 'shop')!;
  return (
    <div className="grid gap-4">
      <Panel
        title="Overlays"
        actions={
          <button className="btn" onClick={() => void create('shop')}>
            Create all six together
          </button>
        }
      >
        <p className="text-sm text-muted">
          Every overlay has its own link, and the page behind it is transparent so your game shows through.
          Create one, then open it on the Overlays page to copy the link for OBS. On the self-hosted build the
          links work inside OBS and update live. On the website, open the Studio link in a window of this
          browser and capture that window. Template: {together.name}.
        </p>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2">
        {OVERLAYS.map((o) => {
          const docs = state.overlays.filter((d) => has(d, o.kind));
          return (
            <Panel key={o.kind} title={o.name}>
              <p className="mb-2 text-sm text-muted">{o.what}</p>
              {docs.map((d) => {
                const on = d.elements.some((e) => e.kind === o.kind && !e.hidden);
                return (
                  <div
                    key={d.id}
                    className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2 text-sm"
                  >
                    <span className="min-w-0 truncate">
                      {d.name} · {d.width}×{d.height} · {on ? 'on' : 'off'}
                    </span>
                    <span className="row">
                      <Link to={`/app/overlays/${d.id}`} className="btn">
                        Edit
                      </Link>
                      <button className="btn" onClick={() => toggle(d, o.kind)}>
                        {on ? 'Turn off' : 'Turn on'}
                      </button>
                      <Link to="/app/overlays" className="btn">
                        Link
                      </Link>
                    </span>
                  </div>
                );
              })}
              <div className="row">
                <button className="btn btn-primary" onClick={() => void create(o.template)}>
                  {docs.length ? 'Create another' : 'Create overlay'}
                </button>
                {o.kind === 'giftanim' && (
                  <button className="btn" onClick={() => void game({ type: 'shop.test', kind: 'gift' })}>
                    Preview
                  </button>
                )}
                {o.kind === 'viewerpick' && (
                  <button className="btn" onClick={() => void game({ type: 'shop.pick' })}>
                    Preview
                  </button>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        Source of the data on these overlays: {sh.feed.at ? 'the live shop feed' : 'your own items'}.
      </p>
    </div>
  );
}

function Settings({ state }: { state: Snapshot }) {
  const sh = state.shopAdmin;
  const [secs, setSecs] = useState(sh.giftSeconds);
  const [msg, setMsg] = useState(sh.giftMessage);
  const [cur, setCur] = useState(sh.currency);
  const sim = state.overlays.filter((o) => o.elements.some((e) => OVERLAYS.some((x) => x.kind === e.kind)));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Gift animation">
        <Num
          label="Duration in seconds"
          value={secs}
          min={3}
          max={30}
          onChange={(v) => {
            setSecs(v);
            void saveConfig(sh, { giftSeconds: v });
          }}
        />
        <div className="mt-2">
          <Text
            label="Confirmation message ({name} and {item} are replaced)"
            value={msg}
            onChange={setMsg}
            maxLength={80}
          />
          <button className="btn mt-2" onClick={() => void saveConfig(sh, { giftMessage: msg })}>
            Save message
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          <Check
            label="Play a sound effect"
            checked={sh.giftSound}
            onChange={(v) => void saveConfig(sh, { giftSound: v })}
          />
          <Check
            label="Show the V-Bucks deduction"
            checked={sh.showDeduction}
            onChange={(v) => void saveConfig(sh, { showDeduction: v })}
          />
          <Check
            label="Show the recipient's name"
            checked={sh.showRecipient}
            onChange={(v) => void saveConfig(sh, { showRecipient: v })}
          />
        </div>
        <div className="row mt-3">
          <button className="btn" onClick={() => playChime('gift')}>
            Play test sound
          </button>
          <button className="btn" onClick={() => void game({ type: 'shop.test', kind: 'gift' })}>
            Preview animation
          </button>
        </div>
      </Panel>
      <Panel title="Currency and data">
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Text label="Currency name" value={cur} onChange={setCur} maxLength={20} />
          <button
            className="btn"
            onClick={() => void saveConfig(sh, { currency: cur.trim() || sh.currency })}
          >
            Save
          </button>
        </div>
        <div className="mt-3 grid gap-2">
          <Check
            label="Update the shop automatically while the Studio is open"
            checked={sh.feed.auto}
            onChange={(v) => void saveConfig(sh, { autoFeed: v })}
          />
          <Num
            label="Minutes between updates"
            value={sh.feed.everyMin}
            min={5}
            max={180}
            onChange={(v) => void saveConfig(sh, { everyMin: v })}
          />
        </div>
        <p className="mt-3 text-sm text-muted">
          Light and dark theme and the other app settings are on the{' '}
          <Link to="/app/settings" className="underline">
            Settings page
          </Link>
          .
        </p>
      </Panel>
      <Panel title="Stream resolution">
        <p className="mb-2 text-sm text-muted">
          Each overlay has its own canvas size. Change it in that overlay's editor.
        </p>
        {sim.length ? (
          <ul className="grid gap-1 text-sm">
            {sim.map((o) => (
              <li key={o.id}>
                {o.name}: {o.width}×{o.height}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No simulator overlays yet.</Empty>
        )}
      </Panel>
      <Panel title="Reset">
        <p className="mb-2 text-sm text-muted">
          Clears friends, requests, gifts, transactions and purchases. Items and settings stay.
        </p>
        <button
          className="btn"
          onClick={() => {
            if (!confirm('Clear all simulated friends, gifts and transactions?')) return;
            void game({ type: 'shop.clear' });
            void game({ type: 'shop.balance', mode: 'reset' });
          }}
        >
          Reset the simulator
        </button>
      </Panel>
    </div>
  );
}

export function Simulator({ state }: { state: Snapshot }) {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [item, setItem] = useState<string | null>(null);
  const [gift, setGift] = useState<{ item: string; key?: string } | null>(null);
  const sh = state.shopAdmin;
  const startGift = (name: string, key?: string) => {
    if (!sh.friends.length) return say('Add a friend first. Demo profiles are on the Friends tab.', true);
    const it = findItem(sh, name);
    if (!it?.giftable) return say(it ? REFUSAL_TEXT.not_giftable : REFUSAL_TEXT.no_item, true);
    setItem(null);
    setGift({ item: name, ...(key ? { key } : {}) });
  };
  return (
    <>
      <PageHead
        title="Fortnite Live Gifting Simulator"
        intro="A fan-made streaming simulator with a saved V-Bucks wallet, friends and gifting. It is not connected to Fortnite or Epic Games, and every purchase, friend request and gift here is a simulation."
      >
        <span className="tag">
          <Coin /> {money(sh.balance)} {sh.currency}
        </span>
      </PageHead>
      <div role="tablist" aria-label="Simulator sections" className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            id={`sim-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="sim-panel"
            className={`btn ${tab === id ? 'btn-primary' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="sim-panel" aria-labelledby={`sim-tab-${tab}`}>
        {tab === 'dashboard' && <Dashboard state={state} go={setTab} onItem={setItem} />}
        {tab === 'wallet' && <Wallet state={state} />}
        {tab === 'shop' && <ShopTab state={state} onItem={setItem} />}
        {tab === 'friends' && (
          <Friends
            state={state}
            onGift={(key) => startGift(sh.items.find((i) => i.giftable)?.name ?? '', key)}
          />
        )}
        {tab === 'gifts' && <Gifts state={state} onGift={startGift} />}
        {tab === 'stream' && <Stream state={state} />}
        {tab === 'overlays' && <Overlays state={state} />}
        {tab === 'settings' && <Settings state={state} />}
      </div>
      {item && (
        <ItemDialog
          state={state}
          itemName={item}
          onClose={() => setItem(null)}
          onGift={(n) => startGift(n)}
        />
      )}
      {gift && (
        <GiftDialog
          state={state}
          itemName={gift.item}
          {...(gift.key ? { friendKey: gift.key } : {})}
          onClose={() => setGift(null)}
        />
      )}
    </>
  );
}
