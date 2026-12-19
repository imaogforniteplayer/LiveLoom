import { useShopFeed } from './shopFeed.ts';
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LuChartColumn,
  LuGamepad2,
  LuGift,
  LuImages,
  LuPlug,
  LuSettings,
  LuShirt,
  LuHouse,
  LuLayers,
  LuMenu,
  LuMonitorPlay,
  LuMoon,
  LuRadio,
  LuSun,
  LuUser,
  LuWrench,
  LuZap,
} from 'react-icons/lu';
import { auth, get, notice, recall, remember, startStudio, studio, usePath } from './lib.ts';
import { Brand, Empty, Link } from './ui.tsx';
import { Home, ObsGuide, Platforms, PublicShell } from './pages/Public.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Studio } from './pages/Studio.tsx';
import { Automations } from './pages/Automations.tsx';
import { Overlays } from './pages/Overlays.tsx';
import { Editor } from './pages/Editor.tsx';
import { Games } from './pages/Games.tsx';
import { Simulator } from './pages/Simulator.tsx';
import { Tools } from './pages/Tools.tsx';
import { Analytics } from './pages/Analytics.tsx';
import { RewardsPage } from './pages/Rewards.tsx';
import { Library } from './pages/Library.tsx';
import { Gear } from './pages/Gear.tsx';
import { Integrations } from './pages/Integrations.tsx';
import { Login, Settings } from './pages/Settings.tsx';
import { Account, SignIn, setSignInNote, useSession } from './pages/Account.tsx';
import { sharedCloud } from './cloud/client.ts';
import { About, Contact, Features, Help, Pricing } from './pages/Info.tsx';

const NAV = [
  ['/app', 'Dashboard', LuHouse],
  ['/app/studio', 'Studio', LuRadio],
  ['/app/automations', 'Automations', LuZap],
  ['/app/overlays', 'Overlays', LuLayers],
  ['/app/library', 'Library', LuImages],
  ['/app/games', 'Games', LuGamepad2],
  ['/app/simulator', 'Simulator', LuGift],
  ['/app/rewards', 'Rewards', LuGift],
  ['/app/tools', 'Tools', LuWrench],
  ['/app/gear', 'Gear', LuShirt],
  ['/app/analytics', 'Analytics', LuChartColumn],
  ['/app/integrations', 'Integrations', LuPlug],
  ['/app/account', 'Account', LuUser],
  ['/app/settings', 'Settings', LuSettings],
] as const;

const PUBLIC_PAGES: Record<string, [string, () => ReactNode]> = {
  '/features': ['Features', Features],
  '/pricing': ['Pricing', Pricing],
  '/about': ['About', About],
  '/help': ['Help', Help],
  '/contact': ['Contact', Contact],
};

function ThemeButton() {
  const [theme, setTheme] = useState(() => recall<'dark' | 'light'>('liveloom.theme', 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    remember('liveloom.theme', theme);
  }, [theme]);
  return (
    <button
      className="btn btn-icon"
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      {theme === 'dark' ? <LuSun /> : <LuMoon />}
    </button>
  );
}

