import { useState } from 'react';
import { likeProgress, remaining } from '../../core/games/timers.ts';
import { demo, post, say, useNow, type Snapshot } from '../lib.ts';
import { clock, WheelGraphic } from '../overlay/Renderer.tsx';
import { Empty, Num, PageHead, Panel, Select, SourceTag, Text, Link } from '../ui.tsx';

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
        <SubathonGame state={state} />
        <LikeathonGame state={state} />
      </div>
    </>
  );
}
