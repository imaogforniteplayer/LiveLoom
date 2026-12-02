import { useState } from 'react';
import { pointsForLevel } from '../../core/games/points.ts';
import { EARN_RATES } from '../../core/games/points.ts';
import type { Reward } from '../../core/games/rewards.ts';
import { post, say, type Snapshot } from '../lib.ts';
import { Check, Empty, Num, PageHead, Panel, Select, SourceTag, Text } from '../ui.tsx';

const game = (body: Record<string, unknown>) => post('/api/games', body);
const slug = (name: string, taken: Set<string>) => {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'reward';
  let id = base,
    n = 2;
  while (taken.has(id)) id = `${base}-${n++}`;
  return id;
};
const REASONS: Record<string, string> = {
  not_enough: 'Not enough points.',
  disabled: 'That reward is switched off.',
  unknown_reward: 'That reward does not exist.',
  unknown_viewer: 'That viewer has no points.',
};

function Rewards({ state }: { state: Snapshot }) {
  const [rewards, setRewards] = useState<Reward[]>(state.rewards);
  const set = (i: number, patch: Partial<Reward>) =>
    setRewards(rewards.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Panel
      title="Rewards viewers can buy"
      actions={
        <button
          className="btn btn-primary"
          onClick={async () => (await game({ type: 'rewards.set', rewards })) && say('Rewards saved')}
        >
          Save rewards
        </button>
      }
    >
      <p className="text-sm text-muted">
        In chat, viewers type <b>!redeem</b> to see this list and <b>!redeem name</b> to buy. Points are taken
        on the server.
      </p>
      {rewards.map((r, i) => (
        <div key={r.id} className="mt-3 grid grid-cols-[1fr_6rem_auto_auto] items-end gap-2">
          <Text label="Name" value={r.name} maxLength={60} onChange={(name) => set(i, { name })} />
          <Num
            label="Cost"
            value={r.cost}
            min={1}
            max={1_000_000}
            onChange={(cost) => set(i, { cost: Math.round(cost) })}
          />
          <div className="pb-2">
            <Check label="On" checked={r.enabled} onChange={(enabled) => set(i, { enabled })} />
          </div>
          <button className="btn" onClick={() => setRewards(rewards.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button
        className="btn mt-3"
        disabled={rewards.length >= 50}
        onClick={() =>
          setRewards([
            ...rewards,
            {
              id: slug('reward', new Set(rewards.map((r) => r.id))),
              name: 'New reward',
              cost: 100,
              enabled: true,
            },
          ])
        }
      >
        Add reward
      </button>
    </Panel>
  );
}

export function RewardsPage({ state }: { state: Snapshot }) {
  const [source, setSource] = useState<'demo' | 'live'>('demo');
  const [rewardId, setRewardId] = useState('');
  const list = state.standings[source];
  const enabled = state.rewards.filter((r) => r.enabled);
  const chosen = enabled.find((r) => r.id === rewardId) ?? enabled[0];
  const redeem = async (key: string) => {
    if (!chosen) return;
    const r = await post<{ ok: true } | { ok: false; reason: string }>('/api/redeem', {
      key,
      rewardId: chosen.id,
    });
    if (r) say(r.ok ? `Redeemed ${chosen.name}` : (REASONS[r.reason] ?? 'Could not redeem.'), !r.ok);
  };
  const pending = state.redemptions.filter((r) => r.status === 'pending');
  return (
    <>
      <PageHead
        title="Points and rewards"
        intro="Viewers earn points from chat, follows, subscriptions and gifts. Every balance is worked out on the server, never in the browser."
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel
          title="Viewer points"
          actions={
            <Select
              label="Data"
              value={source}
              options={[
                ['demo', 'Demo data'],
                ['live', 'Live data'],
              ]}
              onChange={(v) => setSource(v as 'demo' | 'live')}
            />
          }
        >
          {source === 'live' && list.length === 0 && (
            <p className="mb-3 text-sm text-muted">No live viewers have earned points yet.</p>
          )}
          {enabled.length > 0 && (
            <div className="mb-3 max-w-xs">
              <Select
                label="Redeem for"
                value={chosen?.id ?? ''}
                options={enabled.map((r) => [r.id, `${r.name} (${r.cost})`] as [string, string])}
                onChange={setRewardId}
              />
            </div>
          )}
          {list.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Viewer</th>
                    <th>Level</th>
                    <th>Points</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((v) => (
                    <tr key={v.key}>
                      <th scope="row" className="break-all">
                        {v.name}
                      </th>
                      <td>{v.level}</td>
                      <td className="tabular-nums">{v.balance}</td>
                      <td>
                        <button
                          className="btn"
                          disabled={!chosen || v.balance < chosen.cost}
                          onClick={() => void redeem(v.key)}
                        >
                          Redeem
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No points yet. Send demo events from the Studio to see them added.</Empty>
          )}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold">How points and levels work</summary>
            <ul className="mt-2 list-disc pl-5 text-muted">
              <li>
                A chat message earns {EARN_RATES.comment} point, at most once every 30 seconds per viewer.
              </li>
              <li>
                A first follow earns {EARN_RATES.follow}. A subscription earns {EARN_RATES.subscription}. Each
                gift earns {EARN_RATES.gift}.
              </li>
              <li>
                Levels follow points earned in total: level 2 at {pointsForLevel(2)}, level 3 at{' '}
                {pointsForLevel(3)}, level 4 at {pointsForLevel(4)}. Spending points never lowers a level.
              </li>
              <li>
                Demo and live viewers are kept apart, so demo data can never be redeemed on a live stream.
              </li>
              <li>
                Viewers can type !points in chat. Replies reach Twitch chat only when Twitch is connected;
                other platforms are not connected for sending.
              </li>
            </ul>
          </details>
        </Panel>
        <div className="grid gap-4">
          <Panel title={`Waiting to be fulfilled (${pending.length})`}>
            {pending.length ? (
              <ul className="text-sm">
                {pending.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2"
                  >
                    <span className="break-all">
                      <b>{r.name}</b> wants {r.reward} ({r.cost}) <SourceTag source={r.source} />
                    </span>
                    <span className="row">
                      <button
                        className="btn btn-primary"
                        onClick={() => void game({ type: 'redemption.done', id: r.id })}
                      >
                        Done
                      </button>
                      <button
                        className="btn"
                        onClick={() => void game({ type: 'redemption.refund', id: r.id })}
                      >
                        Refund
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nothing waiting.</Empty>
            )}
          </Panel>
          <Rewards state={state} key={JSON.stringify(state.rewards)} />
          <Panel title="Recent point changes">
            {state.transactions.length ? (
              <ul className="text-sm">
                {state.transactions.slice(0, 12).map((t, i) => (
                  <li key={i} className="flex justify-between gap-3 border-t border-line py-1.5">
                    <span className="break-all">
                      {t.name} <span className="text-muted">{t.reason}</span> <SourceTag source={t.source} />
                    </span>
                    <b className={t.amount < 0 ? 'text-danger' : ''}>
                      {t.amount > 0 ? `+${t.amount}` : t.amount}
                    </b>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No changes yet.</Empty>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
