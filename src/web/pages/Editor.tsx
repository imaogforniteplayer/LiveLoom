import { useEffect, useRef, useState } from 'react';
import {
  LuArrowDown,
  LuArrowUp,
  LuEye,
  LuEyeOff,
  LuLock,
  LuLockOpen,
  LuRedo2,
  LuUndo2,
} from 'react-icons/lu';
import {
  ALIGNS,
  ANIMATIONS,
  TRANSFORMS,
  ELEMENT_KINDS,
  FONTS,
  overlaySchema,
  type ElementKind,
  type Overlay,
  type OverlayElement,
  type StoredOverlay,
} from '../../core/overlays/schema.ts';
import { createElement, WIDGETS } from '../../core/overlays/templates.ts';
import { FORMAT_HELP } from '../../core/overlays/format.ts';
import { checkCss, MAX_CSS } from '../../core/overlays/css.ts';
import { applyPreset, PRESETS } from '../../core/overlays/presets.ts';
import { applyDesign, DESIGNS, designId } from '../../core/overlays/designs.ts';
import { commit, createHistory, redo, undo } from '../../core/overlays/history.ts';
import { align, resize, snap } from '../../core/overlays/geometry.ts';
import { effects, post, say, type Snapshot } from '../lib.ts';
import { boxStyle, ElementView, type AlertEffect } from '../overlay/Renderer.tsx';
import { Check, download, Empty, Field, Link, Num, Panel, Select, Text } from '../ui.tsx';
import { copyUrl } from './Overlays.tsx';
import { LinkPanel } from './LinkPanel.tsx';

const SIZES: [string, string][] = [
  ['1920x1080', 'Landscape 1920×1080'],
  ['1080x1920', 'Portrait 1080×1920'],
  ['1080x1080', 'Square 1080×1080'],
  ['custom', 'Custom'],
];
const docOf = ({ token: _, ...doc }: StoredOverlay): Overlay => doc;

export function Editor({ state, id }: { state: Snapshot; id: string }) {
  const stored = state.overlays.find((o) => o.id === id);
  if (!stored)
    return (
      <Empty>
        This overlay does not exist. <Link to="/app/overlays">Back to overlays</Link>
      </Empty>
    );
  return <Canvas key={id} stored={stored} state={state} />;
}

