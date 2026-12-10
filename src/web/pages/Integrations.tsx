import { useState } from 'react';
import { PLATFORMS } from '../../core/platforms/capabilities.ts';
import { post, say, type Snapshot } from '../lib.ts';
import { copy, Check, Empty, Num, PageHead, Panel, Select, Text, Link } from '../ui.tsx';

const STATE_TEXT: Record<string, string> = {
  signed_out: 'Not connected',
  waiting_for_approval: 'Waiting for you to approve on twitch.tv',
  connecting: 'Connecting…',
  connected: 'Connected',
  error: 'Needs attention',
  disconnected: 'Not connected',
};

function Twitch({ state }: { state: Snapshot }) {
  const t = state.integrations.twitch;
  const [clientId, setClientId] = useState(t.clientId);
  const saved = clientId.trim() === t.clientId;
  return (
    <Panel title="Twitch">
      <p className="text-sm text-muted">
        Official connection through Twitch's own sign-in. LIVELOOM never sees your Twitch password, and the
        sign-in token stays in this computer's data folder.
      </p>
      <p className="panel mt-3 text-sm">
        <b>Not yet tested with a real channel.</b> This connection was tested against a simulated Twitch. Try
        it on a quiet test stream first and tell us what you see.
      </p>
      <p role="status" className="mt-3 font-semibold">
        {STATE_TEXT[t.state]}
        {t.login ? ` as ${t.login}` : ''}
      </p>
      {t.error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {t.error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Text
          label="Your Twitch application's client id"
          value={clientId}
          maxLength={64}
          onChange={setClientId}
          className="min-w-64 flex-1"
        />
        <button
          className="btn"
          disabled={saved || !clientId.trim()}
          onClick={() => void post('/api/twitch/client', { clientId })}
        >
          Save client id
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">
        Register your own application on the Twitch developer console and copy its client id here. A client id
        is not a secret.
      </p>
      <div className="row mt-3">
        <button
          className="btn btn-primary"
          disabled={!saved || !t.clientId || t.state === 'waiting_for_approval'}
          onClick={() => void post('/api/twitch/signin')}
        >
          Sign in with Twitch
        </button>
        {t.state !== 'signed_out' || t.login ? (
          <>
            <button className="btn" onClick={() => void post('/api/twitch/reconnect')}>
              Reconnect
            </button>
            <button
              className="btn"
              onClick={() =>
                confirm('Sign out of Twitch and forget the token?') && void post('/api/twitch/signout')
              }
            >
              Sign out
            </button>
          </>
        ) : null}
      </div>
      {t.state === 'waiting_for_approval' && t.userCode && (
        <div className="panel mt-3">
          <p>
            Open{' '}
            <a className="underline" href={t.verificationUri} target="_blank" rel="noreferrer">
              {t.verificationUri}
            </a>{' '}
            and enter this code:
          </p>
          <p
            className="mt-2 text-3xl font-bold tracking-widest"
            aria-label={`Code ${t.userCode.split('').join(' ')}`}
          >
            {t.userCode}
          </p>
        </div>
      )}
      {t.subscriptions.length > 0 && (
        <div className="table-wrap mt-4">
          <table className="data">
            <thead>
              <tr>
                <th>Event feed</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {t.subscriptions.map((s) => (
                <tr key={s.type}>
                  <th scope="row">{s.type}</th>
                  <td>
                    {s.ok ? (
                      <span className="tag tag-live">On</span>
                    ) : (
                      <span className="text-danger">Off: {s.reason}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {t.state === 'connected' && (
        <p className="mt-3 text-sm text-muted">
          Chat replies from commands and rules {t.canSendChat ? 'can' : 'cannot'} be sent to your Twitch chat.
          Only live events are ever sent.
        </p>
      )}
    </Panel>
  );
}

/** Website version: reads a channel's public chat. No sign-in, no token, nothing stored but the name. */
const HELPER_TEXT: Record<string, string> = {
  idle: 'Not watching anyone',
  connecting: 'Connecting to LiveLoom Helper…',
  offline: 'Waiting for the LIVE to start (checking every 30 seconds)',
  live: 'Live: reading the stream',
  ended: 'The LIVE ended. Waiting for the next one',
  error: 'Problem',
  no_connector: 'The TikTok reader is not installed',
};

function TikTokHelper({ state }: { state: Snapshot }) {
  const t = state.integrations.tiktok ?? { link: 'idle' as const, state: 'idle' as const, username: '' };
  const [username, setUsername] = useState(t.username);
  const on = t.state !== 'idle';
  return (
    <Panel title="TikTok LIVE (through LiveLoom Helper)">
      <p className="text-sm text-muted">
        Type your TikTok user name and LiveLoom notices when you go live. TikTok offers no public way to read
        live events from a web page, so a small program, LiveLoom Helper, runs on the computer you stream from
        and passes the events to this page. Nothing is hosted for you: the helper and this tab have to stay
        open while you stream, which is why this costs nothing to run.
      </p>
      <p className="panel mt-3 text-sm">
        <b>Unofficial and not yet tested against a real TikTok LIVE.</b> The helper reads TikTok’s own live
        feed using an open-source library, not an approved TikTok interface. TikTok can change or block that
        at any time, and its rules may not allow it, so use it at your own risk. The helper was tested against
        a simulated stream.
      </p>
      <ol className="mt-3 grid list-decimal gap-1 pl-5 text-sm">
        <li>
          Install Node.js (version 20 or newer), then in the <code>helper</code> folder of the LiveLoom
          project run <code>npm install</code> and <code>npm install tiktok-live-connector</code>.
        </li>
        <li>
          Start it with <code>node liveloom-helper.mjs</code> and leave that window open.
        </li>
        <li>
          Enter your user name below. Safari does not allow this page to talk to the helper; use Chrome, Edge
          or Firefox.
        </li>
      </ol>
      <p role="status" className="mt-3 font-semibold">
        {HELPER_TEXT[t.state] ?? t.state}
        {t.username ? `: @${t.username}` : ''}
        {t.version ? <span className="font-normal text-muted"> · helper {t.version}</span> : null}
      </p>
      {t.error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {t.error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Text
          label="TikTok user name"
          value={username}
          maxLength={25}
          placeholder="yourname"
          onChange={setUsername}
          className="min-w-64 flex-1"
        />
        <button
          className="btn btn-primary"
          disabled={!username.trim()}
          onClick={async () =>
            (await post('/api/tiktok/watch', { username })) && say('Watching for your LIVE')
          }
        >
          {on ? 'Switch user' : 'Watch for my LIVE'}
        </button>
        {on && (
          <button className="btn" onClick={() => void post('/api/tiktok/stop')}>
            Stop
          </button>
        )}
      </div>
    </Panel>
  );
}

function TwitchWatch({ state }: { state: Snapshot }) {
  const t = state.integrations.twitch;
  const [channel, setChannel] = useState(t.login ?? '');
  const on = t.state !== 'signed_out';
  return (
    <Panel title="Twitch (chat feed)">
      <p className="text-sm text-muted">
        Reads a channel's public chat straight from this page: chat, cheers, subscriptions, gifted
        subscriptions and raids. There is no sign-in and no token, because Twitch lets anyone read public
        chat. Follows are not included (Twitch only sends them to a signed-in app) and LiveLoom cannot write
        in chat from here.
      </p>
      <p className="panel mt-3 text-sm">
        <b>Not yet tested against a real channel.</b> The reader was tested against a simulated Twitch chat.
        Try it on a quiet channel first and tell us what you see.
      </p>
      <p role="status" className="mt-3 font-semibold">
        {on ? `${STATE_TEXT[t.state]}${t.login ? `: ${t.login}` : ''}` : 'Not reading any channel'}
      </p>
      {t.error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {t.error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Text
          label="Twitch channel"
          value={channel}
          maxLength={26}
          placeholder="yourchannel"
          onChange={setChannel}
          className="min-w-64 flex-1"
        />
        <button
          className="btn btn-primary"
          disabled={!channel.trim()}
          onClick={async () => (await post('/api/twitch/watch', { channel })) && say('Reading chat')}
        >
          {on ? 'Switch channel' : 'Start reading chat'}
        </button>
        {on && (
          <button className="btn" onClick={() => void post('/api/twitch/stop')}>
            Stop
          </button>
        )}
      </div>
      {t.subscriptions.length > 0 && (
        <div className="table-wrap mt-4">
          <table className="data">
            <thead>
              <tr>
                <th>What it can see</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {t.subscriptions.map((s) => (
                <tr key={s.type}>
                  <th scope="row">{s.type}</th>
                  <td>
                    {s.ok ? (
                      <span className="tag tag-live">On</span>
                    ) : (
                      <span className="text-danger">Off: {s.reason}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">
        This tab has to stay open while you stream, unless you use an overlay link made for your Twitch
        channel: those read chat on their own.
      </p>
    </Panel>
  );
}

function Obs({ state }: { state: Snapshot }) {
  const o = state.integrations.obs;
  const [host, setHost] = useState(o.config?.host ?? '127.0.0.1');
  const [port, setPort] = useState(o.config?.port ?? 4455);
  const [password, setPassword] = useState('');
  const [auto, setAuto] = useState(o.config?.auto ?? false);
  const save = async () => post('/api/obs/config', { host, port, auto, ...(password ? { password } : {}) });
  return (
    <Panel title="OBS Studio">
      <p className="text-sm text-muted">
        Lets rules switch scenes. In OBS, open Tools, then WebSocket Server Settings, and turn the server on.
        The password stays {__STATIC__ ? 'in this browser' : 'on this computer'} and is never shown again.
        {__STATIC__ &&
          ' Chrome, Edge and Firefox let this page reach OBS on your own computer; Safari does not.'}
      </p>
      <p role="status" className="mt-3 font-semibold">
        {STATE_TEXT[o.state]}
        {o.version ? ` (obs-websocket ${o.version})` : ''}
      </p>
      {o.error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {o.error}
        </p>
      )}
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Text label="Address" value={host} maxLength={253} onChange={setHost} />
        <Num label="Port" value={port} min={1} max={65535} onChange={setPort} />
        <label className="field">
          Password
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={password}
            placeholder={o.config?.hasPassword ? 'Saved. Type to replace.' : ''}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      </div>
      <div className="row mt-3">
        <Check label="Connect when LIVELOOM starts" checked={auto} onChange={setAuto} />
      </div>
      <div className="row mt-3">
        <button
          className="btn"
          onClick={async () => (await save()) && (setPassword(''), say('OBS settings saved'))}
        >
          Save
        </button>
        <button
          className="btn btn-primary"
          onClick={async () => (await save()) && (setPassword(''), void post('/api/obs/connect'))}
        >
          Save and connect
        </button>
        {o.state === 'connected' && (
          <button className="btn" onClick={() => void post('/api/obs/disconnect')}>
            Disconnect
          </button>
        )}
      </div>
      {o.state === 'connected' && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Scenes in OBS</h3>
          {o.scenes.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {o.scenes.map((s) => (
                <li key={s}>
                  <button
                    className="btn"
                    aria-pressed={s === o.current}
                    onClick={() => void post('/api/obs/scene', { scene: s })}
                  >
                    {s}
                    {s === o.current && <span className="tag tag-live">Live scene</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>OBS reported no scenes.</Empty>
          )}
          <p className="mt-2 text-xs text-muted">Pressing a scene switches OBS right now.</p>
        </div>
      )}
    </Panel>
  );
}

function Destinations({ state }: { state: Snapshot }) {
  const list = state.integrations.destinations;
  const [kind, setKind] = useState<'discord' | 'webhook'>('discord');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const save = (destinations: unknown[]) => post('/api/destinations', { destinations });
  return (
    <Panel title="Discord and webhooks">
      <p className="text-sm text-muted">
        Rules can post to a Discord channel or call a web address when a live event happens. These addresses
        work like passwords, so LIVELOOM keeps them {__STATIC__ ? 'in this browser' : 'on this computer'} and
        never shows them again. Demo events and rule tests never send anything.
        {__STATIC__ &&
          ' Discord confirms each message. Other web addresses are sent without a reply LiveLoom can read, so "sent" means sent, not confirmed. Sending only happens while this tab is open.'}
      </p>
      {list.length ? (
        <ul className="mt-3 text-sm">
          {list.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2"
            >
              <span>
                <b>{d.name}</b>{' '}
                <span className="text-muted">
                  {d.kind === 'discord' ? 'Discord' : 'Webhook'} at {d.host}
                </span>
              </span>
              <span className="row">
                <button
                  className="btn"
                  onClick={async () => {
                    const r = await post<{ ok: boolean; error?: string }>(`/api/destinations/${d.id}/test`);
                    if (r) say(r.ok ? 'Test message sent' : (r.error ?? 'Test failed'), !r.ok);
                  }}
                >
                  Send test
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    confirm(`Remove "${d.name}"?`) &&
                    void save(list.filter((x) => x.id !== d.id).map(({ host: _h, ...x }) => x))
                  }
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No destinations yet.</Empty>
      )}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Select
          label="Kind"
          value={kind}
          options={[
            ['discord', 'Discord channel webhook'],
            ['webhook', 'Other web address'],
          ]}
          onChange={(v) => setKind(v as typeof kind)}
        />
        <Text label="Name" value={name} maxLength={60} onChange={setName} />
        <label className="field sm:col-span-2">
          Address (https)
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={url}
            placeholder={kind === 'discord' ? 'https://discord.com/api/webhooks/…' : 'https://'}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
      </div>
      <button
        className="btn btn-primary mt-3"
        disabled={!name.trim() || !url.trim() || list.length >= 20}
        onClick={async () => {
          const ok = await save([
            ...list.map(({ host: _h, ...x }) => x),
            { kind, name: name.trim(), url: url.trim() },
          ]);
          if (ok) {
            setName('');
            setUrl('');
            say('Destination saved');
          }
        }}
      >
        Add destination
      </button>
      <p className="mt-2 text-xs text-muted">
        Only public https addresses are accepted. Messages never contain @everyone or @here pings.
      </p>
    </Panel>
  );
}

function IncomingHook({ state }: { state: Snapshot }) {
  const full = `${location.origin}${state.hookPath}`;
  return (
    <Panel title="Local trigger for your own tools">
      <p className="text-sm text-muted">
        A script or a stream deck on this computer can send an event to LIVELOOM. It arrives as a live event
        from the "custom" platform, so your rules and games can react to it. Only programs on this computer
        can reach it, and it needs this secret address.
      </p>
      <pre className="mt-3 overflow-auto rounded-lg bg-raised p-3 text-xs break-all whitespace-pre-wrap">{`curl -X POST ${full} -H "Content-Type: application/json" -d '{"user":"Deck","message":"Scene button"}'`}</pre>
      <div className="row mt-3">
        <button
          className="btn"
          onClick={async () => say((await copy(full)) ? 'Address copied' : 'Select the address and copy it')}
        >
          Copy address
        </button>
        <button
          className="btn"
          onClick={() =>
            confirm('Make a new address? The old one stops working.') && void post('/api/hook/new')
          }
        >
          New address
        </button>
      </div>
    </Panel>
  );
}

export function Integrations({ state }: { state: Snapshot }) {
  const activity = state.integrations.activity;
  return (
    <>
      <PageHead
        title="Integrations"
        intro="Connect LIVELOOM to a platform, OBS and other places. Only things that are really connected are shown as connected."
      >
        <Link to="/platforms" className="btn">
          What each platform allows
        </Link>
      </PageHead>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {__STATIC__ ? <TwitchWatch state={state} /> : <Twitch state={state} />}
        {__STATIC__ && <TikTokHelper state={state} />}
        <Obs state={state} />
        <Destinations state={state} />
        {!__STATIC__ && <IncomingHook state={state} />}
        <Panel title="Other platforms">
          <ul className="text-sm">
            {PLATFORMS.filter((p) => p.id !== 'twitch' && p.status !== 'destination').map((p) => (
              <li key={p.id} className="flex justify-between gap-3 border-t border-line py-2">
                <span>{p.name}</span>
                <span className="text-muted">
                  {p.status === 'closed' ? 'Closed by the platform' : 'No live connection in this build'}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">
            Until a connection exists, those platforms can only be tried with demo events.
          </p>
        </Panel>
        <Panel title="Recent activity">
          {activity.length ? (
            <ul className="text-sm">
              {activity.slice(0, 15).map((a, i) => (
                <li key={i} className="border-t border-line py-1.5">
                  <span className="text-muted">{new Date(a.at).toLocaleTimeString()}</span> {a.kind}{' '}
                  {a.target}{' '}
                  {a.ok ? (
                    <span className="tag tag-live">Sent</span>
                  ) : (
                    <span className="text-danger">Failed: {a.error}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nothing has been sent yet.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
