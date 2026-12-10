import { useEffect, useState, useSyncExternalStore } from 'react';
import { LuLogOut, LuShieldCheck } from 'react-icons/lu';
import { PROVIDER_LABEL, type Provider } from '../cloud/supabase.ts';
import { cloudConfig, sharedCloud } from '../cloud/client.ts';
import { local } from '../local/backend.ts';
import { say, type Snapshot } from '../lib.ts';
import { Brand, Link, PageHead, Panel } from '../ui.tsx';

/** A message left by a platform sign-in that did not finish (shown on the sign-in screen). */
let signInNote = '';
export const setSignInNote = (m: string) => {
  signInNote = m;
};

/** Re-renders when the person signs in or out. */
export function useSession() {
  const cloud = sharedCloud();
  return useSyncExternalStore(
    (l) => (cloud ? cloud.onChange(l) : () => {}),
    () => cloud?.session() ?? null,
  );
}

const PLATFORMS: { id: Provider; label: string; blurb: string }[] = [
  { id: 'twitch', label: 'Twitch', blurb: 'Opens Twitch’s own sign-in page.' },
  {
    id: 'google',
    label: 'YouTube (Google)',
    blurb: 'Opens Google’s sign-in page. Asks to read your YouTube account.',
  },
  { id: 'custom:tiktok', label: 'TikTok', blurb: 'Opens TikTok’s own sign-in page.' },
];
const available = () => PLATFORMS.filter((p) => p.id !== 'custom:tiktok' || cloudConfig()?.tiktok);

async function attempt(work: () => Promise<unknown>, fail: (m: string) => void) {
  try {
    await work();
  } catch (e) {
    fail((e as Error).message);
  }
}

/** Shown instead of the app until the person has an account. Overlay links are made in the app, so they need one. */
export function SignIn() {
  const cloud = sharedCloud()!;
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(signInNote);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    signInNote = '';
  }, []);
  const submit = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    await attempt(async () => {
      if (mode === 'up') {
        const r = await cloud.signUp(email.trim(), password);
        if (r.needsConfirm) {
          setInfo('Check your email for a confirmation link, then come back here and sign in.');
          setMode('in');
          return;
        }
      } else await cloud.signIn(email.trim(), password);
      location.hash = '#/app';
      location.reload();
    }, setError);
    setBusy(false);
  };
  return (
    <main className="mx-auto grid min-h-screen w-full max-w-md content-center gap-6 p-4">
      <Brand />
      <div>
        <h1>{mode === 'up' ? 'Create your LiveLoom account' : 'Sign in to LiveLoom'}</h1>
        <p className="mt-2 text-muted">
          An account keeps your overlays and rules safe and gives each overlay its own link. Your overlay
          links run in a browser tab you keep open, so LiveLoom has no servers to pay for.
        </p>
      </div>
      <form
        className="panel grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          Email
          <input
            className="input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          Password
          <input
            className="input"
            type="password"
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === 'up' && <span className="text-xs text-muted">At least 8 characters.</span>}
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="text-sm">
            {info}
          </p>
        )}
        <button className="btn btn-primary" type="submit" disabled={busy || !email || password.length < 8}>
          {mode === 'up' ? 'Create account' : 'Sign in'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setMode(mode === 'up' ? 'in' : 'up');
            setError('');
          }}
        >
          {mode === 'up' ? 'I already have an account' : 'Create a new account'}
        </button>
      </form>
      <section aria-label="Sign in with a platform" className="panel grid gap-3">
        <div>
          <h2>Or sign in with your streaming account</h2>
          <p className="mt-1 text-sm text-muted">
            You sign in on the platform’s own page and LiveLoom never sees your password there. Accounts
            linked to Twitch, YouTube or TikTok get more overlays, more rules and custom styling.
          </p>
        </div>
        <div className="grid gap-2">
          {available().map((p) => (
            <button
              key={p.id}
              className="btn"
              onClick={() => void attempt(() => cloud.signInWith(p.id), setError)}
            >
              Continue with {p.label}
            </button>
          ))}
        </div>
      </section>
      <p className="text-xs text-muted">
        <Link to="/">Back to the homepage</Link>
      </p>
    </main>
  );
}

/** Account page: what the account allows, which platforms are connected, and sign out. */
export function Account({ state }: { state: Snapshot }) {
  const cloud = sharedCloud();
  const a = state.account;
  if (!cloud || a?.mode !== 'cloud')
    return (
      <>
        <PageHead title="Account" intro="Accounts are not set up on this site." />
        <Panel>
          <p>
            This copy of LiveLoom keeps everything in this browser. The site owner can turn on accounts by
            adding a Supabase project. See the setup guide in the project’s documentation.
          </p>
        </Panel>
      </>
    );
  const connected = a.providers.filter((p) => p !== 'email');
  const lv = a.level;
  const signOut = async () => {
    local().flush();
    await cloud.signOut();
    location.hash = '#/';
    location.reload();
  };
  return (
    <>
      <PageHead title="Account" intro="Your sign-in, your limits and the platforms you have connected.">
        <button className="btn" onClick={() => void signOut()}>
          <LuLogOut aria-hidden="true" /> Sign out
        </button>
      </PageHead>
      {a.state === 'error' && (
        <p role="alert" className="panel mb-4 text-danger">
          Your saved overlays could not be loaded: {a.error} This browser is showing its own copy until the
          connection is back.
        </p>
      )}
      {a.state === 'ready' && a.error && (
        <p role="alert" className="panel mb-4 text-danger">
          The latest changes are not saved to your account yet: {a.error}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your plan">
          <p className="font-semibold">
            {lv.level === 'connected' ? 'Connected account' : 'Basic account'}
            {a.email ? <span className="font-normal text-muted"> · {a.email}</span> : null}
          </p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Overlays</dt>
            <dd>
              {state.overlays.length} of {lv.overlayLimit}
            </dd>
            <dt className="text-muted">Rules</dt>
            <dd>
              {state.rules.length} of {lv.ruleLimit}
            </dd>
            <dt className="text-muted">Custom styling</dt>
            <dd>{lv.customCss ? 'On' : 'Needs a connected platform'}</dd>
          </dl>
          <p className="mt-3 flex items-start gap-2 text-sm text-muted">
            <LuShieldCheck aria-hidden="true" className="mt-0.5 shrink-0" />
            The limits are checked by the database itself, not only by this page.
          </p>
        </Panel>
        <Panel title="Connect a platform">
          <p className="text-sm text-muted">
            Connecting proves the account is yours and raises your limits. It does not let LiveLoom post on
            your behalf. You approve it on the platform’s own page.
          </p>
          <ul className="mt-3 grid gap-2">
            {available().map((p) => {
              const on = connected.includes(p.id);
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>{p.label}</strong>
                    <span className="block text-xs text-muted">{on ? 'Connected' : p.blurb}</span>
                  </span>
                  {!on && (
                    <button
                      className="btn"
                      onClick={() =>
                        void attempt(
                          () => cloud.linkPlatform(p.id),
                          (m) => say(m, true),
                        )
                      }
                    >
                      Connect {PROVIDER_LABEL[p.id]}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}
