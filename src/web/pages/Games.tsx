import { useState } from 'react';
import { likeProgress, remaining } from '../../core/games/timers.ts';
import { demo, post, say, useNow, type Snapshot } from '../lib.ts';
import { clock, WheelGraphic } from '../overlay/Renderer.tsx';
import { Check, Empty, Num, PageHead, Panel, Select, SourceTag, Text, Link } from '../ui.tsx';
import { METRICS } from '../../core/games/challenges.ts';
import { mergeTyped, parseShopLines, shopLines } from '../../core/games/shop.ts';
import { fetchShopFeed, SHOP_FEED_URL } from '../shopFeed.ts';

const game = (body: Record<string, unknown>) => post('/api/games', body);

function WheelGame({ state }: { state: Snapshot }) {
  const [segments, setSegments] = useState(state.wheel.segments);
  // Show the result only after the wheel has stopped.
  const now = useNow(250);
  const spin = state.lastSpin;
  const settled = spin && now - spin.at > 4000;
  const set = (i: number, patch: object) =>
    setSegments(segments.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <Panel
      title="Spin the wheel"
      actions={
        <button className="btn btn-primary" onClick={() => void game({ type: 'wheel.spin' })}>
          Spin
        </button>
      }
    >
      <div className="mx-auto h-72 max-w-xs">
        <WheelGraphic wheel={state.wheel} spin={spin} />
      </div>
      <p role="status" className="min-h-6 text-center font-semibold">
        {spin ? (settled ? `Result: ${spin.label}` : 'Spinning…') : ''}
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-semibold">Edit rewards</summary>
        {segments.map((s, i) => (
          <div key={i} className="mt-2 grid grid-cols-[1fr_5rem_3.5rem_auto] items-end gap-2">
            <Text label="Reward" value={s.label} maxLength={40} onChange={(label) => set(i, { label })} />
            <Num
              label="Weight"
              value={s.weight}
              min={1}
              max={1000}
              onChange={(weight) => set(i, { weight: Math.round(weight) })}
            />
            <label className="field">
              Colour
              <input
                type="color"
                className="input"
                value={s.color}
                onChange={(e) => set(i, { color: e.target.value })}
              />
            </label>
            <button
              className="btn"
              disabled={segments.length <= 2}
              onClick={() => setSegments(segments.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </div>
        ))}
        <div className="row mt-3">
          <button
            className="btn"
            disabled={segments.length >= 24}
            onClick={() => setSegments([...segments, { label: 'New reward', weight: 1, color: '#7c3aed' }])}
          >
            Add reward
          </button>
          <button
            className="btn btn-primary"
            onClick={async () =>
              (await game({ type: 'wheel.set', wheel: { segments } })) && say('Wheel saved')
            }
          >
            Save wheel
          </button>
        </div>
      </details>
    </Panel>
  );
}

function GiveawayGame({ state }: { state: Snapshot }) {
  const g = state.giveaway;
  const [keyword, setKeyword] = useState(g.keyword);
  const [max, setMax] = useState(g.maxPerUser);
  const [source, setSource] = useState(g.source);
  return (
    <Panel
      title="Giveaway"
      actions={
        <>
          <span className="tag">{g.open ? 'Open' : 'Closed'}</span>
          <SourceTag source={g.source} />
        </>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        <Text label="Entry keyword" value={keyword} onChange={setKeyword} maxLength={30} />
        <Num label="Entries per viewer" value={max} min={1} max={100} onChange={setMax} />
        <Select
          label="Accept"
          value={source}
          options={[
            ['demo', 'Demo viewers'],
            ['live', 'Live viewers'],
          ]}
          onChange={(v) => setSource(v as 'demo' | 'live')}
        />
      </div>
      <div className="row mt-3">
        {g.open ? (
          <button className="btn" onClick={() => void game({ type: 'giveaway.close' })}>
            Close entries
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={() => void game({ type: 'giveaway.open', keyword, maxPerUser: max, source })}
          >
            Open entries
          </button>
        )}
        <button
          className="btn"
          disabled={!g.open || g.source !== 'demo'}
          onClick={() => void demo({ type: 'comment', message: g.keyword })}
        >
          Add demo entry
        </button>
        <button
          className="btn"
          disabled={!g.entries.length}
          onClick={() => void game({ type: 'giveaway.draw' })}
        >
          Draw winner
        </button>
        <button
          className="btn"
          disabled={!g.entries.length}
          onClick={() => void game({ type: 'giveaway.clear' })}
        >
          Clear entries
        </button>
      </div>
      <p className="mt-3 text-sm">
        {g.entries.length} {g.entries.length === 1 ? 'viewer' : 'viewers'},{' '}
        {g.entries.reduce((n, e) => n + e.tickets, 0)} entries.{' '}
        {g.entries
          .map((e) => e.name)
          .slice(0, 30)
          .join(', ')}
      </p>
      <h3 className="mt-3">Winners</h3>
      {g.winners.length ? (
        <ul className="text-sm">
          {g.winners.map((w) => (
            <li key={w.at} className="border-t border-line py-2">
              <b>{w.name}</b> on {w.platform} at {new Date(w.at).toLocaleTimeString()}, holding {w.tickets} of{' '}
              {w.totalTickets} entries ({w.entrants} {w.entrants === 1 ? 'viewer' : 'viewers'}){' '}
              <SourceTag source={w.source} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No draws yet.</Empty>
      )}
    </Panel>
  );
}

function SubathonGame({ state }: { state: Snapshot }) {
  const s = state.subathon;
  const now = useNow(250);
  const [startMin, setStart] = useState(s.startMs / 60000);
  const [maxMin, setMax] = useState(s.maxMs / 60000);
  const [per, setPer] = useState(s.secondsPer);
  const left = remaining(s, now);
  return (
    <Panel title="Subathon timer" actions={<SourceTag source={s.source} />}>
      <p className="text-center text-5xl font-bold tabular-nums">{clock(left)}</p>
      <div className="row mt-3 justify-center">
        {s.endsAt && left > 0 ? (
          <button className="btn" onClick={() => void game({ type: 'subathon.pause' })}>
            Pause
          </button>
        ) : (
          <button
            className="btn btn-primary"
            disabled={left <= 0}
            onClick={() => void game({ type: 'subathon.start' })}
          >
            {s.endsAt === null && s.pausedMs < s.startMs ? 'Resume' : 'Start'}
          </button>
        )}
        <button className="btn" onClick={() => void game({ type: 'subathon.reset' })}>
          Reset
        </button>
        <button className="btn" onClick={() => void demo({ type: 'subscription' })}>
          Demo subscription
        </button>
      </div>
      <p className="mt-2 text-center text-sm text-muted">Events add time only while the timer runs.</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-semibold">Timer settings</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Num label="Starting minutes" value={startMin} min={1} max={1440} onChange={setStart} />
          <Num label="Maximum minutes" value={maxMin} min={1} max={10080} onChange={setMax} />
          {(['follow', 'subscription', 'gift'] as const).map((k) => (
            <Num
              key={k}
              label={`Seconds per ${k}`}
              value={per[k]}
              min={0}
              max={3600}
              onChange={(v) => setPer({ ...per, [k]: Math.round(v) })}
            />
          ))}
        </div>
        <button
          className="btn mt-3"
          onClick={async () =>
            (await game({ type: 'subathon.config', startMin, maxMin, secondsPer: per })) &&
            say('Saved and reset')
          }
        >
          Save and reset timer
        </button>
      </details>
    </Panel>
  );
}

function LikeathonGame({ state }: { state: Snapshot }) {
  const l = state.likeathon,
    p = likeProgress(l);
  const [text, setText] = useState(l.milestones.map((m) => `${m.at} ${m.reward}`).join('\n'));
  const save = async () => {
    const milestones = text
      .split('\n')
      .filter((x) => x.trim())
      .map((line) => {
        const [at, ...reward] = line.trim().split(/\s+/);
        return { at: Number(at), reward: reward.join(' ') };
      });
    if (await game({ type: 'likeathon.milestones', milestones })) say('Milestones saved');
  };
  return (
    <Panel title="Likeathon" actions={<SourceTag source={l.source} />}>
      <p className="font-semibold">
        {l.likes} likes. {p.next ? `Next: ${p.next.reward} at ${p.next.at}` : 'All milestones reached'}
      </p>
      <div
        className="mt-2 h-4 overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-label="Likeathon progress"
        aria-valuenow={Math.round(p.fraction * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full bg-violet transition-all" style={{ width: `${p.fraction * 100}%` }} />
      </div>
      <div className="row mt-3">
        <button className="btn" onClick={() => void demo({ type: 'like', count: 50 })}>
          Send 50 demo likes
        </button>
        <button className="btn" onClick={() => void game({ type: 'likeathon.reset' })}>
          Reset likes
        </button>
      </div>
      <label className="field mt-3">
        Milestones, one per line: likes then reward
        <textarea className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="btn mt-2" onClick={() => void save()}>
        Save milestones
      </button>
    </Panel>
  );
}

function DropGame({ state }: { state: Snapshot }) {
  const d = state.drop;
  const [keyword, setKeyword] = useState(d.keyword);
  const [source, setSource] = useState(d.source);
  const [cooldownSec, setCooldown] = useState(d.cooldownSec);
  const [rewards, setRewards] = useState(d.rewards);
  const set = (i: number, patch: object) =>
    setRewards(rewards.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const total = rewards.reduce((n, r) => n + r.weight, 0);
  return (
    <Panel
      title="Points Drop"
      actions={
        d.open ? (
          <button className="btn" onClick={() => void game({ type: 'drop.close' })}>
            Close drop
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={async () =>
              (await game({ type: 'drop.open', drop: { keyword, source, cooldownSec, rewards } })) &&
              say('Drop is open')
            }
          >
            Open drop
          </button>
        )
      }
    >
      <p className="text-sm text-muted">
        While open, a viewer who types the keyword gets a random number of points. The draw and the points are
        worked out on the server, and each viewer waits between catches.
      </p>
      <p role="status" className="mt-2 font-semibold">
        {d.open ? (
          <>
            Open for <b>{d.keyword}</b> <SourceTag source={d.source} />
          </>
        ) : (
          'Closed'
        )}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Text label="Keyword" value={keyword} maxLength={30} onChange={setKeyword} />
        <Select
          label="Count viewers from"
          value={source}
          options={[
            ['demo', 'Demo data'],
            ['live', 'Live data'],
          ]}
          onChange={(v) => setSource(v as 'demo' | 'live')}
        />
        <Num label="Seconds between catches" value={cooldownSec} min={0} max={3600} onChange={setCooldown} />
      </div>
      <h3 className="mt-4 text-sm font-semibold">Prizes</h3>
      {rewards.map((r, i) => (
        <div key={i} className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <Num
            label="Points"
            value={r.points}
            min={1}
            max={10000}
            onChange={(points) => set(i, { points: Math.round(points) })}
          />
          <Num
            label={`Weight (${Math.round((r.weight / total) * 100)}% chance)`}
            value={r.weight}
            min={1}
            max={1000}
            onChange={(weight) => set(i, { weight: Math.round(weight) })}
          />
          <button
            className="btn"
            disabled={rewards.length <= 1}
            onClick={() => setRewards(rewards.filter((_, j) => j !== i))}
          >
            Remove
          </button>
        </div>
      ))}
      <div className="row mt-3">
        <button
          className="btn"
          disabled={rewards.length >= 10}
          onClick={() => setRewards([...rewards, { points: 10, weight: 10 }])}
        >
          Add prize
        </button>
        <button className="btn" onClick={() => void game({ type: 'drop.clear' })}>
          Clear recent catches
        </button>
      </div>
      <h3 className="mt-4 text-sm font-semibold">Recent catches</h3>
      {d.recent.length ? (
        <ul className="text-sm">
          {d.recent.slice(0, 8).map((r) => (
            <li key={r.id} className="flex justify-between gap-3 border-t border-line py-1.5">
              <span className="break-all">{r.user}</span>
              <b>+{r.points}</b>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No catches yet.</Empty>
      )}
    </Panel>
  );
}

const METRIC_LABEL: Record<string, string> = {
  likes: 'likes',
  gifts: 'gifts',
  follows: 'follows',
  subscriptions: 'subscriptions',
  comments: 'chat messages',
  shares: 'shares',
};
function ChallengeGame({ state }: { state: Snapshot }) {
  const [title, setTitle] = useState('Reach the goal together');
  const [metric, setMetric] = useState<(typeof METRICS)[number]>('likes');
  const [target, setTarget] = useState(100);
  const [minutes, setMinutes] = useState(0);
  const [reward, setReward] = useState('');
  const [source, setSource] = useState<'demo' | 'live'>('demo');
  const now = useNow(1000);
  return (
    <Panel title="Viewer challenges">
      <p className="text-sm text-muted">
        Set a shared target for the chat. Only events from the chosen data count, and a challenge is won once.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Text label="Name" value={title} maxLength={80} onChange={setTitle} />
        <Select
          label="Counts"
          value={metric}
          options={METRICS.map((m) => [m, METRIC_LABEL[m]!] as [string, string])}
          onChange={(v) => setMetric(v as typeof metric)}
        />
        <Num
          label="Target"
          value={target}
          min={1}
          max={1_000_000_000}
          onChange={(n) => setTarget(Math.round(n))}
        />
        <Num
          label="Time limit in minutes (0 for none)"
          value={minutes}
          min={0}
          max={1440}
          onChange={(n) => setMinutes(Math.round(n))}
        />
        <Text label="Reward (shown when won)" value={reward} maxLength={120} onChange={setReward} />
        <Select
          label="Count viewers from"
          value={source}
          options={[
            ['demo', 'Demo data'],
            ['live', 'Live data'],
          ]}
          onChange={(v) => setSource(v as 'demo' | 'live')}
        />
      </div>
      <button
        className="btn btn-primary mt-3"
        disabled={!title.trim()}
        onClick={async () =>
          (await game({
            type: 'challenge.create',
            challenge: { title: title.trim(), metric, target, durationSec: minutes * 60, reward, source },
          })) && say('Challenge started')
        }
      >
        Start challenge
      </button>
      {state.challenges.length === 0 ? (
        <Empty>No challenges yet.</Empty>
      ) : (
        <ul className="mt-4 grid gap-3">
          {state.challenges.map((c) => (
            <li key={c.id} className="rounded-lg border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="break-words">{c.title}</b>
                <span className="row">
                  <SourceTag source={c.source} />
                  <span className="tag">
                    {c.status === 'active' ? 'Active' : c.status === 'won' ? 'Won' : 'Expired'}
                  </span>
                </span>
              </div>
              <div
                className="mt-2 h-3 overflow-hidden rounded-full bg-raised"
                role="progressbar"
                aria-label={`${c.title} progress`}
                aria-valuenow={c.progress}
                aria-valuemin={0}
                aria-valuemax={c.target}
              >
                <div className="h-full bg-violet" style={{ width: `${(c.progress / c.target) * 100}%` }} />
              </div>
              <div className="mt-1 flex flex-wrap justify-between gap-2 text-muted">
                <span>
                  {c.progress} of {c.target} {METRIC_LABEL[c.metric]}
                </span>
                {c.status === 'active' && c.endsAt && (
                  <span>{Math.max(0, Math.ceil((c.endsAt - now) / 1000))} s left</span>
                )}
                {c.reward && <span>Reward: {c.reward}</span>}
              </div>
              <button className="btn mt-2" onClick={() => void game({ type: 'challenge.remove', id: c.id })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ShopGame({ state }: { state: Snapshot }) {
  const sh = state.shopAdmin;
  const [amount, setAmount] = useState(1000);
  const [currency, setCurrency] = useState(sh.currency);
  const [maxGifts, setMaxGifts] = useState(sh.maxGiftsPerFriend);
  const [jump, setJump] = useState(sh.jump);
  const [lines, setLines] = useState(shopLines(sh.items));
  const [pick, setPick] = useState('0');
  const [note, setNote] = useState('');
  const config = (
    patch: Partial<{
      open: boolean;
      source: 'demo' | 'live';
      autoAccept: boolean;
      autoFeed: boolean;
      queueFor: 'everyone' | 'followers' | 'subscribers';
    }>,
  ) =>
    game({
      type: 'shop.config',
      currency: currency.trim() || sh.currency,
      open: sh.open,
      source: sh.source,
      autoAccept: sh.autoAccept,
      maxGiftsPerFriend: maxGifts,
      autoFeed: sh.feed.auto,
      queueFor: sh.queueFor,
      jump,
      ...patch,
    });
  const balance = (mode: 'add' | 'remove' | 'set') => game({ type: 'shop.balance', mode, amount });
  const refresh = async () => {
    setNote('Asking the shop feed…');
    const r = await fetchShopFeed();
    if (!r.ok) return setNote(r.error);
    await game({ type: 'shop.items', items: r.items, fromFeed: true });
    setLines(shopLines(r.items));
    setNote(`Copied ${r.items.length} items from the feed.`);
  };
  return (
    <Panel
      title="Item shop"
      actions={
        <>
          <span className="tag">{sh.open ? 'Open' : 'Closed'}</span>
          <SourceTag source={sh.source} />
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">
        Not connected to Fortnite or Epic Games, so it cannot send anything for you. Viewers give their
        Fortnite username and ask for items. You send the real friend request and gift in Fortnite, then press
        the button here, and the overlay shows it as sent. The balance is a number you keep in step with your
        own V-Bucks. Add the pieces to an overlay and use that overlay's Studio link so changes show live.
      </p>
      <h3>Balance</h3>
      <p className="my-1 text-2xl font-bold" aria-live="polite">
        {sh.balance.toLocaleString('en-US')} {sh.currency}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Num label="Amount" value={amount} min={0} max={1_000_000_000} onChange={setAmount} />
        <Text label="Currency name" value={currency} onChange={setCurrency} maxLength={20} />
      </div>
      <div className="row mt-2">
        <button className="btn btn-primary" onClick={() => void balance('add')}>
          Add
        </button>
        <button className="btn" onClick={() => void balance('remove')}>
          Remove
        </button>
        <button className="btn" onClick={() => void balance('set')}>
          Set to amount
        </button>
        <button className="btn" onClick={() => void config({})}>
          Save name, limits and places
        </button>
      </div>
      <h3 className="mt-4">Viewers</h3>
      <div className="grid grid-cols-2 gap-2">
        <Select
          label="Accept viewers from"
          value={sh.source}
          options={[
            ['demo', 'Demo viewers'],
            ['live', 'Live viewers'],
          ]}
          onChange={(v) => void config({ source: v as 'demo' | 'live' })}
        />
        <Num label="Gifts per friend" value={maxGifts} min={1} max={50} onChange={setMaxGifts} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Select
          label="Who can join the gift queue"
          value={sh.queueFor}
          options={[
            ['everyone', 'Any friend'],
            ['followers', 'Followers and subscribers only'],
            ['subscribers', 'Subscribers only'],
          ]}
          onChange={(v) => void config({ queueFor: v as 'everyone' | 'followers' | 'subscribers' })}
        />
        <Num
          label="Followers and subscribers move up (places, 0 is off)"
          value={jump}
          min={0}
          max={10}
          onChange={setJump}
        />
      </div>
      <p className="mt-1 text-xs text-muted">
        LiveLoom only knows who followed or subscribed while it was open and watching. Mark anyone else by
        hand in the friends list below.
      </p>
      <div className="mt-2 grid gap-1">
        <Check
          label="Mark requests as sent automatically (skip the button)"
          checked={sh.autoAccept}
          onChange={(v) => void config({ autoAccept: v })}
        />
      </div>
      <div className="row mt-2">
        <button className="btn btn-primary" onClick={() => void config({ open: !sh.open })}>
          {sh.open ? 'Close the shop' : 'Open the shop'}
        </button>
        <button
          className="btn"
          disabled={sh.source !== 'demo' || !sh.open}
          onClick={() => void demo({ type: 'comment', message: '!friend DemoPlayer' })}
        >
          Add demo friend request
        </button>
      </div>
      <p className="mt-2 text-sm">
        Viewers type <b>!friend YourFortniteName</b>. After you send the request in Fortnite, press Request
        sent and the overlay shows it. Then <b>!gift 2</b> puts that friend in the gift queue for item 2.
        Press Gift sent after you gift it in Fortnite, and the price comes off the balance.
      </p>
      <h3 className="mt-3">Friend requests to send ({sh.requests.length})</h3>
      {sh.requests.length ? (
        <>
          <ul className="text-sm">
            {sh.requests.map((r) => (
              <li key={r.key} className="row border-t border-line py-2">
                <span className="flex-1 truncate">
                  <b>{r.epic}</b> <span className="text-muted">chat name {r.name}</span>
                </span>
                <button
                  className="btn btn-primary"
                  onClick={() => void game({ type: 'shop.accept', key: r.key })}
                >
                  Request sent
                </button>
                <button className="btn" onClick={() => void game({ type: 'shop.decline', key: r.key })}>
                  Decline
                </button>
              </li>
            ))}
          </ul>
          <button className="btn mt-2" onClick={() => void game({ type: 'shop.acceptAll' })}>
            All requests sent
          </button>
        </>
      ) : (
        <p className="text-sm text-muted">None waiting.</p>
      )}
      <h3 className="mt-3">Friends ({sh.friends.length})</h3>
      {sh.friends.length ? (
        <>
          <Select
            label="Item to gift"
            value={pick}
            options={sh.items.map((it, i): [string, string] => [
              String(i),
              `#${i + 1} ${it.name} (${it.price})`,
            ])}
            onChange={setPick}
          />
          <ul className="text-sm">
            {sh.friends.slice(0, 30).map((f) => (
              <li key={f.key} className="row border-t border-line py-2">
                <span className="flex-1 truncate">
                  <b>{f.epic}</b> <span className="text-muted">chat name {f.name}</span>
                </span>
                <button
                  className="btn btn-primary"
                  disabled={!sh.items[Number(pick)] || sh.balance < (sh.items[Number(pick)]?.price ?? 0)}
                  onClick={() => void game({ type: 'shop.gift', key: f.key, item: Number(pick) })}
                >
                  Gift
                </button>
                <button
                  className="btn"
                  aria-label={`Mark ${f.epic} as a follower`}
                  onClick={() =>
                    void game({
                      type: 'shop.supporter',
                      key: f.key,
                      level: sh.supporters[f.key] === 'follower' ? 'none' : 'follower',
                    })
                  }
                >
                  {sh.supporters[f.key] === 'follower' ? 'Follower ✓' : 'Follower'}
                </button>
                <button
                  className="btn"
                  aria-label={`Mark ${f.epic} as a subscriber`}
                  onClick={() =>
                    void game({
                      type: 'shop.supporter',
                      key: f.key,
                      level: sh.supporters[f.key] === 'subscriber' ? 'none' : 'subscriber',
                    })
                  }
                >
                  {sh.supporters[f.key] === 'subscriber' ? 'Subscriber ✓' : 'Subscriber'}
                </button>
                <button className="btn" onClick={() => void game({ type: 'shop.unfriend', key: f.key })}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">No friends yet.</p>
      )}
      <h3 className="mt-3">Gift queue ({sh.queue.length})</h3>
      {sh.queue.length ? (
        <ol className="text-sm">
          {sh.queue.map((q, i) => (
            <li key={q.id} className="row border-t border-line py-2">
              <span className="flex-1 truncate">
                {i + 1}. <b>{q.item}</b> for <b>{q.epic}</b> ({q.price.toLocaleString('en-US')} {sh.currency})
              </span>
              <button
                className="btn btn-primary"
                disabled={sh.balance < q.price}
                onClick={() => void game({ type: 'shop.fulfil', id: q.id })}
              >
                Gift sent
              </button>
              <button className="btn" onClick={() => void game({ type: 'shop.unqueue', id: q.id })}>
                Remove
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">Nobody is waiting for a gift.</p>
      )}
      <h3 className="mt-3">Gifts sent</h3>
      {sh.gifts.length ? (
        <ul className="text-sm">
          {sh.gifts.slice(0, 10).map((g) => (
            <li key={`${g.at}${g.toKey}`} className="border-t border-line py-1">
              {g.item} to {g.epic} for {g.price.toLocaleString('en-US')} {sh.currency}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No gifts yet.</p>
      )}
      <button className="btn mt-2" onClick={() => void game({ type: 'shop.clear' })}>
        Clear requests, friends, queue and gifts
      </button>
      <h3 className="mt-4">Items in the shop</h3>
      <p className="text-sm text-muted">
        One item per line: name | price | rarity | type | row. Rarity is common, uncommon, rare, epic,
        legendary or series. The sample items are made up; type in your own prices or copy today's shop below.
      </p>
      <label className="field mt-2">
        <span>Items</span>
        <textarea
          className="input"
          rows={8}
          value={lines}
          onChange={(e) => setLines(e.target.value)}
          aria-label="Items in the shop"
        />
      </label>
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
        <button className="btn" onClick={() => void refresh()}>
          Copy today's shop from the feed
        </button>
      </div>
      <Check
        label="Update from the feed every 30 minutes while the Studio is open"
        checked={sh.feed.auto}
        onChange={(v) => void config({ autoFeed: v })}
      />
      <p role="status" className="mt-2 min-h-5 text-sm">
        {note}
        {sh.feed.at
          ? ` Items last copied from the feed at ${new Date(sh.feed.at).toLocaleTimeString()}.`
          : ''}
      </p>
      <p className="text-xs text-muted">
        The feed is {SHOP_FEED_URL}, an unofficial community service. It is not run by Epic Games and may be
        wrong, late or unavailable. Pictures come from it and belong to Epic Games.
      </p>
    </Panel>
  );
}

export function Games({ state }: { state: Snapshot }) {
  return (
    <>
      <PageHead title="Games" intro="Run a game here and add its widget to an overlay to show it on stream.">
        <Link to="/app/overlays" className="btn">
          Add to an overlay
        </Link>
      </PageHead>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <WheelGame state={state} />
        <GiveawayGame state={state} />
        <ShopGame state={state} />
        <SubathonGame state={state} />
        <LikeathonGame state={state} />
        <DropGame state={state} />
        <ChallengeGame state={state} />
      </div>
    </>
  );
}
