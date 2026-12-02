import { useState } from 'react';
import { auth, post, say, type Snapshot } from '../lib.ts';
import { PageHead, Panel } from '../ui.tsx';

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

export function Settings({ state }: { state: Snapshot }) {
  return (
    <>
      <PageHead title="Settings" intro="Security, backups and what this build is." />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Lock state={state} />
        <Panel title="Backup">
          <p className="text-sm text-muted">
            Downloads your rules, commands, wheel, rewards, gear and overlay designs. It leaves out every
            secret: sign-in tokens, passwords, destination addresses and overlay browser source addresses.
          </p>
          <a className="btn mt-3" href="/api/export" download>
            Download backup
          </a>
        </Panel>
        <Panel title="Where your data lives">
          <ul className="list-disc pl-5 text-sm text-muted">
            <li>
              Everything is saved in a data folder on this computer. Nothing is sent to a LIVELOOM server,
              because there is none.
            </li>
            <li>
              The server only listens on this computer (127.0.0.1) and checks the address and origin of every
              request.
            </li>
            <li>
              Streaming account passwords are never asked for or stored. Platform sign-in uses the platform's
              own approval page.
            </li>
            <li>There are no accounts, cloud sync or payments in this build, and nothing is for sale.</li>
          </ul>
        </Panel>
        <Panel title="About this build">
          <p className="text-sm text-muted">
            LIVELOOM is an early local build for one person. Demo data and live data are labelled everywhere
            and are never mixed in totals. See the README for what is tested and what is not.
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
