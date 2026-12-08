import { useEffect, useMemo, useRef, useState } from 'react';
import { demoEvent } from '../../core/events/simulator.ts';
import type { EventType } from '../../core/events/schema.ts';
import { Runtime, defaultSaved, type Effect } from '../../core/runtime.ts';
import { Link, PageHead, Panel, SourceTag } from '../ui.tsx';

const randomInt = (max: number) => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! % max;
};

const BUTTONS: [string, EventType, Record<string, unknown>][] = [
  ['Chat message', 'comment', {}],
  ['New follower', 'follow', {}],
  ['Gift', 'gift', { giftCount: 3 }],
  ['Likes', 'like', { count: 25 }],
  ['Subscription', 'subscription', {}],
];

type Toast = { id: string; title: string; message: string };

/**
 * The real LiveLoom event engine, running in this page. Nothing is sent anywhere and nothing is
 * saved: close the tab and it is gone. Every event here is a demo event and is labelled as one.
 */
export function Try() {
  const runtime = useMemo(() => new Runtime(defaultSaved(), randomInt), []);
  const [, rerender] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [chat, setChat] = useState('!spin');
  const [spinning, setSpinning] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    runtime.onEffect((e: Effect) => {
      if (e.kind === 'alert') {
        setToasts((t) => [...t.slice(-2), { id: e.id, title: e.title, message: e.message }]);
        timers.current.push(
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== e.id)), e.durationSec * 1000),
        );
      }
      if (e.kind === 'wheel') setSpinning(true);
    });
    const tick = setInterval(() => runtime.tick(), 1000);
    return () => {
      clearInterval(tick);
      timers.current.forEach(clearTimeout);
    };
  }, [runtime]);

  const send = (type: EventType, options: Record<string, unknown> = {}) => {
    runtime.events.ingest(demoEvent({ type, platform: 'twitch', ...options }));
    rerender((n) => n + 1);
  };
  const sendChat = () => {
    runtime.events.ingest(demoEvent({ type: 'comment', platform: 'twitch', user: 'you', message: chat }));
    rerender((n) => n + 1);
  };

  const totals = runtime.stats.demo.totals;
  const feed = runtime.events.history().slice(-12).reverse();
  const board = runtime.points.leaderboard('demo', 5);
  const spin = runtime.lastSpin;
  const replies = runtime.replies.slice(0, 4);

  return (
    <>
      <PageHead
        title="Try it in your browser"
        intro="This runs LiveLoom's real event engine inside this page. Press the buttons and watch alerts, points, the wheel and chat commands react. It is a demo: nothing is sent anywhere and nothing is saved."
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1fr]">
        <Panel title="1. Send demo events">
          <div className="row" role="group" aria-label="Demo events">
            {BUTTONS.map(([label, type, options]) => (
              <button key={label} className="btn" onClick={() => send(type, options)}>
                {label}
              </button>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              sendChat();
            }}
          >
            <label className="field grow">
              <span>Type a chat message (try !spin, !points or !discord)</span>
              <input
                className="input"
                value={chat}
                maxLength={100}
                onChange={(e) => setChat(e.target.value)}
              />
            </label>
            <button className="btn btn-primary self-end">Send</button>
          </form>
          {replies.length > 0 && (
            <ul className="mt-3 grid gap-1 text-sm" aria-label="Bot replies">
              {replies.map((r, i) => (
                <li key={i}>
                  <span className="text-muted">Bot:</span> {r.text} <SourceTag source="demo" />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="2. What your viewers would see">
          <div
            className="checker relative h-40 overflow-hidden rounded-md border border-line"
            aria-live="polite"
          >
            {toasts.length === 0 && (
              <p className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted">
                Alerts appear here, like they would in OBS.
              </p>
            )}
            <div className="absolute inset-x-3 bottom-3 grid gap-2">
              {toasts.map((t) => (
                <div
                  key={t.id}
                  className="rounded-md border border-line bg-[#1a1830] px-4 py-2 text-white shadow-lg"
                >
                  <div className="font-bold">{t.title}</div>
                  <div className="text-sm opacity-80">{t.message}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              className="btn"
              onClick={() => {
                runtime.game({ type: 'wheel.spin' });
                rerender((n) => n + 1);
              }}
            >
              Spin the wheel
            </button>
            <span className="text-sm" aria-live="polite">
              {spin ? (
                <>
                  Landed on <strong>{spin.label}</strong>
                </>
              ) : (
                <span className="text-muted">Not spun yet</span>
              )}
              {spinning && <span className="sr-only"> (finished)</span>}
            </span>
          </div>
        </Panel>

        <Panel title="3. Totals">
          <dl className="grid grid-cols-3 gap-3 text-center">
            {Object.entries(totals).map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-muted capitalize">{k}</dt>
                <dd className="text-xl font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-4">Points leaderboard</h3>
          {board.length ? (
            <ol className="mt-1 grid gap-1 text-sm">
              {board.map((b) => (
                <li key={b.name} className="flex justify-between">
                  <span>
                    {b.name} <span className="text-muted">level {b.level}</span>
                  </span>
                  <span className="tabular-nums">{b.balance}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-1 text-sm text-muted">Send a chat message or a follow to earn points.</p>
          )}
        </Panel>

        <Panel title="4. Event feed">
          {feed.length ? (
            <ul className="grid gap-1 text-sm">
              {feed.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2">
                  <SourceTag source={e.source} />
                  <span className="font-medium">{e.user?.name ?? 'someone'}</span>
                  <span className="text-muted">{e.type}</span>
                  {e.message && <span>{e.message}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No events yet. Press a button on the left.</p>
          )}
        </Panel>
      </div>
      <p className="mt-6 text-sm text-muted">
        The full app adds overlays you can drag around, automations, games, rewards, a decoration library and
        optional Twitch and OBS connections.{' '}
        <Link to="/app" className="underline">
          See how to run it on your computer
        </Link>
        .
      </p>
    </>
  );
}
