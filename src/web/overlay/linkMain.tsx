import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Overlay } from '../../core/overlays/schema.ts';
import { decodeLink, linkSchema, LINK_MODES, type OverlayLink } from '../../core/overlays/link.ts';
import { overlaySchema } from '../../core/overlays/schema.ts';
import { sharedCloud } from '../cloud/client.ts';
import { Runtime, defaultSaved, type Effect } from '../../core/runtime.ts';
import { demoEvent } from '../../core/events/simulator.ts';
import { giveawayView } from '../../core/games/giveaway.ts';
import { shopView } from '../../core/games/shop.ts';
import { TwitchWatcher } from '../local/twitchWatch.ts';
import { HelperClient } from '../local/helper.ts';
import { BRIDGE } from '../local/backend.ts';
import { playSound, type LiveData } from '../lib.ts';
import { OverlayStage, type AlertEffect } from './Renderer.tsx';

const randomInt = (max: number) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! % max;
};
const liveOf = (r: Runtime): LiveData => ({
  stats: r.stats,
  counters: r.counters,
  subathon: r.state.subathon,
  likeathon: r.state.likeathon,
  wheel: r.state.wheel,
  lastSpin: r.lastSpin,
  raffle: giveawayView(r.state.giveaway),
  shop: shopView(r.state.shop),
  now: Date.now(),
});
const DEMO_ROTATION = [
  'viewer_count',
  'gift',
  'like',
  'comment',
  'follow',
  'gift',
  'share',
  'like',
  'comment',
  'subscription',
  'gift',
] as const;
/** Demo chat votes, so polls and team battles show something moving. */
const VOTE_WORDS = ['1', '!red', '2', '!blue', '1', '3', '!red', '2'];
const demoStep = (n: number) => {
  const type = DEMO_ROTATION[n % DEMO_ROTATION.length]!;
  if (type === 'comment') return { type, message: VOTE_WORDS[n % VOTE_WORDS.length] };
  return type === 'viewer_count' ? { type, count: 120 + (n % 40) * 3 } : { type };
};
const inObs = () => 'obsstudio' in window;

/** Keeps points, timers and giveaways between sessions in this browser (or this OBS profile). */
const storeKey = (l: OverlayLink) => `liveloom.link.${l.o.id}.${l.mode}.${l.channel}`;
function loadSaved(l: OverlayLink) {
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(storeKey(l)) ?? '{}');
  } catch {
    /* start fresh */
  }
  return { ...defaultSaved(), ...stored, ...(l.saved ?? {}) };
}

