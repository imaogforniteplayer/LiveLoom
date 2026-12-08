import { useEffect, useMemo, useState } from 'react';
import { CATEGORIES, searchCatalog, type Decoration } from '../../core/library/catalog.ts';
import { get, libraryFile, post, say, type Snapshot } from '../lib.ts';
import { Check, Empty, PageHead, Panel, Select, Text } from '../ui.tsx';

const fileUrl = libraryFile;

function Upload() {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('frame');
  const [tags, setTags] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    }).catch(() => '');
    const ok =
      data &&
      (await post('/api/library/upload', {
        name: name.trim() || file.name.replace(/\.[^.]+$/, ''),
        category,
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        data,
      }));
    setBusy(false);
    if (ok) {
      say('Uploaded');
      setFile(null);
      setName('');
      setTags('');
    }
  };
  return (
    <Panel title="Add your own artwork">
      <p className="text-sm text-muted">
        PNG, JPEG, GIF or WebP up to 2 MB and 4096 by 4096 pixels. Files are checked by their contents, and
        SVG files are not accepted. Only upload artwork you have the right to use.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="field sm:col-span-2">
          Image file
          <input
            className="input"
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <Text label="Name" value={name} maxLength={80} onChange={setName} />
        <Select
          label="Kind"
          value={category}
          options={CATEGORIES}
          onChange={(v) => setCategory(v as typeof category)}
        />
        <Text
          label="Tags, separated by commas"
          value={tags}
          maxLength={200}
          onChange={setTags}
          className="sm:col-span-2"
        />
      </div>
      <button className="btn btn-primary mt-3" disabled={!file || busy} onClick={() => void submit()}>
        Upload
      </button>
    </Panel>
  );
}

