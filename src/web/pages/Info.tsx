import type { ReactNode } from 'react';
import { Link } from '../ui.tsx';

const Page = ({
  title,
  intro,
  children,
  wide = false,
}: {
  title: string;
  intro: string;
  children: ReactNode;
  wide?: boolean;
}) => (
  <article className={`${wide ? 'max-w-5xl' : 'max-w-3xl'} pb-6`}>
    <h1 className="mt-8">{title}</h1>
    <p className="mt-2 max-w-3xl text-lg text-muted">{intro}</p>
    <div className={`mt-8 grid gap-4 ${wide ? 'md:grid-cols-2 [&>*:last-child]:md:col-span-2' : ''}`}>
      {children}
    </div>
  </article>
);
const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="panel">
    <h2>{title}</h2>
    <div className="mt-2 grid gap-2 text-muted">{children}</div>
  </section>
);

const AREAS: [string, string, string, string][] = [
  [
    'Studio',
    '/app/studio',
    'Works',
    'Live event feed with demo events, viewer counts, chat commands and text-to-speech.',
  ],
  [
    'Overlays',
    '/app/overlays',
    'Works',
    __STATIC__
      ? 'Visual editor with layers, undo and redo, six starting designs, import and export, and an overlay link for OBS or any app that shows a web link.'
      : 'Visual editor with layers, undo and redo, six starting designs, import and export, and a private browser source address for OBS.',
  ],
  [
    'Library',
    '/app/library',
    'Works',
    '48 original frames, borders, dividers, badges, backdrops and stickers, plus your own uploads, favourites and collections. There is no marketplace: nothing is bought or sold.',
  ],
  [
    'Games',
    '/app/games',
    'Works',
    'Wheel, giveaway, subathon, likeathon, Points Drop and viewer challenges.',
  ],
  [
    'Rewards',
    '/app/rewards',
    'Works',
    __STATIC__
      ? 'Viewer points, levels and a reward store. They are kept in your browser, so treat them as friendly scores.'
      : 'Viewer points, levels and a reward store, all calculated on the server.',
  ],
  ['Tools', '/app/tools', 'Works', 'Chat commands and a text-to-speech queue.'],
  [
    'Gear',
    '/app/gear',
    'Works',
    'A list of your own equipment to share. LIVELOOM adds no prices, links or specifications.',
  ],
  [
    'Integrations',
    '/app/integrations',
    'Partly',
    __STATIC__
      ? 'Twitch chat reading (no sign-in), OBS scene switching, Discord and webhooks. Tested against simulated services only.'
      : 'Twitch sign-in and events, OBS scene switching, Discord and webhooks. Tested against simulated services only.',
  ],
  [
    'Analytics',
    '/app/analytics',
    'Works',
    'Session totals, daily and weekly history, past sessions and CSV export. Demo and live data are kept apart.',
  ],
];

export const Features = () => (
  <Page wide title="What is in LIVELOOM" intro="This page says what works today and what does not.">
    {AREAS.map(([name, to, status, text]) => (
      <section key={name} className="panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{name}</h2>
          <span className={`tag ${status === 'Works' ? 'tag-live' : 'tag-demo'}`}>
            {status === 'Works' ? (__STATIC__ ? 'Works in your browser' : 'Works locally') : 'Partly built'}
          </span>
        </div>
        <p className="mt-2 text-muted">{text}</p>
        <p className="mt-3">
          <Link to={to} className="btn">
            Open {name}
          </Link>
        </p>
      </section>
    ))}
    <Card title="Not built yet">
      <p>
        Official live connections for TikTok, YouTube, Kick and other platforms (TikTok works only through the
        unofficial helper). A marketplace with purchases or creator payouts. Paid plans. Account sign-in with
        Twitch, Google and TikTok has not been tried with the real apps yet.
      </p>
      <p>
        <Link to="/platforms" className="underline">
          See which platforms allow what
        </Link>
      </p>
    </Card>
  </Page>
);

