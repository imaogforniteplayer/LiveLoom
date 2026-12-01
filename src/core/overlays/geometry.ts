export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}
export const snap = (v: number, grid: number) => (grid > 0 ? Math.round(v / grid) * grid : Math.round(v));

const rotate = (x: number, y: number, deg: number) => {
  const r = (deg * Math.PI) / 180;
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) };
};

/** Resize from the bottom-right handle while the (rotated) top-left corner stays put. */
export function resize<T extends Box>(b: T, dx: number, dy: number, grid = 0): T {
  const local = rotate(dx, dy, -b.rotation);
  const w = Math.max(10, snap(b.w + local.x, grid)),
    h = Math.max(10, snap(b.h + local.y, grid));
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const off = rotate(-b.w / 2, -b.h / 2, b.rotation);
  const anchor = { x: c.x + off.x, y: c.y + off.y };
  const half = rotate(w / 2, h / 2, b.rotation);
  return {
    ...b,
    w,
    h,
    x: Math.round((anchor.x + half.x - w / 2) * 100) / 100,
    y: Math.round((anchor.y + half.y - h / 2) * 100) / 100,
  };
}

/** Snaps edges and centres to the canvas and to other elements, returning guide lines to draw. */
export function align(b: Box, others: Box[], canvas: { width: number; height: number }, threshold = 8) {
  const axis = (pos: number, size: number, targets: number[]) => {
    let best: { delta: number; guide: number } | null = null;
    for (const t of targets)
      for (const p of [pos, pos + size / 2, pos + size]) {
        const delta = t - p;
        if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta)))
          best = { delta, guide: t };
      }
    return best;
  };
  const ax = axis(b.x, b.w, [
    0,
    canvas.width / 2,
    canvas.width,
    ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w]),
  ]);
  const ay = axis(b.y, b.h, [
    0,
    canvas.height / 2,
    canvas.height,
    ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h]),
  ]);
  return {
    x: b.x + (ax?.delta ?? 0),
    y: b.y + (ay?.delta ?? 0),
    guideX: ax?.guide ?? null,
    guideY: ay?.guide ?? null,
  };
}