export function Library({ state }: { state: Snapshot }) {
  const [items, setItems] = useState<Decoration[] | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<'category' | 'name' | 'newest'>('category');
  const [onlyFav, setOnlyFav] = useState(false);
  const [collectionId, setCollectionId] = useState('');
  const [overlayId, setOverlayId] = useState(state.overlays[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const uploadKey = state.library.uploads.map((u) => u.id).join(',');
  useEffect(() => {
    void get<{ items: Decoration[] }>('/api/library/items').then((r) => r && setItems(r.items));
  }, [uploadKey]);
  const fav = useMemo(() => new Set(state.library.favourites), [state.library.favourites]);
  const collection = state.library.collections.find((c) => c.id === collectionId);
  const shown = useMemo(
    () =>
      searchCatalog(items ?? [], {
        q,
        category: category as 'all',
        sort,
        favourites: fav,
        onlyFavourites: onlyFav,
        collection: collection ? new Set(collection.items) : undefined,
      }),
    [items, q, category, sort, fav, onlyFav, collection],
  );
  const saveCollections = (collections: typeof state.library.collections) =>
    post('/api/library/collections', { collections });
  const addToCollection = (c: (typeof state.library.collections)[number], id: string) =>
    saveCollections(
      state.library.collections.map((x) =>
        x.id === c.id ? { ...x, items: x.items.includes(id) ? x.items : [...x.items, id] } : x,
      ),
    );
  return (
    <>
      <PageHead
        title="Decoration library"
        intro="Frames, borders, dividers, badges, backdrops and stickers for your overlays. Add one and it becomes an image layer you can move and resize."
      />
      <Panel>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Text
            label="Search"
            value={q}
            maxLength={60}
            placeholder="Try aurora, badge or purple"
            onChange={setQ}
          />
          <Select label="Kind" value={category} options={['all', ...CATEGORIES]} onChange={setCategory} />
          <Select
            label="Sort by"
            value={sort}
            options={[
              ['category', 'Kind'],
              ['name', 'Name'],
              ['newest', 'Newest'],
            ]}
            onChange={(v) => setSort(v as typeof sort)}
          />
          <Select
            label="Collection"
            value={collectionId}
            options={[
              ['', 'All items'],
              ...state.library.collections.map((c) => [c.id, c.name] as [string, string]),
            ]}
            onChange={setCollectionId}
          />
          <Select
            label="Add to overlay"
            value={overlayId}
            options={state.overlays.map((o) => [o.id, o.name] as [string, string])}
            onChange={setOverlayId}
          />
        </div>
        <div className="row mt-3">
          <Check label="Favourites only" checked={onlyFav} onChange={setOnlyFav} />
          <span className="text-sm text-muted" role="status">
            {items ? `${shown.length} of ${items.length} shown` : 'Loading…'}
          </span>
        </div>
      </Panel>
      {state.overlays.length === 0 && (
        <p className="panel mt-4 text-sm">Create an overlay first, then you can add decorations to it.</p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {shown.map((d) => (
          <article key={d.id} className="panel flex flex-col gap-2 text-sm">
            <div
              className="grid h-32 place-items-center rounded-lg bg-raised p-2"
              style={{
                backgroundImage: 'conic-gradient(#0000000d 25%, #0000 0 50%, #0000000d 0 75%, #0000 0)',
                backgroundSize: '16px 16px',
              }}
            >
              <img
                src={fileUrl(d.id)}
                alt=""
                loading="lazy"
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div>
              <b className="break-words">{d.name}</b>
              <div className="text-xs text-muted">
                {d.category}, {d.width}×{d.height}
                {d.source === 'upload' ? ', yours' : ''}
              </div>
            </div>
            <div className="mt-auto flex flex-wrap gap-1.5">
              <button
                className="btn"
                aria-pressed={fav.has(d.id)}
                onClick={() => void post('/api/library/favourite', { id: d.id, on: !fav.has(d.id) })}
              >
                {fav.has(d.id) ? 'Unfavourite' : 'Favourite'}
              </button>
              <button
                className="btn btn-primary"
                disabled={!overlayId}
                onClick={async () =>
                  (await post('/api/library/use', { id: d.id, overlayId })) &&
                  say(`Added ${d.name} to the overlay`)
                }
              >
                Add to overlay
              </button>
              <a
                className="btn"
                href={__STATIC__ ? fileUrl(d.id) : `${fileUrl(d.id)}?download=1`}
                download={d.name}
              >
                Download
              </a>
              {collection && (
                <button className="btn" onClick={() => void addToCollection(collection, d.id)}>
                  Add to {collection.name}
                </button>
              )}
              {d.source === 'upload' && (
                <button
                  className="btn"
                  onClick={() =>
                    confirm(`Remove "${d.name}"?`) && void post('/api/library/delete', { id: d.id })
                  }
                >
                  Remove
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {items && shown.length === 0 && <Empty>Nothing matches. Clear the search or filters.</Empty>}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <Upload />
        <Panel title="Collections">
          <div className="flex items-end gap-2">
            <Text
              label="New collection"
              value={newName}
              maxLength={60}
              onChange={setNewName}
              className="flex-1"
            />
            <button
              className="btn"
              disabled={!newName.trim() || state.library.collections.length >= 30}
              onClick={async () => {
                await saveCollections([
                  ...state.library.collections,
                  { id: crypto.randomUUID().slice(0, 8), name: newName.trim(), items: [] },
                ]);
                setNewName('');
              }}
            >
              Create
            </button>
          </div>
          {state.library.collections.length === 0 ? (
            <Empty>No collections yet. Pick one above, then use the Add to buttons on items.</Empty>
          ) : (
            <ul className="mt-3 text-sm">
              {state.library.collections.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 border-t border-line py-2">
                  <span>
                    {c.name} <span className="text-muted">({c.items.length})</span>
                  </span>
                  <button
                    className="btn"
                    onClick={() =>
                      confirm(`Delete the collection "${c.name}"? The artwork stays.`) &&
                      void saveCollections(state.library.collections.filter((x) => x.id !== c.id))
                    }
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Licence and credits" className="mt-4">
        <p className="text-sm text-muted">
          The built-in artwork is drawn by LIVELOOM's own code, so it contains nobody else's work.{' '}
          {items?.find((d) => d.source === 'built-in')?.license} Uploads are yours; LIVELOOM does not check
          who owns them. There are no download counts or ratings because nobody has downloaded or rated
          anything yet.
        </p>
      </Panel>
    </>
  );
}
