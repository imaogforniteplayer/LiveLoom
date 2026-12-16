import { cloudConfig } from '../cloud/client.ts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LuArrowRight, LuCheck, LuClock } from 'react-icons/lu';
import {
  CAPABILITIES,
  CAPABILITIES_CHECKED_ON,
  CAPABILITY_LABELS,
  PLATFORMS,
  type Support,
} from '../../core/platforms/capabilities.ts';
import { demoEvent } from '../../core/events/simulator.ts';
import { universalEventSchema, type UniversalEvent } from '../../core/events/schema.ts';
import { defaultSaved } from '../../core/runtime.ts';
import { newShop, shopView } from '../../core/games/shop.ts';
import { fromTemplate } from '../../core/overlays/templates.ts';
import { applyEvent, emptyStats } from '../../core/stats.ts';
import { newLikeathon, newSubathon } from '../../core/games/timers.ts';
import { OverlayStage, WheelGraphic } from '../overlay/Renderer.tsx';
import { Brand, Link } from '../ui.tsx';

export const describe = (e: UniversalEvent) => {
  switch (e.type) {
    case 'comment':
      return e.message ?? '';
    case 'gift':
      return `sent ${e.gift?.count} x ${e.gift?.name}${e.value ? ` (${e.value.amount} ${e.value.unit})` : ''}`;
    case 'like':
      return `sent ${e.count} ${e.count === 1 ? 'like' : 'likes'}`;
    case 'follow':
      return 'followed';
    case 'share':
      return 'shared the stream';
    case 'subscription':
      return 'subscribed';
    case 'viewer_join':
      return 'joined';
    case 'viewer_count':
      return `${e.count} watching`;
    case 'raid':
      return `raided with ${e.count} viewers`;
    case 'custom':
      return e.message ?? 'custom event';
  }
};

export function PublicShell({ children, theme }: { children: ReactNode; theme: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <Brand />
        <nav className="row text-sm" aria-label="Main">
          <Link to="/features" className="nav-link">
            Features
          </Link>
          <Link to="/platforms" className="nav-link">
            Platforms
          </Link>
          <Link to="/obs" className="nav-link">
            OBS setup
          </Link>
          <Link to="/help" className="nav-link">
            Help
          </Link>
          {theme}
          <Link to="/app" className="btn btn-primary">
            {__STATIC__ ? 'Open the Studio' : 'Open the app'}
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4">{children}</main>
      <footer className="mx-auto mt-20 flex max-w-6xl flex-wrap justify-between gap-3 border-t border-line px-4 py-8 text-sm text-muted">
        <span>LiveLoom. Everything Behind Your Stream.</span>
        <nav className="row" aria-label="Footer">
          <Link to="/pricing" className="underline">
            Pricing
          </Link>
          <Link to="/about" className="underline">
            About
          </Link>
          <Link to="/contact" className="underline">
            Contact
          </Link>
        </nav>
        <span>
          {__STATIC__ ? 'Early build that runs in your browser.' : 'Early local build.'} Platform names belong
          to their owners; LiveLoom is not affiliated with them.
        </span>
      </footer>
    </div>
  );
}

