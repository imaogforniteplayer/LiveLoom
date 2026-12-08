import { useEffect, useState } from 'react';
import { topGifters } from '../../core/stats.ts';
import type { Totals } from '../../core/history.ts';
import { get, saveFile, type Snapshot } from '../lib.ts';
import { download, Empty, PageHead, Panel, Select, SourceTag } from '../ui.tsx';

interface History {
  days: Record<'demo' | 'live', { day: string; totals: Totals; events: number }[]>;
  weeks: Record<'demo' | 'live', { week: string; totals: Totals; events: number }[]>;
  sessions: {
    id: string;
    source: 'demo' | 'live';
    startedAt: string;
    endedAt: string;
    events: number;
    totals: Totals;
  }[];
}

function HistoryPanel({ source, refresh }: { source: 'demo' | 'live'; refresh: number }) {
  const [h, setH] = useState<History | null>(null);
  const [metric, setMetric] = useState<keyof Totals>('likes');
  useEffect(() => {
    void get<History>('/api/history').then(setH);
  }, [refresh]);
  if (!h) return <Panel title="History">Loading…</Panel>;
  const days = h.days[source];
  const weeks = h.weeks[source];
  const values = days.map((d) => d.totals[metric]);
  const max = Math.max(1, ...values);
  const sessions = h.sessions.filter((x) => x.source === source);
  const none = days.every((d) => d.events === 0);
  const W = 600,
    H = 140,
    bw = W / days.length;
  const csv = () =>
    download(
      `liveloom-${source}-daily.csv`,
      [
        'date,source,events,' + Object.keys(days[0]!.totals).join(','),
        ...days.map((d) => [d.day, source, d.events, ...Object.values(d.totals)].join(',')),
      ].join('\n'),
      'text/csv',
    );
  return (
    <Panel
      title="History, last 30 days"
      actions={
        <>
          <Select
            label="Measure"
            value={metric}
            options={Object.keys(days[0]!.totals)}
            onChange={(v) => setMetric(v as keyof Totals)}
          />
          <button className="btn self-end" onClick={csv}>
            Export daily totals (CSV)
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">
        <SourceTag source={source} /> Only days the app was running and receiving events are counted.
      </p>
      {none ? (
        <Empty>
          {source === 'live'
            ? 'No live days recorded yet. Nothing is connected or nothing has happened.'
            : 'No demo days recorded yet.'}
        </Empty>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${W} ${H + 22}`}
            role="img"
            aria-label={`Daily ${metric} for the last 30 days, highest ${max}`}
            className="w-full"
          >
            <line x1="0" x2={W} y1={H} y2={H} stroke="currentColor" opacity=".3" />
            {values.map((v, i) => (
              <rect
                key={days[i]!.day}
                x={i * bw + 1}
                width={Math.max(1, bw - 2)}
                y={H - (v / max) * (H - 14)}
                height={(v / max) * (H - 14)}
                rx="2"
                className="fill-violet"
              >
                <title>{`${days[i]!.day}: ${v}`}</title>
              </rect>
            ))}
            <text x="0" y="10" fontSize="10" fill="currentColor" opacity=".7">
              {max}
            </text>
            <text x="0" y={H + 15} fontSize="10" fill="currentColor" opacity=".7">
              {days[0]!.day}
            </text>
            <text x={W} y={H + 15} fontSize="10" textAnchor="end" fill="currentColor" opacity=".7">
              {days.at(-1)!.day}
            </text>
          </svg>
          <div className="table-wrap mt-3">
            <table className="data">
              <thead>
                <tr>
                  <th>Week starting</th>
                  <th>Events</th>
                  <th className="capitalize">{metric}</th>
                </tr>
              </thead>
              <tbody>
                {weeks
                  .slice(-8)
                  .reverse()
                  .map((w) => (
                    <tr key={w.week}>
                      <th scope="row">{w.week}</th>
                      <td>{w.events}</td>
                      <td>{w.totals[metric]}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h3 className="mt-4 text-sm font-semibold">Past sessions</h3>
      {sessions.length ? (
        <div className="table-wrap mt-2">
          <table className="data">
            <thead>
              <tr>
                <th>Ended</th>
                <th>Events</th>
                <th>Likes</th>
                <th>Gifts</th>
                <th>Follows</th>
                <th>Chat</th>
              </tr>
            </thead>
            <tbody>
              {sessions.slice(0, 10).map((x) => (
                <tr key={x.id}>
                  <th scope="row">{new Date(x.endedAt).toLocaleString()}</th>
                  <td>{x.events}</td>
                  <td>{x.totals.likes}</td>
                  <td>{x.totals.gifts}</td>
                  <td>{x.totals.follows}</td>
                  <td>{x.totals.comments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>Sessions appear here after you start a new session.</Empty>
      )}
    </Panel>
  );
}

export function Analytics({ state }: { state: Snapshot }) {
  const [source, setSource] = useState<'demo' | 'live'>('demo');
  const b = state.stats[source];
  const platforms = Object.entries(b.platforms).sort((a, z) => z[1] - a[1]);
  const max = Math.max(1, ...platforms.map((p) => p[1]));
  const list = (rows: [string, string | number][], empty: string) =>
    rows.length ? (
      <ul className="text-sm">
        {rows.map(([k, v]) => (
          <li key={k} className="flex justify-between gap-3 border-t border-line py-2">
            <span className="break-all">{k}</span>
            <b>{v}</b>
          </li>
        ))}
      </ul>
    ) : (
      <Empty>{empty}</Empty>
    );
  return (
    <>
      <PageHead
        title="Session analytics"
        intro="Totals for the current session, then history by day, week and past session. Demo and live data are never added together."
      >
        <Select
          label="Data"
          value={source}
          options={[
            ['demo', 'Demo data'],
            ['live', 'Live data'],
          ]}
          onChange={(v) => setSource(v as 'demo' | 'live')}
        />
        {__STATIC__ ? (
          <button className="btn self-end" onClick={() => saveFile('csv')}>
            Export recent events (CSV)
          </button>
        ) : (
          <a className="btn self-end" href="/api/events.csv" download>
            Export recent events (CSV)
          </a>
        )}
      </PageHead>
      {source === 'live' &&
        state.integrations.twitch.state !== 'connected' &&
        Object.values(b.totals).every((n) => n === 0) && (
          <p className="panel mb-4">There is no live data because no platform is connected.</p>
        )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Object.entries(b.totals).map(([k, v]) => (
          <div key={k} className="panel">
            <div className="text-sm text-muted capitalize">{k}</div>
            <div className="text-2xl font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Events by platform">
          {platforms.length ? (
            <ul className="grid gap-2">
              {platforms.map(([name, n]) => (
                <li key={name} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-3 text-sm">
                  <span>{name}</span>
                  <span className="h-3 rounded-full bg-raised">
                    <span
                      className="block h-full rounded-full bg-violet"
                      style={{ width: `${(n / max) * 100}%` }}
                    />
                  </span>
                  <b className="text-right">{n}</b>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No events yet.</Empty>
          )}
          <p className="mt-3 text-xs text-muted">
            Platforms define events differently, so compare these counts with care.
          </p>
        </Panel>
        <Panel title="Top gifters">{list(topGifters(b, 8), 'No gifts yet.')}</Panel>
        <Panel title="Peak viewers by platform">
          {list(Object.entries(b.peakViewers), 'No viewer counts yet.')}
        </Panel>
        <Panel title="Gift value by unit">
          {list(Object.entries(b.valueByUnit), 'No valued gifts yet.')}
          <p className="mt-3 text-xs text-muted">
            Units such as Bits, jewels and currencies are never added together.
          </p>
        </Panel>
      </div>
      <div className="mt-4">
        <HistoryPanel source={source} refresh={Object.values(b.totals).reduce((a, n) => a + n, 0)} />
      </div>
    </>
  );
}