/** Reads one design from the account by its link (id and key). Null when the link is wrong or the service is down. */
async function fetchCloud(
  id: string,
  key: string,
  mode: OverlayLink['mode'],
  channel: string,
): Promise<OverlayLink | null> {
  const cloud = sharedCloud();
  if (!cloud || !/^[\w-]{1,60}$/.test(id)) return null;
  try {
    const row = await cloud.rpcPublic<{ document: Record<string, unknown>; bundle: unknown } | null>(
      'get_overlay',
      {
        p_id: id,
        p_key: key,
      },
    );
    if (!row) return null;
    const bundle = (row.bundle ?? {}) as Record<string, unknown>;
    const parsed = linkSchema.safeParse({
      v: 1,
      o: overlaySchema.parse({ ...row.document, id }),
      mode,
      channel,
      ...(mode === 'studio' || !bundle.rules
        ? {}
        : { saved: { rules: bundle.rules, commands: bundle.commands ?? [], wheel: bundle.wheel } }),
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
const cloudParams = (hash: string) => {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const mode = q.get('m') as OverlayLink['mode'];
  if (!q.get('o') || !q.get('k') || !LINK_MODES.includes(mode)) return null;
  return { id: q.get('o')!, key: q.get('k')!, mode, channel: q.get('c') ?? '' };
};

function Source({ link, reload }: { link: OverlayLink; reload?: () => Promise<OverlayLink | null> }) {
  // A link that reads a real channel shows real numbers, and a sample link shows samples, whatever each piece
  // was set to while designing. Studio links keep the choices made in the editor.
  const forMode = (o: Overlay): Overlay =>
    link.mode === 'studio'
      ? o
      : {
          ...o,
          elements: o.elements.map((e) => ({
            ...e,
            props: { ...e.props, source: link.mode === 'demo' ? 'demo' : 'live' },
          })),
        };
  const [doc, setDocRaw] = useState<Overlay>(() => forMode(link.o));
  const setDoc = (o: Overlay) => setDocRaw(forMode(o));
  const [live, setLive] = useState<LiveData | null>(null);
  const [alerts, setAlerts] = useState<AlertEffect[]>([]);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const hasAlerts = useRef(false);
  // A link made in an account picks up design changes without being recreated.
  useEffect(() => {
    if (!reload) return;
    const timer = setInterval(() => {
      void reload().then((next) => {
        if (next && JSON.stringify(forMode(next.o)) !== JSON.stringify(docRef.current)) setDoc(next.o);
      });
    }, 15_000);
    return () => clearInterval(timer);
  }, []);
  const docRef = useRef(doc);
  docRef.current = doc;
  hasAlerts.current = doc.elements.some((e) => e.kind === 'alert' && !e.hidden);
  useEffect(() => {
    const onResize = () => setSize({ w: innerWidth, h: innerHeight });
    addEventListener('resize', onResize);
    const onEffect = (effect: Effect) => {
      if (effect.kind === 'alert') setAlerts((a) => [...a, effect].slice(-30));
      else if (effect.kind === 'sound' && hasAlerts.current) playSound(effect.preset);
    };
    const stops: (() => void)[] = [() => removeEventListener('resize', onResize)];

    if (link.mode === 'studio') {
      // Same browser as the Studio tab: it sends everything over a private browser channel.
      const bridge = new BroadcastChannel(BRIDGE);
      const id = crypto.randomUUID();
      bridge.onmessage = (ev) => {
        const m = ev.data;
        if (m?.kind === 'overlay' && m.overlay?.id === link.o.id) setDoc(m.overlay);
        else if (m?.kind === 'live') setLive(m.live);
        else if (m?.kind === 'effect') onEffect(m.effect);
      };
      const hello = () => bridge.postMessage({ kind: 'hello', overlayId: link.o.id });
      hello();
      const beat = setInterval(() => {
        bridge.postMessage({ kind: 'beat', id });
        if (!live) hello();
      }, 3000);
      stops.push(() => {
        clearInterval(beat);
        bridge.close();
      });
    } else {
      const runtime = new Runtime(loadSaved(link), randomInt);
      runtime.onEffect((e) => {
        if (e.kind === 'outbound' || e.kind === 'chat') return; // links never send anything out
        onEffect(e);
      });
      const refresh = () => setLive(liveOf(runtime));
      refresh();
      const timers = [
        setInterval(() => runtime.tick(), 1000),
        setInterval(refresh, 400),
        setInterval(() => {
          try {
            localStorage.setItem(storeKey(link), JSON.stringify(runtime.save()));
          } catch {
            /* storage unavailable */
          }
        }, 5000),
      ];
      if (link.mode === 'demo') {
        // Cycle through every kind of event so each piece of the design shows something quickly.
        let step = 0;
        timers.push(setInterval(() => runtime.events.ingest(demoEvent(demoStep(step++))), 1400));
      }
      const watcher = link.mode === 'twitch' ? new TwitchWatcher((e) => runtime.events.ingest(e)) : null;
      watcher?.start(link.channel);
      // TikTok: the page asks LiveLoom Helper (running on this computer) to watch the user.
      const helper = link.mode === 'helper' ? new HelperClient((e) => runtime.events.ingest(e)) : null;
      helper?.start(link.channel);
      stops.push(() => {
        timers.forEach(clearInterval);
        watcher?.stop();
        helper?.stop();
      });
    }
    return () => stops.forEach((s) => s());
  }, []);
  // A stream must never show an error box, so nothing is drawn until there is data.
  if (!live) return null;
  const scale = Math.min(size.w / doc.width, size.h / doc.height);
  return (
    <div
      style={{
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
        width: doc.width,
        height: doc.height,
      }}
    >
      <OverlayStage doc={doc} live={live} alerts={alerts} />
    </div>
  );
}

function Page() {
  const [link, setLink] = useState<OverlayLink | null | 'bad'>(null);
  const cloud = cloudParams(location.hash);
  const reload = cloud ? () => fetchCloud(cloud.id, cloud.key, cloud.mode, cloud.channel) : undefined;
  useEffect(() => {
    const first = cloud
      ? fetchCloud(cloud.id, cloud.key, cloud.mode, cloud.channel)
      : decodeLink(location.hash);
    void first.then((l) => setLink(l ?? 'bad'));
  }, []);
  if (link === null) return null;
  if (link === 'bad')
    // In OBS this stays empty on purpose. In a normal tab, say what is wrong.
    return inObs() ? null : (
      <p style={{ font: '16px system-ui', color: '#fff', padding: 24 }}>
        This overlay link is not valid or was cut off. Copy it again from LiveLoom, Overlays.
      </p>
    );
  return <Source link={link} reload={reload} />;
}
createRoot(document.getElementById('root')!).render(<Page />);
