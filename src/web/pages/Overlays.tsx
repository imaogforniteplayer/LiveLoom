import { TEMPLATES } from '../../core/overlays/templates.ts';
import type { StoredOverlay } from '../../core/overlays/schema.ts';
import { navigate, post, say, type Snapshot } from '../lib.ts';
import { copy, Empty, Link, PageHead, Panel } from '../ui.tsx';

export const sourceUrl = (o: StoredOverlay) => `${location.origin}/o/${o.token}`;
export const copyUrl = async (o: StoredOverlay) =>
  say((await copy(sourceUrl(o))) ? 'Address copied' : `Copy this address: ${sourceUrl(o)}`);

export function Overlays({ state }: { state: Snapshot }) {
  const create = async (template: string) => {
    const o = await post<StoredOverlay>('/api/overlays', { template });
    if (o) navigate(`/app/overlays/${o.id}`);
  };
  return (
    <>
      <PageHead
        title="Overlays"
        intro="Each design has a private browser source address for OBS on this computer."
      >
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
            <h2>{o.name}</h2>
            <p className="text-sm text-muted">
              {o.width}×{o.height}, {o.elements.length} elements
            </p>
            <div className="row mt-3">
              <Link to={`/app/overlays/${o.id}`} className="btn btn-primary">
                Edit
              </Link>
              <button className="btn" onClick={() => void copyUrl(o)}>
                Copy browser source address
              </button>
              <a className="btn" href={`/o/${o.token}`} target="_blank" rel="noreferrer">
                Open
              </a>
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
          </article>
        ))}
      </div>
      {state.overlays.length === 0 && <Empty>No overlays yet. Pick a starting design above.</Empty>}
    </>
  );
}
