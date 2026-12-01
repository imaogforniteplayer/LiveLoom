import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Overlay } from '../../core/overlays/schema.ts';
import { connect, playSound, type LiveData } from '../lib.ts';
import { OverlayStage, type AlertEffect } from './Renderer.tsx';

function Source() {
  const [doc, setDoc] = useState<Overlay | null>(null);
  const [live, setLive] = useState<LiveData | null>(null);
  const [alerts, setAlerts] = useState<AlertEffect[]>([]);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  // Only sources with a visible alert box play alert sounds, so several sources do not double up.
  const hasAlerts = useRef(false);
  hasAlerts.current = !!doc?.elements.some((e) => e.kind === 'alert' && !e.hidden);
  useEffect(() => {
    const onResize = () => setSize({ w: innerWidth, h: innerHeight });
    addEventListener('resize', onResize);
    const token = location.pathname.split('/')[2] ?? '';
    const stop = connect(
      `/ws/overlay?token=${encodeURIComponent(token)}`,
      (m) => {
        if (m.kind === 'overlay') setDoc(m.overlay);
        else if (m.kind === 'live') setLive(m.live);
        else if (m.kind === 'effect' && m.effect.kind === 'alert')
          setAlerts((a) => [...a, m.effect].slice(-30));
        else if (m.kind === 'effect' && m.effect.kind === 'sound' && hasAlerts.current)
          playSound(m.effect.preset);
      },
      (_up, code) => {
        if (code === 4001 || code === 4004) setDoc(null);
      },
    );
    return () => {
      removeEventListener('resize', onResize);
      stop();
    };
  }, []);
  // Nothing is drawn until connected: a stream must never show an error box.
  if (!doc || !live) return null;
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
createRoot(document.getElementById('root')!).render(<Source />);
