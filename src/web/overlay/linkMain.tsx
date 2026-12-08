import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Overlay } from '../../core/overlays/schema.ts';
import { decodeLink, type OverlayLink } from '../../core/overlays/link.ts';
import { Runtime, defaultSaved, type Effect } from '../../core/runtime.ts';
import { demoEvent } from '../../core/events/simulator.ts';
import { TwitchWatcher } from '../local/twitchWatch.ts';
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
  now: Date.now(),
});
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

function Source({ link }: { link: OverlayLink }) {
  const [doc, setDoc] = useState<Overlay>(link.o);
  const [live, setLive] = useState<LiveData | null>(null);
  const [alerts, setAlerts] = useState<AlertEffect[]>([]);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const hasAlerts = useRef(false);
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
      if (link.mode === 'demo') timers.push(setInterval(() => runtime.events.ingest(demoEvent()), 2500));
      const watcher = link.mode === 'twitch' ? new TwitchWatcher((e) => runtime.events.ingest(e)) : null;
      watcher?.start(link.channel);
      stops.push(() => {
        timers.forEach(clearInterval);
        watcher?.stop();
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
  useEffect(() => {
    void decodeLink(location.hash).then((l) => setLink(l ?? 'bad'));
  }, []);
  if (link === null) return null;
  if (link === 'bad')
    // In OBS this stays empty on purpose. In a normal tab, say what is wrong.
    return inObs() ? null : (
      <p style={{ font: '16px system-ui', color: '#fff', padding: 24 }}>
        This overlay link is not valid or was cut off. Copy it again from LiveLoom, Overlays.
      </p>
    );
  return <Source link={link} />;
}
createRoot(document.getElementById('root')!).render(<Page />);