function Canvas({ stored, state }: { stored: StoredOverlay; state: Snapshot }) {
  const [history, setHistory] = useState(() => createHistory(docOf(stored)));
  const [draft, setDraft] = useState<Overlay | null>(null);
  const doc = draft ?? history.present;
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0);
  const [showLink, setShowLink] = useState(false);
  const [fit, setFit] = useState(0.4);
  const [grid, setGrid] = useState(true);
  const [preview, setPreview] = useState(false);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [status, setStatus] = useState('Saved');
  const [alerts, setAlerts] = useState<AlertEffect[]>([]);
  const [loadedAt, setLoadedAt] = useState(Date.now());
  const viewport = useRef<HTMLDivElement | null>(null);
  const saved = useRef(history.present);
  const latest = useRef(history.present);
  latest.current = history.present;
  const scale = zoom || fit;
  const el = doc.elements.find((e) => e.id === selected) ?? null;

  const apply = (next: Overlay) => setHistory((h) => commit(h, next));
  const update = (elementId: string, patch: Partial<OverlayElement>) =>
    apply({
      ...history.present,
      elements: history.present.elements.map((e) => (e.id === elementId ? { ...e, ...patch } : e)),
    });

  // Autosave. Saves run one after another so an older version can never overwrite a newer one.
  const chain = useRef(Promise.resolve());
  const flush = () => {
    chain.current = chain.current.then(async () => {
      const next = latest.current;
      if (next === saved.current) return;
      const check = overlaySchema.safeParse(next);
      if (!check.success) {
        setStatus(`Not saved: check ${check.error.issues[0]?.path.at(-1) ?? 'a value'}`);
        return;
      }
      setStatus('Saving…');
      if (await post(`/api/overlays/${next.id}`, next)) {
        saved.current = next;
        setStatus('Saved');
      } else setStatus('Not saved');
    });
  };
  useEffect(() => {
    if (history.present === saved.current) return;
    setStatus('Unsaved changes');
    const t = setTimeout(flush, 600);
    return () => clearTimeout(t);
  }, [history.present]);
  useEffect(() => () => flush(), []);
  useEffect(() => {
    const warn = (e: Event) => {
      if (latest.current !== saved.current) e.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => {
    const listen = (e: any) => {
      if (e.kind === 'alert') setAlerts((a) => [...a, e].slice(-10));
    };
    effects.add(listen);
    return () => {
      effects.delete(listen);
    };
  }, []);
  useEffect(() => {
    const o = new ResizeObserver(([entry]) =>
      setFit(
        Math.max(
          0.05,
          Math.min((entry!.contentRect.width - 4) / doc.width, (innerHeight * 0.65) / doc.height),
        ),
      ),
    );
    o.observe(viewport.current!);
    return () => o.disconnect();
  }, [doc.width, doc.height]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setHistory(e.shiftKey ? redo : undo);
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        setHistory(redo);
        return;
      }
      if (!el || el.locked || preview || (e.target as HTMLElement).closest('button, a')) return;
      const step = e.shiftKey ? 10 : 1;
      const move = (
        { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<
          string,
          [number, number]
        >
      )[e.key];
      if (move) {
        e.preventDefault();
        update(el.id, { x: el.x + move[0], y: el.y + move[1] });
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        apply({ ...doc, elements: doc.elements.filter((x) => x.id !== el.id) });
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const startDrag = (e: any, target: OverlayElement, mode: 'move' | 'resize') => {
    e.stopPropagation();
    setSelected(target.id);
    if (target.locked || preview || e.button !== 0) return;
    e.preventDefault();
    const origin = { x: e.clientX, y: e.clientY },
      base = history.present;
    let result: Overlay | null = null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - origin.x) / scale,
        dy = (ev.clientY - origin.y) / scale;
      if (!result && Math.hypot(dx, dy) * scale < 3) return;
      let next: OverlayElement;
      if (mode === 'resize') next = resize(target, dx, dy, grid ? 10 : 0);
      else {
        const moved = {
          ...target,
          x: snap(target.x + dx, grid ? 10 : 0),
          y: snap(target.y + dy, grid ? 10 : 0),
        };
        const a = align(
          moved,
          base.elements.filter((o) => o.id !== target.id && !o.hidden),
          base,
          6 / scale,
        );
        setGuides({ x: a.guideX, y: a.guideY });
        next = { ...moved, x: a.x, y: a.y };
      }
      result = { ...base, elements: base.elements.map((o) => (o.id === target.id ? next : o)) };
      setDraft(result);
    };
    const end = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (result) apply(result);
      setDraft(null);
      setGuides({ x: null, y: null });
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };

  const add = (kind: ElementKind) => {
    const next = createElement(kind, crypto.randomUUID(), doc);
    apply({ ...doc, elements: [...doc.elements, next] });
    setSelected(next.id);
  };
  const reorder = (index: number, by: number) => {
    const list = [...doc.elements],
      to = index + by;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to]!, list[index]!];
    apply({ ...doc, elements: list });
  };
  const style = (patch: Partial<OverlayElement['style']>) =>
    el && update(el.id, { style: { ...el.style, ...patch } });
  const props = (patch: Partial<OverlayElement['props']>) =>
    el && update(el.id, { props: { ...el.props, ...patch } });
  const color = (label: string, value: string, set: (v: string) => void) => (
    <Field label={label}>
      <span className="flex gap-1.5">
        <input
          type="color"
          className="input !w-14"
          value={value === 'transparent' ? '#000000' : value.slice(0, 7)}
          onChange={(e) => set(e.target.value)}
        />
        <button
          type="button"
          className={`btn ${value === 'transparent' ? 'btn-on' : ''}`}
          onClick={() => set('transparent')}
        >
          Clear
        </button>
      </span>
    </Field>
  );
  const upload = (f: File) => {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type) || f.size > 2_000_000)
      return say('Choose a PNG, JPEG, GIF or WebP file under 2 MB.', true);
    const reader = new FileReader();
    reader.onload = () => props({ src: String(reader.result) });
    reader.readAsDataURL(f);
  };
  const size = SIZES.find(([v]) => v === `${doc.width}x${doc.height}`)?.[0] ?? 'custom';
  const k = el?.kind;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="row">
          <Link to="/app/overlays" className="btn">
            All overlays
          </Link>
          <input
            className="input !w-64"
            aria-label="Overlay name"
            value={doc.name}
            maxLength={80}
            onChange={(e) => apply({ ...doc, name: e.target.value })}
          />
          <span role="status" className="text-sm text-muted">
            {status}
          </span>
        </div>
        <div className="row">
          <button
            className="btn btn-icon"
            aria-label="Undo"
            disabled={!history.past.length}
            onClick={() => setHistory(undo)}
          >
            <LuUndo2 />
          </button>
          <button
            className="btn btn-icon"
            aria-label="Redo"
            disabled={!history.future.length}
            onClick={() => setHistory(redo)}
          >
            <LuRedo2 />
          </button>
          <button
            className={`btn ${preview ? 'btn-on' : ''}`}
            aria-pressed={preview}
            onClick={() => {
              setPreview(!preview);
              setLoadedAt(Date.now());
            }}
          >
            Preview
          </button>
          <button
            className="btn"
            onClick={() => download(`${doc.name || 'overlay'}.json`, JSON.stringify(doc, null, 2))}
          >
            Export
          </button>
          {__STATIC__ ? (
            <button
              className="btn btn-primary"
              aria-expanded={showLink}
              onClick={() => setShowLink(!showLink)}
            >
              Overlay link
            </button>
          ) : (
            <>
              <button
                className="btn"
                onClick={() => {
                  if (confirm('Create a new address? The old browser source will stop working.'))
                    void post(`/api/overlays/${doc.id}/new-url`);
                }}
              >
                New address
              </button>
              <button className="btn btn-primary" onClick={() => void copyUrl(stored)}>
                Copy browser source address
              </button>
            </>
          )}
        </div>
      </div>
      {__STATIC__ && showLink && <LinkPanel o={stored} state={state} />}
      <div className="row mb-3" aria-label="Add an element">
        {ELEMENT_KINDS.map((kind) => (
          <button
            key={kind}
            className="btn !min-h-8 text-xs"
            disabled={doc.elements.length >= 100}
            onClick={() => add(kind)}
          >
            + {WIDGETS[kind].label}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          <div ref={viewport} className="max-h-[70vh] overflow-auto rounded-xl border border-line">
            <div style={{ width: doc.width * scale, height: doc.height * scale, margin: '0 auto' }}>
              <div
                className="checker"
                data-testid="canvas"
                onPointerDown={() => setSelected(null)}
                style={{
                  position: 'relative',
                  width: doc.width,
                  height: doc.height,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                  overflow: 'hidden',
                }}
              >
                <div style={{ position: 'absolute', inset: 0, background: doc.background }} />
                {doc.css && checkCss(doc.css).ok && <style>{doc.css}</style>}
                {doc.elements
                  .filter((e) => !e.hidden)
                  .map((e) => (
                    <div
                      key={e.id}
                      data-testid="element"
                      onPointerDown={(ev) => startDrag(ev, e, 'move')}
                      onDoubleClick={() => {
                        // Jump to the wording so a double-click edits the text, like clicking into it.
                        setTimeout(
                          () => document.querySelector<HTMLInputElement>('.prop-text input')?.focus(),
                          50,
                        );
                      }}
                      style={{
                        ...boxStyle(e),
                        touchAction: 'none',
                        cursor: e.locked || preview ? 'default' : 'move',
                        outline:
                          !preview && e.id === selected
                            ? `${2 / scale}px solid #22d3ee`
                            : !preview
                              ? `${1 / scale}px dashed #ffffff40`
                              : undefined,
                      }}
                    >
                      <div className="pointer-events-none h-full w-full">
                        <ElementView
                          el={e}
                          live={state}
                          alerts={alerts}
                          editing={!preview}
                          loadedAt={loadedAt}
                        />
                      </div>
                      {!preview && e.id === selected && !e.locked && (
                        <span
                          data-testid="resize"
                          onPointerDown={(ev) => startDrag(ev, e, 'resize')}
                          style={{
                            position: 'absolute',
                            right: -9 / scale,
                            bottom: -9 / scale,
                            width: 18 / scale,
                            height: 18 / scale,
                            background: '#22d3ee',
                            borderRadius: 3 / scale,
                            cursor: 'nwse-resize',
                          }}
                        />
                      )}
                    </div>
                  ))}
                {guides.x !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      left: guides.x,
                      top: 0,
                      bottom: 0,
                      width: 1 / scale,
                      background: '#f472b6',
                    }}
                  />
                )}
                {guides.y !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      top: guides.y,
                      left: 0,
                      right: 0,
                      height: 1 / scale,
                      background: '#f472b6',
                    }}
                  />
                )}
              </div>
            </div>
          </div>
          <div className="row mt-3 text-sm">
            <label className="flex items-center gap-2">
              Zoom
              <input
                type="range"
                min="0.1"
                max="1.5"
                step="0.05"
                value={scale}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
              {Math.round(scale * 100)}%
            </label>
            <button className="btn" onClick={() => setZoom(0)}>
              Fit
            </button>
            <Check label="Snap to 10 px grid" checked={grid} onChange={setGrid} />
          </div>
          <Panel title="Canvas" className="mt-3">
            <div className="grid items-end gap-3 sm:grid-cols-4">
              <Select
                label="Size"
                value={size}
                options={SIZES}
                onChange={(v) => {
                  if (v !== 'custom') {
                    const [width, height] = v.split('x').map(Number) as [number, number];
                    apply({ ...doc, width, height });
                  } else apply({ ...doc, width: 1280, height: 720 });
                }}
              />
              <Num
                label="Width"
                value={doc.width}
                min={100}
                max={7680}
                onChange={(width) => apply({ ...doc, width: Math.round(width) })}
              />
              <Num
                label="Height"
                value={doc.height}
                min={100}
                max={7680}
                onChange={(height) => apply({ ...doc, height: Math.round(height) })}
              />
              {color('Background', doc.background, (background) => apply({ ...doc, background }))}
            </div>

            <div className="mt-3 grid gap-3">
              <Field label="Look for the whole overlay">
                <span className="flex flex-wrap gap-1.5">
                  {PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      className="btn !min-h-8 text-xs"
                      aria-label={`Apply the ${pr.name} look to every piece`}
                      onClick={() =>
                        apply({
                          ...doc,
                          elements: doc.elements.map((e) =>
                            e.kind === 'alert' || e.locked ? e : { ...e, style: applyPreset(e, pr) },
                          ),
                        })
                      }
                    >
                      {pr.name}
                    </button>
                  ))}
                </span>
              </Field>
              <CssBox doc={doc} state={state} apply={apply} />
            </div>
          </Panel>
        </div>
        <div className="grid gap-4">
          <Panel title="Layers">
            {doc.elements.length === 0 && <Empty>Add an element to start.</Empty>}
            <ul>
              {doc.elements
                .map((e, i) => ({ e, i }))
                .reverse()
                .map(({ e, i }) => (
                  <li key={e.id} className="layer flex items-center gap-1 py-0.5">
                    <button
                      className={`btn min-w-0 flex-1 !justify-start text-xs ${e.id === selected ? 'btn-on' : ''}`}
                      onClick={() => setSelected(e.id)}
                    >
                      <span className="truncate">{e.name}</span>
                    </button>
                    <button
                      className="btn btn-icon"
                      aria-label={`Move ${e.name} forward`}
                      onClick={() => reorder(i, 1)}
                    >
                      <LuArrowUp />
                    </button>
                    <button
                      className="btn btn-icon"
                      aria-label={`Move ${e.name} back`}
                      onClick={() => reorder(i, -1)}
                    >
                      <LuArrowDown />
                    </button>
                    <button
                      className="btn btn-icon"
                      aria-label={`${e.hidden ? 'Show' : 'Hide'} ${e.name}`}
                      onClick={() => update(e.id, { hidden: !e.hidden })}
                    >
                      {e.hidden ? <LuEyeOff /> : <LuEye />}
                    </button>
                    <button
                      className="btn btn-icon"
                      aria-label={`${e.locked ? 'Unlock' : 'Lock'} ${e.name}`}
                      onClick={() => update(e.id, { locked: !e.locked })}
                    >
                      {e.locked ? <LuLock /> : <LuLockOpen />}
                    </button>
                  </li>
                ))}
            </ul>
          </Panel>
          {el ? (
            <Panel title={WIDGETS[el.kind].label}>
              {el.locked && <p className="mb-2 text-sm text-warn">Unlock this layer to move it.</p>}
              <div className="grid grid-cols-2 gap-2">
                <Num
                  label="X"
                  value={Math.round(el.x)}
                  min={-8000}
                  max={8000}
                  onChange={(x) => update(el.id, { x })}
                />
                <Num
                  label="Y"
                  value={Math.round(el.y)}
                  min={-8000}
                  max={8000}
                  onChange={(y) => update(el.id, { y })}
                />
                <Num
                  label="Width"
                  value={Math.round(el.w)}
                  min={10}
                  max={8000}
                  onChange={(w) => update(el.id, { w })}
                />
                <Num
                  label="Height"
                  value={Math.round(el.h)}
                  min={10}
                  max={8000}
                  onChange={(h) => update(el.id, { h })}
                />
                <Num
                  label="Rotation"
                  value={el.rotation}
                  min={-360}
                  max={360}
                  onChange={(rotation) => update(el.id, { rotation })}
                />
                <Num
                  label="Opacity %"
                  value={Math.round(el.opacity * 100)}
                  min={0}
                  max={100}
                  onChange={(v) => update(el.id, { opacity: v / 100 })}
                />
                {DESIGNS[el.kind].length > 1 && (
                  <Field label="Design" className="col-span-2">
                    <span className="flex flex-wrap gap-1.5" role="group" aria-label="Design">
                      {DESIGNS[el.kind].map((d) => {
                        const on = designId(el.kind, el.props.design) === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            className={`btn !min-h-8 text-xs ${on ? '!border-accent !bg-accent/20' : ''}`}
                            aria-pressed={on}
                            aria-label={`Use the ${d.name} design`}
                            onClick={() => {
                              const next = applyDesign(el, d.id);
                              update(el.id, { props: next.props, style: next.style });
                            }}
                          >
                            {d.name}
                          </button>
                        );
                      })}
                    </span>
                  </Field>
                )}
                {[
                  'text',
                  'counter',
                  'goal',
                  'recent',
                  'leaderboard',
                  'ticker',
                  'countdown',
                  'subathon',
                  'likeathon',
                  'giftfeed',
                  'giftcounter',
                  'viewers',
                  'coinjar',
                  'frame',
                  'topgift',
                  'topstreak',
                  'podium',
                  'ring',
                  'battle',
                  'auction',
                  'throne',
                  'poll',
                  'bossbar',
                  'socials',
                  'emojirain',
                  'lastlist',
                  'eventlog',
                  'stopwatch',
                  'clock',
                  'metrics',
                  'hype',
                  'quiz',
                  'plinko',
                  'giveaway',
                  'scene',
                  'nowplaying',
                  'scoreboard',
                  'spotlight',
                  'itemshop',
                  'friendreq',
                  'giftqueue',
                  'vbucks',
                  'giftanim',
                  'recentgifts',
                  'viewerpick',
                ].includes(k!) && (
                  <Text
                    className="prop-text col-span-2"
                    label="Text"
                    value={el.props.text}
                    maxLength={500}
                    onChange={(text) => props({ text })}
                  />
                )}
                {k === 'image' && (
                  <>
                    <Text
                      className="col-span-2"
                      label="Image or GIF address (https)"
                      value={el.props.src.startsWith('data:') ? '' : el.props.src}
                      placeholder={el.props.src.startsWith('data:') ? 'Uploaded file' : 'https://'}
                      onChange={(src) => props({ src })}
                    />
                    <Field label="Or upload (under 2 MB)" className="col-span-2">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) upload(f);
                        }}
                      />
                    </Field>
                  </>
                )}
                {k === 'video' && (
                  <>
                    <Text
                      className="col-span-2"
                      label="Video address (https, .mp4 or .webm)"
                      value={el.props.src.startsWith('https://') ? el.props.src : ''}
                      placeholder="https://"
                      onChange={(src) => props({ src })}
                    />
                    <p className="col-span-2 text-xs text-muted">
                      Plays muted and on a loop. Use a short clip you have the right to use. Large files are
                      better added as a file in OBS itself.
                    </p>
                  </>
                )}
                {FORMAT_HELP[k!] && (
                  <div className="col-span-2">
                    <Text
                      label="Wording"
                      value={el.props.format ?? ''}
                      maxLength={200}
                      placeholder={FORMAT_HELP[k!]!.fallback}
                      onChange={(format) => props({ format })}
                    />
                    <p className="mt-1 text-xs text-muted">
                      Placeholders: {FORMAT_HELP[k!]!.names.map((n) => `{${n}}`).join(' ')}. Leave empty for
                      the standard wording.
                    </p>
                  </div>
                )}
                {(k === 'poll' ||
                  k === 'battle' ||
                  k === 'socials' ||
                  k === 'quiz' ||
                  k === 'scoreboard' ||
                  k === 'nowplaying' ||
                  k === 'scene') && (
                  <div className="col-span-2">
                    <label className="field">
                      <span>
                        {k === 'poll' || k === 'quiz'
                          ? 'Choices, one per line: Label | chat word'
                          : k === 'battle'
                            ? 'Two teams, one per line: Name | chat word'
                            : k === 'scoreboard'
                              ? 'One per line: Label | counter name'
                              : k === 'nowplaying'
                                ? 'Song | Artist (typed by you)'
                                : k === 'scene'
                                  ? 'Lines under the title'
                                  : 'One per line: Place | your name'}
                      </span>
                      <textarea
                        className="input prop-lines"
                        rows={k === 'socials' ? 5 : 4}
                        maxLength={500}
                        value={el.props.lines ?? ''}
                        onChange={(e) => props({ lines: e.target.value })}
                      />
                    </label>
                    {(k === 'poll' || k === 'battle' || k === 'quiz') && (
                      <p className="mt-1 text-xs text-muted">
                        Viewers vote by typing the word in chat. Their latest word counts. Leave the word out
                        and the line number is used.
                      </p>
                    )}
                  </div>
                )}
                {(k === 'emojirain' || k === 'ring' || k === 'bossbar') && (
                  <Select
                    label={
                      k === 'emojirain' ? 'Rains on every new' : k === 'bossbar' ? 'Hits come from' : 'Counts'
                    }
                    value={el.props.metric === 'custom' ? 'likes' : el.props.metric}
                    options={['likes', 'gifts', 'follows', 'shares', 'subscriptions', 'comments']}
                    onChange={(v) => props({ metric: v as OverlayElement['props']['metric'] })}
                  />
                )}
                {(k === 'ring' || k === 'bossbar') && (
                  <Num
                    label={k === 'bossbar' ? 'Health per round' : 'Target'}
                    value={el.props.target}
                    min={1}
                    onChange={(target) => props({ target })}
                  />
                )}
                {(k === 'itemshop' ||
                  k === 'friendreq' ||
                  k === 'giftqueue' ||
                  k === 'vbucks' ||
                  k === 'giftanim' ||
                  k === 'recentgifts' ||
                  k === 'viewerpick') && (
                  <p className="col-span-2 text-sm text-muted">
                    Part of the Fortnite Live Gifting Simulator, a fan-made simulation that is not connected
                    to Fortnite or Epic Games. Control it from the Simulator page, and use the Studio overlay
                    link so it updates live. Set the background to transparent in Style to see only the
                    content.
                  </p>
                )}
                {k === 'itemshop' && (
                  <>
                    <Num
                      label="Items shown at once"
                      value={el.props.limit}
                      min={1}
                      max={20}
                      onChange={(limit) => props({ limit })}
                    />
                    <Text
                      label="Note under the shop"
                      value={el.props.unit ?? ''}
                      maxLength={60}
                      placeholder="Fan simulator"
                      onChange={(unit) => props({ unit })}
                    />
                  </>
                )}
                {(k === 'friendreq' || k === 'giftqueue' || k === 'recentgifts') && (
                  <Num
                    label={k === 'recentgifts' ? 'Gifts shown' : 'Requests shown'}
                    value={el.props.limit}
                    min={1}
                    max={12}
                    onChange={(limit) => props({ limit })}
                  />
                )}
                {k === 'quiz' && (
                  <Text
                    label="Right answer (the chat word)"
                    value={el.props.unit ?? ''}
                    maxLength={15}
                    onChange={(unit) => props({ unit })}
                  />
                )}
                {k === 'clock' && (
                  <Select
                    label="Hours"
                    value={el.props.unit === '12h' ? '12h' : '24h'}
                    options={[
                      ['24h', '24 hour'],
                      ['12h', '12 hour'],
                    ]}
                    onChange={(unit) => props({ unit })}
                  />
                )}
                {k === 'plinko' && (
                  <Select
                    label="A ball drops on every new"
                    value={el.props.metric === 'custom' ? 'gifts' : el.props.metric}
                    options={['gifts', 'likes', 'follows', 'shares', 'subscriptions', 'comments']}
                    onChange={(v) => props({ metric: v as OverlayElement['props']['metric'] })}
                  />
                )}
                {(k === 'quiz' || k === 'spotlight') && (
                  <Num
                    label={k === 'quiz' ? 'Seconds until the answer' : 'Seconds on screen'}
                    value={el.props.seconds}
                    min={1}
                    max={3600}
                    onChange={(seconds) => props({ seconds })}
                  />
                )}
                {k === 'auction' && (
                  <Num
                    label="Seconds to bid"
                    value={el.props.seconds}
                    min={1}
                    max={360000}
                    onChange={(seconds) => props({ seconds })}
                  />
                )}
                {(k === 'podium' || k === 'throne' || k === 'battle') && (
                  <Select
                    label={k === 'battle' ? 'Team score' : 'Ranks'}
                    value={el.props.board ?? 'gifters'}
                    options={[
                      ['gifters', k === 'battle' ? 'Gifts by members' : 'Top gifters'],
                      ['likers', k === 'battle' ? 'Likes by members' : 'Top likers'],
                      ...(k === 'battle' ? [['chatters', 'Number of members'] as [string, string]] : []),
                    ]}
                    onChange={(v) => props({ board: v as 'gifters' | 'likers' | 'chatters' })}
                  />
                )}
                {k === 'fireworks' && (
                  <Select
                    label="Bursts on every new"
                    value={el.props.metric === 'custom' ? 'gifts' : el.props.metric}
                    options={['gifts', 'follows', 'likes', 'shares', 'subscriptions', 'comments']}
                    onChange={(v) => props({ metric: v as OverlayElement['props']['metric'] })}
                  />
                )}
                {(k === 'giftcounter' || k === 'coinjar') && (
                  <Select
                    label="Counts"
                    value={el.props.unit ?? ''}
                    options={[
                      ['', 'Number of gifts'],
                      ...Object.keys(state.stats[el.props.source].valueByUnit).map((u): [string, string] => [
                        u,
                        `Gift value in ${u}`,
                      ]),
                    ]}
                    onChange={(unit) => props({ unit })}
                  />
                )}
                {k === 'coinjar' && (
                  <Num
                    label="Jar is full at"
                    value={el.props.target}
                    min={1}
                    onChange={(target) => props({ target })}
                  />
                )}
                {k === 'leaderboard' && (
                  <Select
                    label="Ranks"
                    value={el.props.board ?? 'gifters'}
                    options={[
                      ['gifters', 'Top gifters'],
                      ['likers', 'Top likers'],
                    ]}
                    onChange={(v) => props({ board: v as 'gifters' | 'likers' })}
                  />
                )}
                {(k === 'counter' || k === 'goal') && (
                  <Select
                    label="Counts"
                    value={el.props.metric}
                    options={['follows', 'likes', 'gifts', 'subscriptions', 'comments', 'shares', 'custom']}
                    onChange={(v) => props({ metric: v as OverlayElement['props']['metric'] })}
                  />
                )}
                {(k === 'counter' || k === 'goal') && el.props.metric === 'custom' && (
                  <Text
                    label="Counter name"
                    value={el.props.counterKey}
                    maxLength={30}
                    onChange={(counterKey) => props({ counterKey })}
                  />
                )}
                {k === 'goal' && (
                  <Num
                    label="Target"
                    value={el.props.target}
                    min={1}
                    onChange={(target) => props({ target })}
                  />
                )}
                {(k === 'recent' || k === 'spotlight' || k === 'lastlist') && (
                  <Select
                    label="Shows latest"
                    value={el.props.recent}
                    options={[
                      ['follow', 'follower'],
                      ['subscription', 'subscriber'],
                      ['gift', 'gifter'],
                      ['share', 'sharer'],
                      ['like', 'liker'],
                      ['comment', 'chatter'],
                    ]}
                    onChange={(v) => props({ recent: v as OverlayElement['props']['recent'] })}
                  />
                )}
                {(k === 'chat' ||
                  k === 'leaderboard' ||
                  k === 'giftfeed' ||
                  k === 'lastlist' ||
                  k === 'eventlog') && (
                  <Num
                    label="Rows"
                    value={el.props.limit}
                    min={1}
                    max={20}
                    onChange={(limit) => props({ limit })}
                  />
                )}
                {k === 'countdown' && (
                  <Num
                    label="Seconds"
                    value={el.props.seconds}
                    min={1}
                    max={360000}
                    onChange={(seconds) => props({ seconds })}
                  />
                )}
                {[
                  'counter',
                  'goal',
                  'recent',
                  'leaderboard',
                  'chat',
                  'ticker',
                  'giftfeed',
                  'giftcounter',
                  'viewers',
                  'coinjar',
                  'fireworks',
                  'topgift',
                  'topstreak',
                  'podium',
                  'ring',
                  'battle',
                  'auction',
                  'throne',
                  'poll',
                  'bossbar',
                  'emojirain',
                  'lastlist',
                  'eventlog',
                  'stopwatch',
                  'metrics',
                  'hype',
                  'quiz',
                  'plinko',
                  'scoreboard',
                  'spotlight',
                ].includes(k!) && (
                  <Select
                    label="Data"
                    value={el.props.source}
                    options={[
                      ['demo', 'Demo data'],
                      ['live', 'Live data'],
                    ]}
                    onChange={(v) => props({ source: v as 'demo' | 'live' })}
                  />
                )}
                <Select
                  label="Font"
                  value={el.style.fontFamily}
                  options={FONTS}
                  onChange={(v) => style({ fontFamily: v as OverlayElement['style']['fontFamily'] })}
                />
                <Num
                  label="Font size"
                  value={el.style.fontSize}
                  min={8}
                  max={400}
                  onChange={(fontSize) => style({ fontSize })}
                />
                <Select
                  label="Weight"
                  value={String(el.style.fontWeight ?? '')}
                  options={[
                    ['', 'Standard'],
                    ['300', 'Light'],
                    ['500', 'Medium'],
                    ['700', 'Bold'],
                    ['800', 'Extra bold'],
                    ['900', 'Black'],
                  ]}
                  onChange={(v) => style({ fontWeight: v ? Number(v) : undefined })}
                />
                <Num
                  label="Letter spacing"
                  value={el.style.letterSpacing ?? 0}
                  min={-5}
                  max={40}
                  onChange={(letterSpacing) => style({ letterSpacing: letterSpacing || undefined })}
                />
                <Select
                  label="Align"
                  value={el.style.textAlign ?? ''}
                  options={[['', 'Standard'], ...ALIGNS.map((a): [string, string] => [a, a])]}
                  onChange={(v) =>
                    style({ textAlign: (v || undefined) as OverlayElement['style']['textAlign'] })
                  }
                />
                <Select
                  label="Letters"
                  value={el.style.textTransform ?? ''}
                  options={[
                    ['', 'As typed'],
                    ...TRANSFORMS.filter((t) => t !== 'none').map((t): [string, string] => [t, t]),
                  ]}
                  onChange={(v) =>
                    style({ textTransform: (v || undefined) as OverlayElement['style']['textTransform'] })
                  }
                />
                {color('Text colour', el.style.color, (v) => style({ color: v }))}
                {color('Text glow', el.style.textGlow ?? 'transparent', (textGlow) =>
                  style({
                    textGlow: textGlow === 'transparent' ? undefined : textGlow,
                    textGlowBlur: el.style.textGlowBlur || 12,
                  }),
                )}
                {el.style.textGlow && (
                  <Num
                    label="Text glow size"
                    value={el.style.textGlowBlur ?? 12}
                    min={0}
                    max={60}
                    onChange={(textGlowBlur) => style({ textGlowBlur })}
                  />
                )}
                {color('Fill', el.style.background, (background) => style({ background }))}
                <div className="col-span-2">
                  <Check
                    label="Gradient fill"
                    checked={!!el.style.gradient}
                    onChange={(on) =>
                      style({
                        gradient: on
                          ? {
                              from: el.style.accent ?? '#8b5cf6',
                              to: el.style.accent2 ?? '#22d3ee',
                              angle: 135,
                            }
                          : undefined,
                      })
                    }
                  />
                </div>
                {el.style.gradient && (
                  <>
                    {color('Gradient from', el.style.gradient.from, (from) =>
                      style({ gradient: { ...el.style.gradient!, from } }),
                    )}
                    {color('Gradient to', el.style.gradient.to, (to) =>
                      style({ gradient: { ...el.style.gradient!, to } }),
                    )}
                    <Num
                      label="Gradient angle"
                      value={el.style.gradient.angle}
                      min={0}
                      max={360}
                      onChange={(angle) => style({ gradient: { ...el.style.gradient!, angle } })}
                    />
                  </>
                )}
                {color('Border colour', el.style.borderColor, (borderColor) => style({ borderColor }))}
                <Num
                  label="Border width"
                  value={el.style.borderWidth}
                  min={0}
                  max={40}
                  onChange={(borderWidth) => style({ borderWidth })}
                />
                <Num
                  label="Corner radius"
                  value={el.style.radius}
                  min={0}
                  max={1000}
                  onChange={(radius) => style({ radius })}
                />
                {color('Glow', el.style.glow ?? 'transparent', (glow) =>
                  style({
                    glow: glow === 'transparent' ? undefined : glow,
                    glowBlur: el.style.glowBlur || 24,
                  }),
                )}
                {el.style.glow && (
                  <Num
                    label="Glow size"
                    value={el.style.glowBlur ?? 24}
                    min={0}
                    max={100}
                    onChange={(glowBlur) => style({ glowBlur })}
                  />
                )}
                <Num
                  label="Frosted blur"
                  value={el.style.backdropBlur ?? 0}
                  min={0}
                  max={40}
                  onChange={(v) => style({ backdropBlur: v || undefined })}
                />
                {color('Accent', el.style.accent ?? '#8b5cf6', (accent) => style({ accent }))}
                {color('Accent 2', el.style.accent2 ?? '#22d3ee', (accent2) => style({ accent2 }))}
                <Select
                  label="Entrance"
                  value={el.style.animation}
                  options={ANIMATIONS}
                  onChange={(v) => style({ animation: v as OverlayElement['style']['animation'] })}
                />
                <Field label="Look" className="col-span-2">
                  <span className="flex flex-wrap gap-1.5">
                    {PRESETS.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        className="btn !min-h-8 text-xs"
                        aria-label={`Apply the ${pr.name} look to this piece`}
                        onClick={() => update(el.id, { style: applyPreset(el, pr) })}
                      >
                        {pr.name}
                      </button>
                    ))}
                  </span>
                </Field>
              </div>
              <div className="row mt-3">
                <button
                  className="btn"
                  onClick={() => {
                    const c = { ...structuredClone(el), id: crypto.randomUUID(), x: el.x + 20, y: el.y + 20 };
                    apply({ ...doc, elements: [...doc.elements, c] });
                    setSelected(c.id);
                  }}
                >
                  Duplicate
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    const d = createElement(el.kind, el.id, doc);
                    update(el.id, { style: d.style, props: d.props });
                  }}
                >
                  Reset style
                </button>
                <button
                  className="btn"
                  onClick={() => apply({ ...doc, elements: doc.elements.filter((e) => e.id !== el.id) })}
                >
                  Delete
                </button>
              </div>
            </Panel>
          ) : (
            <Panel>
              <Empty>Select an element to change it.</Empty>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

/** Custom CSS for this overlay. Checked here, again in the database for accounts, and again before drawing. */
function CssBox({ doc, state, apply }: { doc: Overlay; state: Snapshot; apply: (next: Overlay) => void }) {
  const [text, setText] = useState(doc.css ?? '');
  const check = text ? checkCss(text) : null;
  const locked = state.account?.mode === 'cloud' && !state.account.level.customCss;
  return (
    <div>
      <label className="field">
        Custom CSS
        <textarea
          className="input font-mono text-xs"
          rows={5}
          maxLength={MAX_CSS}
          spellCheck={false}
          disabled={locked}
          value={text}
          placeholder={'.lo-goal { box-shadow: 0 0 30px #8b5cf6; }\n.lo-chat p { font-style: italic; }'}
          onChange={(e) => {
            setText(e.target.value);
            const c = e.target.value ? checkCss(e.target.value) : { ok: true as const, css: '' };
            if (c.ok) apply({ ...doc, css: c.css || undefined });
          }}
        />
      </label>
      {locked ? (
        <p className="mt-1 text-xs text-muted">
          Custom CSS needs an account connected to Twitch, YouTube or TikTok.{' '}
          <Link to="/app/account">Connect one</Link>
        </p>
      ) : check && !check.ok ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          Not applied: {check.reason}
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted">
          Aim at pieces with classes such as .lo-goal, .lo-chat, .lo-giftfeed or .lo-el for all of them.
        </p>
      )}
    </div>
  );
}
