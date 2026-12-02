import { useState } from 'react';
import { GEAR_CATEGORIES, gearListSchema, type GearItem } from '../../core/gear.ts';
import { copy, Check, Empty, PageHead, Panel, Select, Text, download } from '../ui.tsx';
import { post, say, type Snapshot } from '../lib.ts';

const markdown = (items: GearItem[]) =>
  items
    .filter((g) => !g.sample)
    .map(
      (g) =>
        `- **${g.name}** (${g.category})${g.price ? `, ${g.price}` : ''}${g.notes ? `. ${g.notes}` : ''}${g.link ? ` ${g.link}` : ''}`,
    )
    .join('\n');

export function Gear({ state }: { state: Snapshot }) {
  const [items, setItems] = useState<GearItem[]>(state.gear);
  const set = (i: number, patch: Partial<GearItem>) =>
    setItems(items.map((g, j) => (j === i ? { ...g, ...patch } : g)));
  const valid = gearListSchema.safeParse(items);
  const real = items.filter((g) => !g.sample);
  return (
    <>
      <PageHead
        title="Gear list"
        intro="Keep a list of the equipment you use, then share it with viewers. LIVELOOM never adds prices, links or specifications for you."
      >
        <button
          className="btn btn-primary"
          disabled={!valid.success}
          onClick={async () => (await post('/api/gear', { gear: items })) && say('Gear saved')}
        >
          Save gear
        </button>
      </PageHead>
      {!valid.success && (
        <p role="alert" className="panel mb-4 text-danger">
          {valid.error.issues[0]?.path.join(' ')}: {valid.error.issues[0]?.message}
        </p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="grid gap-3">
          {items.length === 0 && <Empty>No gear yet. Add the first item.</Empty>}
          {items.map((g, i) => (
            <Panel
              key={g.id}
              title={g.name || 'Untitled'}
              actions={g.sample ? <span className="tag tag-demo">Sample, not real gear</span> : undefined}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Text
                  label="Name"
                  value={g.name}
                  maxLength={100}
                  onChange={(name) => set(i, { name, sample: false })}
                />
                <Select
                  label="Kind"
                  value={g.category}
                  options={GEAR_CATEGORIES}
                  onChange={(v) => set(i, { category: v as GearItem['category'] })}
                />
                <Text
                  label="Price you paid (optional, your own words)"
                  value={g.price}
                  maxLength={60}
                  onChange={(price) => set(i, { price })}
                />
                <Text
                  label="Link (https, optional)"
                  value={g.link}
                  maxLength={500}
                  placeholder="https://"
                  onChange={(link) => set(i, { link })}
                />
                <Text
                  label="Notes"
                  value={g.notes}
                  maxLength={500}
                  className="sm:col-span-2"
                  onChange={(notes) => set(i, { notes })}
                />
              </div>
              <div className="row mt-3">
                <Check
                  label="Feature on my gear command"
                  checked={g.featured}
                  onChange={(featured) => set(i, { featured })}
                />
                <button className="btn" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            </Panel>
          ))}
          <button
            className="btn self-start"
            disabled={items.length >= 100}
            onClick={() =>
              setItems([
                ...items,
                {
                  id: crypto.randomUUID().slice(0, 12),
                  name: '',
                  category: 'other',
                  notes: '',
                  link: '',
                  price: '',
                  sample: false,
                  featured: false,
                },
              ])
            }
          >
            Add gear
          </button>
        </div>
        <div className="grid gap-4">
          <Panel title="Share it">
            {real.length === 0 ? (
              <Empty>Replace the sample items with your own gear to share a list.</Empty>
            ) : (
              <>
                <pre className="max-h-64 overflow-auto rounded-lg bg-raised p-3 text-xs whitespace-pre-wrap">
                  {markdown(items)}
                </pre>
                <div className="row mt-3">
                  <button
                    className="btn"
                    onClick={async () =>
                      say((await copy(markdown(items))) ? 'Copied' : 'Select the text and copy it')
                    }
                  >
                    Copy as Markdown
                  </button>
                  <button
                    className="btn"
                    onClick={() => download('gear.json', JSON.stringify(real, null, 2))}
                  >
                    Download JSON
                  </button>
                </div>
              </>
            )}
            <p className="mt-3 text-xs text-muted">
              Add a !gear chat command from Tools, with the names of the items you feature. A public gear page
              that viewers can open needs hosting, which this local build does not have.
            </p>
          </Panel>
          <Panel title="A note on affiliate links">
            <p className="text-sm text-muted">
              If a link earns you money, tell your viewers. Rules differ by country and platform, and LIVELOOM
              does not check them.
            </p>
          </Panel>
        </div>
      </div>
    </>
  );
}
