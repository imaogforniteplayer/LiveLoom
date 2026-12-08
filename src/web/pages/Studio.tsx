import { useState } from 'react';
import { LuPause, LuPlay } from 'react-icons/lu';
import { EVENT_TYPES, PLATFORM_IDS, type UniversalEvent } from '../../core/events/schema.ts';
import { configureSpeech, demo, post, speech, studio } from '../lib.ts';
import { Check, Empty, Link, Num, PageHead, Panel, Select, SourceTag, Text } from '../ui.tsx';
import { describe } from './Public.tsx';

const BUTTONS = [
  ['gift', 'Gift'],
  ['comment', 'Comment'],
  ['like', 'Likes'],
  ['follow', 'Follow'],
  ['share', 'Share'],
  ['subscription', 'Subscription'],
  ['custom', 'Custom event'],
] as const;

export function DemoPanel() {
  const { state } = studio.use();
  const [platform, setPlatform] = useState('twitch');
  const [user, setUser] = useState('');
  const [message, setMessage] = useState('');
  const [count, setCount] = useState(1);
  const send = (type: string) =>
    demo({
      type,
      platform,
      user: user || undefined,
      message: message || undefined,
      giftCount: count,
      count: type === 'like' ? count : undefined,
    });
  return (
    <Panel title="Demo events" actions={<span className="tag tag-demo">Simulated</span>}>
      <div className="grid grid-cols-2 gap-3">
        <Select label="Platform" value={platform} options={PLATFORM_IDS} onChange={setPlatform} />
        <Num label="Gift or like amount" value={count} min={1} max={10000} onChange={setCount} />
        <Text label="Viewer name (optional)" value={user} onChange={setUser} maxLength={60} />
        <Text label="Message (optional)" value={message} onChange={setMessage} maxLength={500} />
      </div>
      <div className="row mt-3">
        {BUTTONS.map(([t, l]) => (
          <button key={t} className="btn" onClick={() => send(t)}>
            {l}
          </button>
        ))}
        <button
          className="btn"
          onClick={() => demo({ type: 'subscription', platform: 'youtube', user: user || undefined })}
        >
          YouTube membership
        </button>
      </div>
      <button
        className={`btn mt-3 w-full ${state?.simulating ? 'btn-on' : ''}`}
        aria-pressed={state?.simulating}
        onClick={() => post('/api/simulator', { running: !state?.simulating })}
      >
        {state?.simulating ? (
          <>
            <LuPause aria-hidden="true" /> Stop continuous demo
          </>
        ) : (
          <>
            <LuPlay aria-hidden="true" /> Start continuous demo
          </>
        )}
      </button>
    </Panel>
  );
}

export function EventRow({ e }: { e: UniversalEvent }) {
  return (
    <li className="flex items-start gap-3 border-t border-line py-2.5 text-sm">
      {e.user?.avatarUrl ? (
        <img src={e.user.avatarUrl} alt="" width="34" height="34" className="rounded-full" />
      ) : (
        <span
          className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-raised font-bold"
          aria-hidden="true"
        >
          {(e.user?.name ?? '#').replace('demo_', '').slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="row">
          <b className="break-all">{e.user?.name ?? 'Stream'}</b>
          <span className="tag">{e.platform}</span>
          <span className="tag">{e.type.replace('_', ' ')}</span>
          <SourceTag source={e.source} />
        </div>
        <p className="break-words text-muted">{describe(e)}</p>
      </div>
      <time className="shrink-0 text-xs text-muted" dateTime={e.timestamp}>
        {new Date(e.timestamp).toLocaleTimeString()}
      </time>
    </li>
  );
}

export function Studio() {
  const { events, up, state } = studio.use();
  const [type, setType] = useState('all');
  const [platform, setPlatform] = useState('all');
  const [query, setQuery] = useState('');
  const [frozen, setFrozen] = useState<UniversalEvent[] | null>(null);
  const [hidden, setHidden] = useState(new Set<string>());
  const voice = speech.use();
  const q = query.toLowerCase();
  const shown = (frozen ?? events)
    .filter(
      (e) =>
        !hidden.has(e.id) &&
        (type === 'all' || e.type === type) &&
        (platform === 'all' || e.platform === platform) &&
        (!q || `${e.user?.name ?? ''} ${describe(e)}`.toLowerCase().includes(q)),
    )
    .slice(-100)
    .reverse();
  return (
    <>
      <PageHead title="Studio" intro="Watch events arrive and test what happens next.">
        <span className={`tag ${up ? 'tag-live' : 'tag-demo'}`} role="status">
          {__STATIC__ ? 'Running in this browser' : up ? 'Server connected' : 'Reconnecting to server'}
        </span>
        {state?.integrations.twitch.state === 'connected' ? (
          <span className="tag tag-live">{__STATIC__ ? 'Reading Twitch chat' : 'Twitch connected'}</span>
        ) : (
          <span className="tag">No platforms connected</span>
        )}
      </PageHead>
      <div className="grid items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel
          title="Live event feed"
          actions={
            <>
              <button
                className={`btn ${frozen ? 'btn-on' : ''}`}
                onClick={() => setFrozen(frozen ? null : events)}
              >
                {frozen ? 'Resume' : 'Pause'}
              </button>
              <button className="btn" onClick={() => setHidden(new Set(events.map((e) => e.id)))}>
                Clear view
              </button>
            </>
          }
        >
          <div className="grid gap-3 pb-3 sm:grid-cols-3">
            <Select label="Event type" value={type} options={['all', ...EVENT_TYPES]} onChange={setType} />
            <Select
              label="Platform"
              value={platform}
              options={['all', ...PLATFORM_IDS]}
              onChange={setPlatform}
            />
            <Text label="Search" value={query} onChange={setQuery} />
          </div>
          {frozen && <p className="mb-2 text-sm text-warn">Feed paused. New events are still processed.</p>}
          {shown.length ? (
            <ul className="max-h-[62vh] overflow-y-auto">
              {shown.map((e) => (
                <EventRow key={e.source + e.platform + e.id} e={e} />
              ))}
            </ul>
          ) : (
            <Empty>No events to show. Send a demo event to begin.</Empty>
          )}
        </Panel>
        <div className="grid gap-4">
          <DemoPanel />
          <Panel title="Sound in this tab">
            <div className="grid gap-2">
              <Check
                label="Play alert sounds here"
                checked={voice.sounds}
                onChange={(sounds) => configureSpeech({ sounds })}
              />
              <Check
                label="Read text-to-speech here"
                checked={voice.enabled}
                onChange={(enabled) => configureSpeech({ enabled })}
              />
            </div>
          </Panel>
          <Panel
            title="Recent automations"
            actions={
              <Link to="/app/automations" className="btn">
                Edit rules
              </Link>
            }
          >
            {state?.executions.length ? (
              <ul className="text-sm">
                {state.executions.slice(0, 6).map((x, i) => (
                  <li key={i} className="flex justify-between gap-3 border-t border-line py-2">
                    <span>{x.ruleName}</span>
                    <span className="text-muted">{x.status.replace('_', ' ')}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Rules that run are listed here.</Empty>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
