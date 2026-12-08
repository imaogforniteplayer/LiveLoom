import { TEMPLATES } from '../../core/overlays/templates.ts';
import type { StoredOverlay } from '../../core/overlays/schema.ts';
import { navigate, post, say, type Snapshot } from '../lib.ts';
import { useEffect, useRef, useState } from 'react';
import { copy, Empty, Link, PageHead, Panel } from '../ui.tsx';
import { LinkPanel } from './LinkPanel.tsx';
import { OverlayStage } from '../overlay/Renderer.tsx';
import { overlaySchema } from '../../core/overlays/schema.ts';

export const sourceUrl = (o: StoredOverlay) => `${location.origin}/o/${o.token}`;
export const copyUrl = async (o: StoredOverlay) =>
  say((await copy(sourceUrl(o))) ? 'Address copied' : `Copy this address: ${sourceUrl(o)}`);

/** A small, non-interactive picture of the design, drawn with the same code OBS will use. */
function Thumb({ doc, state }: { doc: StoredOverlay; state: Snapshot }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.2);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / doc.width);
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc.width]);
  const { token: _token, ...plain } = doc;
  return (
    <div
      ref={box}
      className="checker relative mb-3 w-full overflow-hidden rounded-md border border-line"
      style={{ aspectRatio: `${doc.width} / ${doc.height}`, maxHeight: 260 }}
      aria-hidden="true"
    >
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
          position: 'absolute',
        }}
      >
        <OverlayStage doc={plain} live={state} alerts={[]} preview />
      </div>
    </div>
  );
}

export function Overlays({ state }: { state: Snapshot }) {
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const create = async (template: string) => {
    const o = await post<StoredOverlay>('/api/overlays', { template });
    if (o) navigate(`/app/overlays/${o.id}`);
  };
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 4_000_000) return say('That file is too large to be an overlay.', true);
    try {
      const raw = JSON.parse(await file.text());
      // Check here so a mistake is explained in plain words before anything is sent.
      const { token: _t, ...doc } = raw ?? {};
      const parsed = overlaySchema.safeParse({ ...doc, id: 'import', updatedAt: 0 });
      if (!parsed.success)
        return say(
          `Not a LIVELOOM overlay: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`,
          true,
        );
      const o = await post<StoredOverlay>('/api/overlays/import', { overlay: doc });
      if (o) navigate(`/app/overlays/${o.id}`);
    } catch {
      say('That file is not valid JSON.', true);
    }
  };
  return (
    <>
      <PageHead
        title="Overlays"
        intro={
          __STATIC__
            ? 'Design an overlay, then create a link and paste it into OBS, TikTok LIVE Studio or any app that shows a web link.'
            : 'Each design has a private browser source address for OBS on this computer.'
        }
      >
        <label className="btn cursor-pointer">
          Import design (JSON)
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              void importFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        <Link to="/obs" className="btn">
          OBS setup steps
        </Link>
      </PageHead>
      <Panel title="Start a new design">
        <div className="row">
          {TEMPLATES.map((t) => (
            <button key={t.id} className="btn" onClick={() => void create(t.id)}>
              {t.name}
              <span className="text-xs text-muted">
                {t.width}×{t.height}
              </span>
            </button>
          ))}
        </div>
      </Panel>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {state.overlays.map((o) => (
          <article key={o.id} className="panel">
            <Thumb doc={o} state={state} />
            <h2>{o.name}</h2>
            <p className="text-sm text-muted">
              {o.width}×{o.height}, {o.elements.length} elements
            </p>
            <div className="row mt-3">
              <Link to={`/app/overlays/${o.id}`} className="btn btn-primary">
                Edit
              </Link>
              {__STATIC__ ? (
                <button
                  className="btn"
                  aria-expanded={linkFor === o.id}
                  onClick={() => setLinkFor(linkFor === o.id ? null : o.id)}
                >
                  Overlay link
                </button>
              ) : (
                <>
                  <button className="btn" onClick={() => void copyUrl(o)}>
                    Copy browser source address
                  </button>
                  <a className="btn" href={`/o/${o.token}`} target="_blank" rel="noreferrer">
                    Open
                  </a>
                </>
              )}
              <button className="btn" onClick={() => void post(`/api/overlays/${o.id}/duplicate`)}>
                Duplicate
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (confirm(`Delete "${o.name}"? Its browser source will stop working.`))
                    void post(`/api/overlays/${o.id}/delete`);
                }}
              >
                Delete
              </button>
            </div>
            {__STATIC__ && linkFor === o.id && <LinkPanel o={o} state={state} />}
          </article>
        ))}
      </div>
      {state.overlays.length === 0 && <Empty>No overlays yet. Pick a starting design above.</Empty>}
    </>
  );
}
