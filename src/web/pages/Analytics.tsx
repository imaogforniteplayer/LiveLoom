import { useState } from 'react';
import { topGifters } from '../../core/stats.ts';
import type { Snapshot } from '../lib.ts';
import { Empty, PageHead, Panel, Select } from '../ui.tsx';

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
        intro="Totals since the app started or the last new session. They are not stored after a restart."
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
        <a className="btn self-end" href="/api/events.csv" download>
          Export recent events (CSV)
        </a>
      </PageHead>
      {source === 'live' && (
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
    </>
  );
}