export const Pricing = () => (
  <Page title="Pricing" intro="Nothing is on sale.">
    <Card title="Today">
      <p>
        This early build runs {__STATIC__ ? 'in your browser' : 'on your own computer'} and does not charge
        for anything. There are no plans, no checkout and no billing.
      </p>
      <p>
        No prices are listed because none have been decided. When plans exist they will be shown here with
        exactly what each one includes.
      </p>
    </Card>
  </Page>
);

export const About = () => (
  <Page
    title="About"
    intro="LIVELOOM aims to be everything behind a stream: events in, alerts, overlays and games out."
  >
    <Card title="How it is built">
      <p>
        Every platform's activity is translated into one event format, so a rule or a game works the same way
        whatever the source. Demo events and live events are always labelled and never added together.
      </p>
    </Card>
    <Card title="What it will not do">
      <ul className="list-disc pl-5">
        <li>Pretend a platform is connected, or that it supports something it does not.</li>
        <li>Invent analytics, testimonials, partnerships or prices.</li>
        <li>Ask for or store streaming account passwords, or scrape private data.</li>
        <li>Present an unofficial connection as an official one.</li>
      </ul>
    </Card>
    <Card title="Platform names">
      <p>
        Platform names belong to their owners. LIVELOOM is not affiliated with, endorsed by or sponsored by
        any of them.
      </p>
    </Card>
  </Page>
);

export const Help = () => (
  <Page title="Help" intro="Getting started and fixing common problems.">
    <Card title="First ten minutes">
      <ol className="list-decimal pl-5">
        <li>
          Open{' '}
          <Link to="/app/studio" className="underline">
            Studio
          </Link>{' '}
          and press Send demo events. Everything in it is marked Demo.
        </li>
        <li>
          Open{' '}
          <Link to="/app/overlays" className="underline">
            Overlays
          </Link>
          , pick a design, edit it, then{' '}
          {__STATIC__ ? 'create its overlay link' : 'copy its browser source address'}.
        </li>
        <li>
          Follow the{' '}
          <Link to="/obs" className="underline">
            OBS setup steps
          </Link>{' '}
          to show it in OBS.
        </li>
        <li>
          When you are ready, connect Twitch or OBS control in{' '}
          <Link to="/app/integrations" className="underline">
            Integrations
          </Link>
          .
        </li>
      </ol>
    </Card>
    <Card title="My overlay is blank in OBS">
      <p>
        {__STATIC__
          ? 'Check that you pasted the whole link (it is long, and cutting it off breaks it). For a Twitch link, check the channel name. A link made for the Studio tab only works in a window of the same browser, not inside OBS’s Browser Source. After you edit a design, create the link again.'
          : 'Check that LIVELOOM is running, that the address is the one shown for that overlay, and that OBS is on the same computer. If you made a new address, the old one stops working.'}
      </p>
    </Card>
    <Card title="Twitch will not connect">
      <p>
        {__STATIC__
          ? 'Check the channel name and read the status in Integrations. Follows never appear, because Twitch only sends them to a signed-in app. This reader has only been tested against a simulated Twitch chat.'
          : 'Check the client id, finish the code step on twitch.tv, and read the status table in Integrations. A feed marked Off explains why. This connection has only been tested against a simulated Twitch.'}
      </p>
    </Card>
    {__STATIC__ ? (
      <Card title="My designs are gone">
        <p>
          LiveLoom keeps everything in this browser. Clearing the site's data, using a private window or
          another browser or device starts you fresh. Download a backup in Settings now and then. Restore from
          backup brings back designs, rules, commands, the wheel, rewards, chat safety and gear (not points,
          history or uploads).
        </p>
      </Card>
    ) : (
      <Card title="I forgot my password">
        <p>
          There is no recovery. Stop LIVELOOM, open the data folder's state file and set the lock entry to
          null, then start again. Your rules and designs are kept.
        </p>
      </Card>
    )}
  </Page>
);

export const Contact = () => (
  <Page title="Contact" intro="There is no support inbox yet.">
    <Card title="Today">
      <p>
        The project owner has not published a contact address for this early build, so none is listed here.
      </p>
    </Card>
  </Page>
);