function AppShell({ path }: { path: string }) {
  const { state, up } = studio.use();
  useShopFeed(state);
  const [open, setOpen] = useState(false);
  useEffect(() => startStudio(), []);
  useEffect(() => setOpen(false), [path]);
  const editor = path.match(/^\/app\/overlays\/([\w-]+)$/);
  const page = () => {
    if (!state) return <Empty>{up ? 'Loading…' : 'Starting LiveLoom…'}</Empty>;
    if (editor) return <Editor state={state} id={editor[1]!} />;
    switch (path) {
      case '/app':
        return <Dashboard state={state} />;
      case '/app/studio':
        return <Studio />;
      case '/app/automations':
        return <Automations state={state} />;
      case '/app/overlays':
        return <Overlays state={state} />;
      case '/app/games':
        return <Games state={state} />;
      case '/app/simulator':
        return <Simulator state={state} />;
      case '/app/tools':
        return <Tools state={state} />;
      case '/app/analytics':
        return <Analytics state={state} />;
      case '/app/rewards':
        return <RewardsPage state={state} />;
      case '/app/library':
        return <Library state={state} />;
      case '/app/gear':
        return <Gear state={state} />;
      case '/app/integrations':
        return <Integrations state={state} />;
      case '/app/account':
        return <Account state={state} />;
      case '/app/settings':
        return <Settings state={state} />;
      default:
        return <NotFound />;
    }
  };
  return (
    <div className="min-h-screen md:grid md:grid-cols-[13.5rem_minmax(0,1fr)]">
      <aside className="border-line bg-panel max-md:border-b md:sticky md:top-0 md:h-screen md:border-r">
        <div className="flex items-center justify-between p-3">
          <Brand />
          <button
            className="btn btn-icon md:hidden"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <LuMenu />
          </button>
        </div>
        <nav aria-label="App" className={`grid gap-1 px-3 pb-3 ${open ? '' : 'max-md:hidden'}`}>
          {NAV.filter(([to]) => to !== '/app/account' || state?.account).map(([to, label, Icon]) => (
            <Link
              key={to}
              to={to}
              className="nav-link"
              aria-current={path === to || (to !== '/app' && path.startsWith(`${to}/`)) ? 'page' : undefined}
            >
              <Icon aria-hidden="true" />
              {label}
            </Link>
          ))}
          <Link to="/obs" className="nav-link">
            <LuMonitorPlay aria-hidden="true" />
            OBS setup
          </Link>
          <div className="mt-2">
            <ThemeButton />
          </div>
        </nav>
      </aside>
      <main className="min-w-0 p-4 md:p-6">
        {state && !up && (
          <p role="alert" className="panel mb-4 text-warn">
            Lost the connection to the server. Reconnecting…
          </p>
        )}
        {page()}
      </main>
    </div>
  );
}

const NotFound = () => (
  <div className="py-16 text-center">
    <h1>Page not found</h1>
    <p className="mt-3">
      <Link to="/" className="btn">
        Go to the homepage
      </Link>
    </p>
  </div>
);

/** Accounts (website) or the optional lock (desktop app): the app shows a sign-in screen until there is a session. */
function Gate({ children }: { children: ReactNode }) {
  const status = auth.use();
  const session = useSession();
  const cloud = sharedCloud();
  useEffect(() => {
    // The optional password lock only exists in the desktop app. With accounts there is nothing to ask the
    // engine yet, and starting it before sign-in would create it without the account.
    if (cloud) return;
    void get<{ locked: boolean; authed: boolean }>('/api/auth/status').then((r) =>
      auth.set(r && r.locked && !r.authed ? 'login' : 'ok'),
    );
  }, [cloud]);
  // With accounts set up, nothing in the app opens without one.
  if (cloud) return session ? <>{children}</> : <SignIn />;
  if (status === 'checking') return <p className="p-6 text-muted">Loading…</p>;
  return status === 'login' ? <Login /> : <>{children}</>;
}

function App() {
  const path = usePath();
  const message = notice.use();
  useEffect(() => {
    document.documentElement.dataset.theme = recall('liveloom.theme', 'dark');
  }, []);
  useEffect(() => {
    const name =
      NAV.find((n) => n[0] === path)?.[1] ??
      ({ '/platforms': 'Platforms', '/obs': 'OBS setup' } as Record<string, string>)[path] ??
      PUBLIC_PAGES[path]?.[0];
    document.title = name ? `${name} | LiveLoom` : 'LiveLoom: Everything Behind Your Stream';
  }, [path]);
  return (
    <>
      {path === '/app' || path.startsWith('/app/') ? (
        <Gate>
          <AppShell path={path} />
        </Gate>
      ) : (
        <PublicShell theme={<ThemeButton />}>
          {path === '/' ? (
            <Home />
          ) : path === '/platforms' ? (
            <Platforms />
          ) : path === '/obs' ? (
            <ObsGuide />
          ) : PUBLIC_PAGES[path] ? (
            (() => {
              const Page = PUBLIC_PAGES[path]![1] as () => ReactNode;
              return <Page />;
            })()
          ) : (
            <NotFound />
          )}
        </PublicShell>
      )}
      <div role="status" aria-live="polite" className="fixed right-4 bottom-4 z-50 max-w-sm">
        {message && (
          <p className={`panel shadow-lg break-all ${message.bad ? 'text-danger' : ''}`}>{message.text}</p>
        )}
      </div>
    </>
  );
}
// A platform sign-in comes back to this page with a code in the address. Finish it before drawing anything.
void (async () => {
  const cloud = sharedCloud();
  if (cloud) {
    const r = await cloud.completeFromUrl();
    if (r !== 'none' && r !== 'signed-in') setSignInNote(r);
  }
  createRoot(document.getElementById('root')!).render(<App />);
})();
