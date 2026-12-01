import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LuChartColumn,
  LuGamepad2,
  LuHouse,
  LuLayers,
  LuMenu,
  LuMonitorPlay,
  LuMoon,
  LuRadio,
  LuSun,
  LuWrench,
  LuZap,
} from 'react-icons/lu';
import { notice, recall, remember, startStudio, studio, usePath } from './lib.ts';
import { Brand, Empty, Link } from './ui.tsx';
import { Home, ObsGuide, Platforms, PublicShell } from './pages/Public.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Studio } from './pages/Studio.tsx';
import { Automations } from './pages/Automations.tsx';
import { Overlays } from './pages/Overlays.tsx';
import { Editor } from './pages/Editor.tsx';
import { Games } from './pages/Games.tsx';
import { Tools } from './pages/Tools.tsx';
import { Analytics } from './pages/Analytics.tsx';

const NAV = [
  ['/app', 'Dashboard', LuHouse],
  ['/app/studio', 'Studio', LuRadio],
  ['/app/automations', 'Automations', LuZap],
  ['/app/overlays', 'Overlays', LuLayers],
  ['/app/games', 'Games', LuGamepad2],
  ['/app/tools', 'Tools', LuWrench],
  ['/app/analytics', 'Analytics', LuChartColumn],
] as const;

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
  const [open, setOpen] = useState(false);
  useEffect(() => startStudio(), []);
  useEffect(() => setOpen(false), [path]);
  const editor = path.match(/^\/app\/overlays\/([\w-]+)$/);
  const page = () => {
    if (!state) return <Empty>{up ? 'Loading…' : 'Connecting to the LiveLoom server…'}</Empty>;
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
      case '/app/tools':
        return <Tools state={state} />;
      case '/app/analytics':
        return <Analytics state={state} />;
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
          {NAV.map(([to, label, Icon]) => (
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

function App() {
  const path = usePath();
  const message = notice.use();
  useEffect(() => {
    document.documentElement.dataset.theme = recall('liveloom.theme', 'dark');
  }, []);
  useEffect(() => {
    const name =
      NAV.find((n) => n[0] === path)?.[1] ?? { '/platforms': 'Platforms', '/obs': 'OBS setup' }[path];
    document.title = name ? `${name} | LiveLoom` : 'LiveLoom: Everything Behind Your Stream';
  }, [path]);
  return (
    <>
      {path === '/app' || path.startsWith('/app/') ? (
        <AppShell path={path} />
      ) : (
        <PublicShell theme={<ThemeButton />}>
          {path === '/' ? (
            <Home />
          ) : path === '/platforms' ? (
            <Platforms />
          ) : path === '/obs' ? (
            <ObsGuide />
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
createRoot(document.getElementById('root')!).render(<App />);