/** The product idea drawn literally: separate platform threads woven into one event feed, fed by the demo simulator. */
function Loom() {
  const sources = [
    ['TikTok', '#22d3ee', 'tiktok'],
    ['Twitch', '#8b5cf6', 'twitch'],
    ['YouTube', '#3b82f6', 'youtube'],
    ['Kick', '#a5b4fc', 'kick'],
  ] as const;
  const make = () =>
    universalEventSchema.parse(
      demoEvent({
        platform: sources[Math.floor(Math.random() * 4)]![2],
        type: (['comment', 'gift', 'follow', 'like', 'subscription'] as const)[Math.floor(Math.random() * 5)],
      }),
    );
  const [feed, setFeed] = useState(() => [make(), make(), make(), make()]);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setFeed((f) => [make(), ...f].slice(0, 4)), 2200);
    return () => clearInterval(t);
  }, []);
  const path = (i: number) => {
    const y = 40 + i * 80,
      out = 142 + i * 12;
    return `M0,${y} C150,${y} 150,${out} 290,${out} S 360,${160 + (i - 1.5) * 4} 420,160`;
  };
  return (
    <div className="grid items-center md:grid-cols-[1.35fr_1fr]">
      <svg viewBox="0 0 420 320" className="hidden w-full md:block" aria-hidden="true">
        {sources.map(([name, color], i) => (
          <g key={name}>
            <path d={path(i)} className="thread" stroke={color} opacity="0.55" />
            <path
              d={path(i)}
              className="thread thread-flow"
              stroke={color}
              style={{ animationDelay: `${-i * 0.8}s` }}
            />
            <text x="4" y={30 + i * 80} fill="var(--muted)" fontSize="14" fontWeight="600">
              {name}
            </text>
          </g>
        ))}
        {[238, 262, 286].map((x) => (
          <path
            key={x}
            d={`M${x},122 L${x},200`}
            stroke="var(--line)"
            strokeWidth="5"
            strokeLinecap="round"
          />
        ))}
        <circle cx="420" cy="160" r="9" fill="#22d3ee" />
      </svg>
      <div className="panel" aria-label="Simulated event feed">
        <div className="mb-2 flex items-center justify-between">
          <h2>One event feed</h2>
          <span className="tag tag-demo">Demo</span>
        </div>
        <ul>
          {feed.map((e) => (
            <li
              key={e.id}
              className="flex h-16 items-center gap-3 border-t border-line text-sm"
              style={{ animation: 'ov-fade .5s both' }}
            >
              <span className="tag w-20 shrink-0 text-center">
                {sources.find((s) => s[2] === e.platform)?.[0]}
              </span>
              <span className="min-w-0">
                <b>{e.user?.name}</b>
                <span className="block truncate text-muted">{describe(e)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function OverlayPreview() {
  const box = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const [live] = useState(() => {
    const stats = emptyStats();
    [
      { type: 'follow' as const, user: 'demo_mika' },
      { type: 'gift' as const, user: 'demo_kai', giftCount: 8 },
      { type: 'gift' as const, user: 'demo_ava', giftCount: 3 },
      { type: 'comment' as const, user: 'demo_noor', message: 'loving this layout' },
      { type: 'comment' as const, user: 'demo_finn', message: 'hello from the demo!' },
    ].forEach((o) => applyEvent(stats, universalEventSchema.parse(demoEvent(o))));
    return {
      stats,
      counters: { demo: {}, live: {} },
      subathon: newSubathon(),
      likeathon: newLikeathon(),
      wheel: defaultSaved().wheel,
      lastSpin: null,
      raffle: { open: false, keyword: '!enter', entries: 0, winner: null, source: 'demo' as const },
      shop: shopView(newShop()),
      now: Date.now(),
    };
  });
  const doc = fromTemplate('chatting', 'preview', 0);
  return (
    <div
      ref={box}
      className="checker overflow-hidden rounded-xl border border-line"
      style={{ aspectRatio: '16 / 9' }}
      aria-label="Overlay preview with demo data"
    >
      <div style={{ transform: `scale(${width / doc.width})`, transformOrigin: 'top left' }}>
        <OverlayStage doc={doc} live={live} alerts={[]} />
      </div>
    </div>
  );
}

const NOW_WORKING = __STATIC__
  ? [
      cloudConfig()
        ? 'Accounts keep your overlays and rules, with one link per overlay. Connect Twitch, YouTube or TikTok for higher limits and custom styling'
        : 'Runs in your browser: no install, no account, no server',
      'Overlays as links you paste into OBS or any app that shows a web link',
      'Demo events through one universal engine',
      'Automation rules with cooldowns, tests and history',
      'Visual overlay editor with undo, a library of 48 original decorations and your own uploads',
      'Wheel, giveaway, subathon, likeathon, Points Drop and challenges',
      'Viewer points, levels and a reward store (kept in your browser)',
      'Twitch chat reading with no sign-in, tested against a simulated Twitch chat',
      'TikTok LIVE through LiveLoom Helper on your own computer: unofficial, tested against a simulated stream only',
      'Gift feed, gift counter, coin jar, fireworks, emoji rain, goals and goal rings, top gifters and likers, podium, throne, auction, chat poll, team battle, boss HP bar, viewer count and camera frames, all with editable wording, looks, gradients and custom CSS',
      'OBS scene switching, Discord and webhook actions for live events',
      'Session and daily history with CSV export',
    ]
  : [
      'Demo events through one universal engine',
      'Automation rules with cooldowns, tests and history',
      'Visual overlay editor with OBS browser source links',
      'Wheel, giveaway, subathon, likeathon, Points Drop and challenges',
      'Viewer points, levels and a reward store, worked out on the server',
      'A library of 48 original decorations plus your own uploads',
      'Twitch sign-in and events, tested against a simulated Twitch',
      'OBS scene switching, Discord and webhook actions for live events',
      'Session and daily history with CSV export',
    ];
const NOT_YET = [
  'Official live connections for TikTok, YouTube, Kick and others (TikTok works only through the unofficial helper)',
  'A test of the Twitch connection with a real channel',
  ...(cloudConfig() ? ['A test of Twitch, Google and TikTok sign-in with the real apps'] : []),
  ...(__STATIC__ ? ['Twitch follows and chat replies (they need a signed-in app)'] : []),
  ...(cloudConfig() ? [] : ['Accounts and cloud sync']),
  'A marketplace with purchases or creator payouts',
  'Paid plans and billing',
];
const FAQ = [
  [
    'Does LiveLoom connect to my channel today?',
    __STATIC__
      ? 'For Twitch, yes: LiveLoom can read a channel’s public chat (chat, cheers, subscriptions, gifts, raids) with no sign-in. For TikTok, LiveLoom Helper (a program you run on your own computer) can read your LIVE: that is unofficial and may stop working. Both have only been tested against simulated streams, so treat them as a first trial. Other platforms run on demo events only.'
      : 'For Twitch, yes: you can sign in and receive live events. That connection has only been tested against a simulated Twitch so far, so treat it as a first trial. Other platforms run on demo events only.',
  ],
  [
    'Do I need an account?',
    __STATIC__
      ? cloudConfig()
        ? 'Yes, to make overlays and links. An account (email, or Twitch, YouTube or TikTok sign-in) keeps your overlays and rules so they follow you to another browser. Signing in on the platform’s own page means LiveLoom never sees that password, and connected accounts get more overlays and rules. Everything runs in your browser tabs, so you keep one open while you stream.'
        : 'No. LiveLoom runs in your browser and keeps your settings in that browser, so another browser or device starts fresh. Download a backup from Settings to keep a copy as a file.'
      : 'No. The app runs on your own computer and stores its settings there.',
  ],
  [
    'Will overlays work in OBS?',
    __STATIC__
      ? 'Each overlay becomes a link. Paste it into an OBS Browser Source, or any app that shows a web link. The setup page lists the steps. It has been checked in a desktop browser, not inside OBS or other apps.'
      : 'Each overlay has a private browser source address for OBS on the same computer. The setup page lists the steps.',
  ],
  ['What does it cost?', 'Nothing is on sale. Plans and billing have not been built.'],
];

export function Home() {
  const wheel = defaultSaved().wheel;
  return (
    <>
      <section className="pt-10 pb-6 md:pt-16">
        <h1
          style={{ fontSize: 'clamp(2.4rem, 7vw, 5rem)', letterSpacing: '-0.045em', lineHeight: 1 }}
          className="max-w-4xl"
        >
          Everything Behind Your Stream.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted">
          LiveLoom turns audience activity into alerts, overlays and games, using one event format for every
          platform.
        </p>
        <div className="row mt-7">
          <Link to="/app/studio" className="btn btn-primary">
            Try Studio with demo events <LuArrowRight aria-hidden="true" />
          </Link>
          <Link to="/platforms" className="btn">
            Check platform support
          </Link>
        </div>
      </section>
      <Loom />
      <section className="mt-20 grid items-center gap-8 md:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 style={{ fontSize: '1.9rem' }}>Design it once, add it to OBS</h2>
          <p className="mt-3 text-muted">
            Drag chat, goals, alerts and supporter lists onto a landscape, vertical or square canvas. Saved
            changes appear in the browser source.
          </p>
          <p className="mt-4">
            <Link to="/app/overlays" className="btn">
              Build an overlay
            </Link>
          </p>
        </div>
        <OverlayPreview />
      </section>
      <section className="mt-20 grid items-center gap-8 md:grid-cols-[1.4fr_1fr]">
        <div className="mx-auto h-80 w-full max-w-sm">
          <WheelGraphic wheel={wheel} spin={null} />
        </div>
        <div>
          <h2 style={{ fontSize: '1.9rem' }}>Games your chat can start</h2>
          <p className="mt-3 text-muted">
            Spin a weighted wheel from a chat command, run a keyword giveaway with a recorded draw, or let
            follows and gifts add time to a subathon.
          </p>
          <p className="mt-4">
            <Link to="/app/games" className="btn">
              Open games
            </Link>
          </p>
        </div>
      </section>
      <section className="mt-20 grid gap-4 md:grid-cols-2">
        {(
          [
            ['Working in this build', NOW_WORKING, LuCheck, 'text-cyan'],
            ['Not built yet', NOT_YET, LuClock, 'text-muted'],
          ] as const
        ).map(([title, items, Icon, tone]) => (
          <div key={title} className="panel">
            <h2>{title}</h2>
            <ul className="mt-3 grid gap-2.5">
              {items.map((i) => (
                <li key={i} className="flex gap-3">
                  <Icon className={`mt-1 shrink-0 ${tone}`} aria-hidden="true" />
                  {i}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <section className="mt-20 max-w-3xl">
        <h2 style={{ fontSize: '1.9rem' }}>Questions</h2>
        <div className="mt-4">
          {FAQ.map(([q, a]) => (
            <details key={q} className="border-b border-line py-4">
              <summary className="cursor-pointer font-semibold">{q}</summary>
              <p className="mt-2 text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}

const SUPPORT: Record<Support, [string, string]> = {
  yes: ['Yes', 'tag tag-live'],
  partial: ['Partial', 'tag tag-demo'],
  no: ['No', 'tag'],
  unverified: ['Unchecked', 'tag'],
};
const IMPLEMENTED = {
  demo: 'Demo events only',
  normalizer: 'Demo events; data translator written',
  connector:
    'Official sign-in and live events are built and tested against a simulated service. Not yet tested with a real channel',
  unofficial:
    'An unofficial connection through LiveLoom Helper on your own computer, tested against a simulated stream only. Not an approved TikTok integration',
  none: 'Not supported',
};

export function Platforms() {
  return (
    <>
      <h1 className="mt-8">Platform support</h1>
      <p className="mt-2 max-w-2xl text-muted">
        The table shows what each platform's official API appears to offer, checked on{' '}
        {CAPABILITIES_CHECKED_ON}. It is not a list of working connections: the only live connection built is
        Twitch, and it has not yet been tested with a real channel.
      </p>
      <div className="panel table-wrap mt-6">
        <table className="data">
          <thead>
            <tr>
              <th>Platform</th>
              {CAPABILITIES.map((c) => (
                <th key={c}>{CAPABILITY_LABELS[c]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PLATFORMS.map((p) => (
              <tr key={p.id}>
                <th scope="row">
                  {p.name}
                  {p.status === 'closed' && <span className="tag ml-2">Closed</span>}
                </th>
                {CAPABILITIES.map((c) => (
                  <td key={c}>
                    <span className={SUPPORT[p.support[c]][1]}>{SUPPORT[p.support[c]][0]}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {PLATFORMS.map((p) => (
          <article key={p.id} className="panel text-sm">
            <h2>{p.name}</h2>
            <p className="mt-2">{p.note}</p>
            <p className="mt-2 text-muted">In LiveLoom: {IMPLEMENTED[p.liveloom]}.</p>
            {p.sources.length > 0 && (
              <p className="mt-2 text-muted">
                {p.sources.map((s, i) => (
                  <a key={s} href={s} target="_blank" rel="noreferrer" className="mr-3 underline">
                    Source {i + 1}
                  </a>
                ))}
              </p>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

export function ObsGuide() {
  const steps = __STATIC__
    ? [
        'Open the Studio, then Overlays, and create or edit a design.',
        'Select Overlay link. Choose where the link gets its events (a Twitch channel works anywhere) and select Create link.',
        'Select Copy link.',
        'In OBS, under Sources, select the plus button and choose Browser.',
        'Paste the link into URL. Set Width and Height to the overlay size shown in the editor, for example 1920 and 1080.',
        'Select OK. To check the look first, make a link with sample events.',
      ]
    : [
        'Start LiveLoom on the same computer as OBS Studio and keep it running.',
        'Open Overlays, then create or edit a design.',
        'Select Copy browser source address.',
        'In OBS, under Sources, select the plus button and choose Browser.',
        'Paste the address into URL. Set Width and Height to the overlay size shown in the editor, for example 1920 and 1080.',
        'Select OK. Send a demo event from Studio to confirm that alerts appear.',
      ];
  return (
    <div className="max-w-2xl">
      <h1 className="mt-8">Add an overlay to OBS</h1>
      <ol className="mt-5 grid list-decimal gap-3 pl-5">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="panel mt-6 text-sm">
        <h2>Good to know</h2>
        {__STATIC__ ? (
          <>
            <p className="mt-2">
              The link contains the design itself, so it keeps working even when LiveLoom is closed. After you
              change the design, create the link again. The link never contains a password, token or webhook
              address.
            </p>
            <p className="mt-2">
              A link made for a Twitch channel reads that channel's public chat by itself. A link made for the
              Studio tab only works in a window of the same browser, so capture that window instead of using a
              Browser Source.
            </p>
            <p className="mt-2">
              If you hear no alert sound, check the browser source's audio settings in OBS.
            </p>
            <p className="mt-2">
              Other apps that show a web link as a source (TikTok LIVE Studio, Streamlabs and similar) may
              accept the same link, but only these OBS steps are written and no other app has been tested.
            </p>
          </>
        ) : (
          <>
            <p className="mt-2">
              Treat the address like a password. Anyone who can open it on this computer sees the overlay. If
              it appears on stream, select New address in the editor.
            </p>
            <p className="mt-2">
              If you hear no alert sound, check the browser source's audio settings in OBS.
            </p>
            <p className="mt-2">
              Other programs with a browser source may accept the same address, but only these OBS steps are
              written, and no program has been tested with this build. LiveLoom does not control OBS scenes
              yet.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
