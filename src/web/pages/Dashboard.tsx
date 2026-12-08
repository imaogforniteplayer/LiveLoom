import { PLATFORMS } from '../../core/platforms/capabilities.ts';
import { demo, post, say, studio, type Snapshot } from '../lib.ts';
import { Empty, Link, PageHead, Panel, SourceTag } from '../ui.tsx';
import { EventRow } from './Studio.tsx';

export function Dashboard({ state }: { state: Snapshot }) {
  const { events } = studio.use();
  const t = state.stats.demo.totals;
  const lt = state.stats.live.totals;
  const tw = state.integrations.twitch;
  const twitchLive = tw.state === 'connected';
  const hasLive = twitchLive || Object.values(lt).some((n) => n > 0);
  return (
    <>
      <PageHead
        title="Welcome to LiveLoom"
        intro={
          twitchLive
            ? `${__STATIC__ ? 'Reading Twitch chat' : 'Twitch is connected'}. Live and demo numbers are shown separately and never added together.`
            : 'No platform is connected, so the numbers below come from demo events in this session.'
        }
      >
        <button
          className="btn btn-primary"
          onClick={async () => (await demo({ type: 'gift' })) && say('Demo gift sent')}
        >
          Test an event
        </button>
      </PageHead>
      <nav className="row mb-4" aria-label="Quick actions">
        {(
          [
            ['/app/studio', 'Open Studio'],
            ['/app/overlays', 'Create overlay'],
            ['/app/automations', 'Create automation'],
            ['/app/games', 'Open games'],
            ['/platforms', 'Platform support'],
          ] as const
        ).map(([to, label]) => (
          <Link key={to} to={to} className="btn">
            {label}
          </Link>
        ))}
      </nav>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {hasLive &&
          Object.entries(lt).map(([k, v]) => (
            <div key={`live-${k}`} className="panel">
              <div className="text-sm text-muted capitalize">{k}</div>
              <div className="text-2xl font-bold tabular-nums">{v}</div>
              <SourceTag source="live" />
            </div>
          ))}
        {Object.entries(t).map(([k, v]) => (
          <div key={k} className="panel">
            <div className="text-sm text-muted capitalize">{k}</div>
            <div className="text-2xl font-bold tabular-nums">{v}</div>
            <SourceTag source="demo" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Recent events">
          {events.length ? (
            <ul>
              {events
                .slice(-6)
                .reverse()
                .map((e) => (
                  <EventRow key={e.id} e={e} />
                ))}
            </ul>
          ) : (
            <Empty>Nothing yet. Select Test an event.</Empty>
          )}
        </Panel>
        <div className="grid gap-4">
          <Panel title="Platforms">
            <ul className="text-sm">
              {PLATFORMS.filter((p) => p.status === 'active')
                .slice(0, 5)
                .map((p) => (
                  <li key={p.id} className="flex justify-between border-t border-line py-2">
                    <span>{p.name}</span>
                    {p.id === 'twitch' ? (
                      <span className={twitchLive ? 'font-semibold text-cyan' : 'text-muted'}>
                        {
                          {
                            connected: 'Connected',
                            connecting: 'Connecting',
                            waiting_for_approval: 'Waiting for your approval',
                            signed_out: 'Not connected',
                            error: 'Needs attention',
                          }[tw.state]
                        }
                      </span>
                    ) : (
                      <span className="text-muted">Not connected</span>
                    )}
                  </li>
                ))}
            </ul>
          </Panel>
          <Panel title="Your setup">
            <p className="text-sm">
              {state.rules.filter((r) => r.enabled).length} active automations, {state.overlays.length} saved
              overlays.
            </p>
            <button
              className="btn mt-3"
              onClick={() => {
                if (
                  confirm("Clear this session's events and statistics? Rules, overlays and points are kept.")
                )
                  void post('/api/session/reset');
              }}
            >
              Start a new session
            </button>
          </Panel>
        </div>
      </div>
    </>
  );
}
