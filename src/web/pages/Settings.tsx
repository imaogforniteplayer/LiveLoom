import { useState } from 'react';
import { auth, post, saveFile, say, wipeBrowserData, type Snapshot } from '../lib.ts';
import { Check, Field, PageHead, Panel } from '../ui.tsx';

function Lock({ state }: { state: Snapshot }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const on = state.lockEnabled;
  const mismatch = again !== '' && next !== again;
  const field = (label: string, value: string, set: (v: string) => void, auto: string) => (
    <label className="field">
      {label}
      <input
        className="input"
        type="password"
        autoComplete={auto}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  return (
    <Panel title="Password lock">
      <p className="text-sm text-muted">
        Optional. When on, this app asks for a password before it shows anything or accepts changes. Overlay
        browser sources in OBS are not affected, because each has its own private address. The password is
        stored only as a salted hash on this computer, and there is no way to recover it. If you forget it,
        stop LIVELOOM and remove the lock from the data folder's state file.
      </p>
      <p role="status" className="mt-3 font-semibold">
        {on ? 'Lock is on' : 'Lock is off'}
      </p>
      <div className="mt-3 grid max-w-md gap-3">
        {on && field('Current password', current, setCurrent, 'current-password')}
        {field(
          on ? 'New password (at least 8 characters)' : 'Password (at least 8 characters)',
          next,
          setNext,
          'new-password',
        )}
        {field('Repeat password', again, setAgain, 'new-password')}
      </div>
      {mismatch && (
        <p role="alert" className="mt-2 text-sm text-danger">
          The two passwords do not match.
        </p>
      )}
      <div className="row mt-3">
        <button
          className="btn btn-primary"
          disabled={next.length < 8 || mismatch || again === ''}
          onClick={async () => {
            if (await post('/api/auth/set', { password: next, current })) {
              setCurrent('');
              setNext('');
              setAgain('');
              say(on ? 'Password changed' : 'Lock turned on');
            }
          }}
        >
          {on ? 'Change password' : 'Turn on lock'}
        </button>
        {on && (
          <>
            <button
              className="btn"
              disabled={!current}
              onClick={async () => {
                if (await post('/api/auth/remove', { password: current })) {
                  setCurrent('');
                  say('Lock turned off');
                }
              }}
            >
              Turn off lock
            </button>
            <button
              className="btn"
              onClick={async () => {
                if (await post('/api/auth/logout')) auth.set('login');
              }}
            >
              Sign out
            </button>
          </>
        )}
      </div>
    </Panel>
  );
}

function ChatSafety({ state }: { state: Snapshot }) {
  const saved = state.moderation;
  const [enabled, setEnabled] = useState(saved.enabled);
  const [hideLinks, setHideLinks] = useState(saved.hideLinks);
  const [words, setWords] = useState(saved.blockedWords.join('\n'));
  const list = words
    .split(/\r?\n|,/)
    .map((w) => w.trim())
    .filter(Boolean);
  const tooMany = list.length > 200 || list.some((w) => w.length > 40);
  return (
    <Panel title="Chat safety">
      <p className="text-sm text-muted">
        Hides blocked words and links in viewer names, messages and gift names before they reach alerts,
        speech, overlays, chat replies, webhooks and the feed. Whole words only, so harmless words that
        contain a blocked one are left alone. It does not moderate your actual chat room: use your platform's
        own tools for that.
      </p>
      <div className="mt-3 grid gap-3">
        <Check label="Turn on chat safety" checked={enabled} onChange={setEnabled} />
        <Check label="Hide links" checked={hideLinks} onChange={setHideLinks} />
        <Field label="Blocked words (one per line)">
          <textarea
            className="input"
            rows={5}
            value={words}
            onChange={(e) => setWords(e.target.value)}
            spellCheck={false}
          />
        </Field>
        {tooMany && <p className="text-sm text-danger">Use at most 200 words of up to 40 characters each.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="btn btn-primary"
            disabled={tooMany}
            onClick={async () => {
              if (
                await post('/api/games', {
                  type: 'moderation.set',
                  moderation: { enabled, hideLinks, blockedWords: list },
                })
              )
                say('Chat safety saved');
            }}
          >
            Save chat safety
          </button>
          <span className="text-sm text-muted">{state.hiddenCount} hidden since LIVELOOM started</span>
        </div>
      </div>
    </Panel>
  );
}

const duration = (s: number) =>
  s >= 3600
    ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`
    : `${Math.floor(s / 60)} min ${s % 60} s`;

function Health({ state }: { state: Snapshot }) {
  const h = state.health;
  const rows: [string, string][] = [
    ['Version', h.version],
    [__STATIC__ ? 'Runs in' : 'Node.js', __STATIC__ ? 'This browser tab' : h.node],
    ['Running for', duration(h.uptimeSec)],
    ['Saved data', `${(h.dataBytes / 1024).toFixed(1)} KB`],
    ['Rules, overlays, uploads', `${h.rules}, ${h.overlays}, ${h.uploads}`],
    ['Open Studio tabs, browser sources', `${h.studioTabs}, ${h.browserSources}`],
    ['Events held in memory', String(h.eventsInMemory)],
  ];
  return (
    <Panel title="Health">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-4">Recent problems</h3>
      {h.recentErrors.length ? (
        <ul className="mt-1 grid gap-1 text-sm">
          {h.recentErrors.map((e, i) => (
            <li key={i}>
              <span className="text-muted">{new Date(e.at).toLocaleTimeString()}</span> {e.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-muted">None since LIVELOOM started.</p>
      )}
    </Panel>
  );
}

export function Settings({ state }: { state: Snapshot }) {
  return (
    <>
      <PageHead title="Settings" intro="Security, backups and what this build is." />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {!__STATIC__ && <Lock state={state} />}
        <ChatSafety state={state} />
        <Health state={state} />
        <Panel title="Backup">
          <p className="text-sm text-muted">
            Downloads your rules, commands, wheel, rewards, gear and overlay designs. It leaves out every
            secret: sign-in tokens, passwords, destination addresses and overlay browser source addresses. A
            backup holds designs, rules, commands, the wheel, rewards, chat safety and gear. It does not hold
            points, history or uploaded pictures.
          </p>
          {__STATIC__ ? (
            <div className="row mt-3">
              <button className="btn" onClick={() => saveFile('export')}>
                Download backup
              </button>
              <label className="btn cursor-pointer">
                Restore from backup
                <input
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={async (e: { currentTarget: HTMLInputElement }) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = '';
                    if (!file) return;
                    if (file.size > 5_000_000)
                      return say('That file is too large to be a LiveLoom backup.', true);
                    let backup: unknown;
                    try {
                      backup = JSON.parse(await file.text());
                    } catch {
                      return say('That file is not a LiveLoom backup.', true);
                    }
                    if (
                      !confirm(
                        'Replace your designs, rules, commands, wheel, rewards, chat safety and gear with this backup? Points, history and uploads are not part of a backup and stay as they are.',
                      )
                    )
                      return;
                    const r = await post<{ overlays: number; rules: number }>('/api/restore', { backup });
                    if (r) say(`Restored ${r.overlays} overlays and ${r.rules} rules`);
                  }}
                />
              </label>
              <button
                className="btn"
                onClick={() => {
                  if (
                    confirm(
                      'Erase everything LiveLoom keeps in this browser (designs, rules, points, uploads)? Download a backup first. This cannot be undone.',
                    )
                  )
                    wipeBrowserData();
                }}
              >
                Erase data in this browser
              </button>
            </div>
          ) : (
            <a className="btn mt-3" href="/api/export" download>
              Download backup
            </a>
          )}
        </Panel>
        <Panel title="Where your data lives">
          {__STATIC__ ? (
            <ul className="list-disc pl-5 text-sm text-muted">
              <li>
                Everything is saved in this browser on this device. Nothing is sent to a LIVELOOM server,
                because there is none and there are no accounts.
              </li>
              <li>
                Clearing this site's data in your browser erases it, and another browser or device will not
                see it. Download a backup to keep a copy.
              </li>
              <li>
                Points and rewards are kept in your browser, so they can be edited by anyone with access to
                this browser. Treat them as friendly scores, not as anything of value.
              </li>
              <li>
                Streaming account passwords are never asked for or stored. The Twitch connection reads public
                chat and needs no sign-in.
              </li>
              <li>
                Discord and webhook addresses you add are kept in this browser and are never put in overlay
                links.
              </li>
            </ul>
          ) : (
            <ul className="list-disc pl-5 text-sm text-muted">
              <li>
                Everything is saved in a data folder on this computer. Nothing is sent to a LIVELOOM server,
                because there is none.
              </li>
              <li>
                The server only listens on this computer (127.0.0.1) and checks the address and origin of
                every request.
              </li>
              <li>
                Streaming account passwords are never asked for or stored. Platform sign-in uses the
                platform's own approval page.
              </li>
              <li>There are no accounts, cloud sync or payments in this build, and nothing is for sale.</li>
            </ul>
          )}
        </Panel>
        <Panel title="About this build">
          <p className="text-sm text-muted">
            {__STATIC__
              ? 'LIVELOOM runs in your browser in this build, for one person.'
              : 'LIVELOOM is an early local build for one person.'}{' '}
            Demo data and live data are labelled everywhere and are never mixed in totals. See the README for
            what is tested and what is not.
          </p>
        </Panel>
      </div>
    </>
  );
}

export function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async () => {
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (r.ok) {
      auth.set('ok');
      location.reload();
    } else setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not sign in.');
  };
  return (
    <main className="mx-auto grid min-h-screen max-w-sm content-center gap-4 p-4">
      <h1>Unlock LIVELOOM</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="grid gap-3"
      >
        <label className="field">
          Password
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={!password}>
          Unlock
        </button>
      </form>
    </main>
  );
}
