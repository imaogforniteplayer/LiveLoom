/**
 * Built-in decorations. Every one is drawn by the code below (no third-party artwork), so the
 * set can be shipped, changed and licensed by the project owner without anyone else's rights.
 */
export const CATEGORIES = ['frame', 'border', 'divider', 'badge', 'background', 'sticker'] as const;
export type Category = (typeof CATEGORIES)[number];
export const BUILT_IN_LICENSE =
  'Original LIVELOOM artwork. Free to use in your own streams. Terms to be confirmed by the project owner before launch.';

export interface Decoration {
  id: string;
  name: string;
  category: Category;
  tags: string[];
  colors: [string, string];
  width: number;
  height: number;
  source: 'built-in' | 'upload';
  license: string;
  /** Position in the catalogue, used for "newest". Built-in items keep a fixed order. */
  order: number;
}

const PALETTES: { name: string; a: string; b: string; tag: string[] }[] = [
  { name: 'Aurora', a: '#7c3aed', b: '#22d3ee', tag: ['purple', 'cyan', 'cool'] },
  { name: 'Ember', a: '#f97316', b: '#e11d48', tag: ['orange', 'red', 'warm'] },
  { name: 'Lagoon', a: '#0ea5e9', b: '#10b981', tag: ['blue', 'green', 'cool'] },
  { name: 'Orchid', a: '#d946ef', b: '#6366f1', tag: ['pink', 'indigo', 'vivid'] },
  { name: 'Citrus', a: '#facc15', b: '#84cc16', tag: ['yellow', 'green', 'bright'] },
  { name: 'Slate', a: '#94a3b8', b: '#e2e8f0', tag: ['grey', 'neutral', 'quiet'] },
  { name: 'Rose', a: '#fb7185', b: '#fbbf24', tag: ['pink', 'gold', 'warm'] },
  { name: 'Midnight', a: '#1e3a8a', b: '#7c3aed', tag: ['navy', 'purple', 'dark'] },
];

const svg = (w: number, h: number, body: string, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
const grad = (id: string, a: string, b: string, vertical = false) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 1}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

const STAR = 'M0-1 .29-.4.95-.31.47.15.59.81 0 .5-.59.81-.47.15-.95-.31-.29-.4z';
const HEART = 'M0 .9C-1 .1-1-.6-.5-.7 0-.8 0-.3 0-.3S0-.8.5-.7C1-.6 1 .1 0 .9z';
const BOLT = 'M.2-1-.6.1H-.1L-.3 1 .6-.2H.1z';
const GEM = 'M-.7-.3-.35-.8H.35L.7-.3 0 .9z';
const MOON = 'M.3-.9A.95.95 0 1 0 .9.4.75.75 0 0 1 .3-.9z';
const SHAPES = [
  ['Star', STAR, ['star']],
  ['Heart', HEART, ['heart', 'love']],
  ['Bolt', BOLT, ['bolt', 'energy']],
  ['Gem', GEM, ['gem', 'diamond']],
  ['Moon', MOON, ['moon', 'night']],
] as const;

type Maker = (a: string, b: string, i: number) => { w: number; h: number; svg: string };
const MAKERS: Record<Category, Maker> = {
  frame: (a, b, i) => {
    const r = [18, 40, 4, 60][i % 4]!;
    const w = 800,
      h = 450;
    return {
      w,
      h,
      svg: svg(
        w,
        h,
        `<rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="${r}" fill="none" stroke="url(#g)" stroke-width="${8 + (i % 3) * 4}"/>` +
          (i % 2
            ? `<rect x="26" y="26" width="${w - 52}" height="${h - 52}" rx="${Math.max(0, r - 10)}" fill="none" stroke="${b}" stroke-opacity=".45" stroke-width="2"/>`
            : '') +
          [
            [8, 8],
            [w - 8, 8],
            [8, h - 8],
            [w - 8, h - 8],
          ]
            .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${10 + (i % 3) * 2}" fill="${b}"/>`)
            .join(''),
        grad('g', a, b),
      ),
    };
  },
  border: (a, b, i) => {
    const w = 1920,
      h = 1080,
      L = 140 + (i % 3) * 40;
    const corner = (x: number, y: number, sx: number, sy: number) =>
      `<path d="M${x} ${y + sy * L}V${y}H${x + sx * L}" fill="none" stroke="url(#g)" stroke-width="${6 + (i % 2) * 4}" stroke-linecap="round"/>`;
    return {
      w,
      h,
      svg: svg(
        w,
        h,
        corner(24, 24, 1, 1) +
          corner(w - 24, 24, -1, 1) +
          corner(24, h - 24, 1, -1) +
          corner(w - 24, h - 24, -1, -1) +
          (i % 2
            ? `<rect x="24" y="24" width="${w - 48}" height="${h - 48}" fill="none" stroke="${a}" stroke-opacity=".25" stroke-width="2"/>`
            : ''),
        grad('g', a, b),
      ),
    };
  },
  divider: (a, b, i) => {
    const w = 600,
      h = 40;
    const mid =
      i % 3 === 0
        ? `<circle cx="300" cy="20" r="8" fill="${b}"/>`
        : i % 3 === 1
          ? `<path d="M300 6 314 20 300 34 286 20z" fill="${b}"/>`
          : `<path transform="translate(300 20) scale(12)" d="${STAR}" fill="${b}"/>`;
    return {
      w,
      h,
      svg: svg(
        w,
        h,
        `<rect x="10" y="18" width="260" height="4" rx="2" fill="url(#g)"/><rect x="330" y="18" width="260" height="4" rx="2" fill="url(#g2)"/>${mid}`,
        grad('g', 'transparent', a) + grad('g2', a, 'transparent'),
      ),
    };
  },
  badge: (a, b, i) => {
    const s = 200;
    const outline =
      i % 2
        ? `<path d="M100 8 180 54V146L100 192 20 146V54z" fill="url(#g)"/>`
        : `<circle cx="100" cy="100" r="92" fill="url(#g)"/>`;
    const [, path] = SHAPES[i % SHAPES.length]!;
    return {
      w: s,
      h: s,
      svg: svg(
        s,
        s,
        `${outline}<circle cx="100" cy="100" r="62" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/><path transform="translate(100 100) scale(44)" d="${path}" fill="#fff"/>`,
        grad('g', a, b, true),
      ),
    };
  },
  background: (a, b, i) => {
    const w = 1920,
      h = 1080;
    const blobs = [0, 1, 2]
      .map(
        (k) =>
          `<circle cx="${(300 + ((i * 397 + k * 811) % 1400)) % w}" cy="${(200 + ((i * 211 + k * 433) % 700)) % h}" r="${260 + k * 90}" fill="${k % 2 ? b : a}" fill-opacity=".35"/>`,
      )
      .join('');
    return {
      w,
      h,
      svg: svg(w, h, `<rect width="${w}" height="${h}" fill="url(#g)"/>${blobs}`, grad('g', a, b)),
    };
  },
  sticker: (a, b, i) => {
    const s = 256;
    const [, path] = SHAPES[i % SHAPES.length]!;
    return {
      w: s,
      h: s,
      svg: svg(
        s,
        s,
        `<path transform="translate(128 128) scale(96)" d="${path}" fill="url(#g)" stroke="#fff" stroke-width=".07" stroke-linejoin="round"/>`,
        grad('g', a, b, true),
      ),
    };
  },
};

const noun: Record<Category, (i: number) => string> = {
  frame: (i) => ['soft frame', 'bold frame', 'sharp frame', 'round frame'][i % 4]!,
  border: (i) => ['corner brackets', 'wide brackets', 'long brackets'][i % 3]!,
  divider: (i) => ['dot divider', 'diamond divider', 'star divider'][i % 3]!,
  badge: (i) => `${SHAPES[i % SHAPES.length]![0].toLowerCase()} badge`,
  background: () => 'backdrop',
  sticker: (i) => SHAPES[i % SHAPES.length]![0].toLowerCase(),
};

export function builtInCatalog(): Decoration[] {
  const out: Decoration[] = [];
  for (const category of CATEGORIES) {
    PALETTES.forEach((p, i) => {
      const { w, h } = MAKERS[category](p.a, p.b, i);
      out.push({
        id: `lib-${category}-${String(i + 1).padStart(2, '0')}`,
        name: `${p.name} ${noun[category](i)}`,
        category,
        tags: [
          category,
          ...p.tag,
          ...(category === 'badge' || category === 'sticker' ? SHAPES[i % SHAPES.length]![2] : []),
        ],
        colors: [p.a, p.b],
        width: w,
        height: h,
        source: 'built-in',
        license: BUILT_IN_LICENSE,
        order: out.length + 1,
      });
    });
  }
  return out;
}

/** Draws one built-in decoration. Returns null for unknown ids. */
export function renderBuiltIn(id: string): string | null {
  const m = /^lib-(\w+)-(\d{2})$/.exec(id);
  if (!m || !(CATEGORIES as readonly string[]).includes(m[1]!)) return null;
  const i = Number(m[2]) - 1;
  const p = PALETTES[i];
  if (!p) return null;
  return MAKERS[m[1] as Category](p.a, p.b, i).svg;
}

export const svgDataUri = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x2000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
  return `data:image/svg+xml;base64,${btoa(bin)}`;
};

export interface Query {
  q?: string;
  category?: Category | 'all';
  sort?: 'name' | 'newest' | 'category';
  favourites?: ReadonlySet<string>;
  onlyFavourites?: boolean;
  collection?: ReadonlySet<string>;
}
export function searchCatalog(items: Decoration[], q: Query): Decoration[] {
  const words = (q.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  let out = items.filter(
    (d) =>
      (!q.category || q.category === 'all' || d.category === q.category) &&
      (!q.onlyFavourites || q.favourites?.has(d.id)) &&
      (!q.collection || q.collection.has(d.id)) &&
      words.every((w) => `${d.name} ${d.tags.join(' ')}`.toLowerCase().includes(w)),
  );
  const by = q.sort ?? 'category';
  out = [...out].sort((a, b) =>
    by === 'name'
      ? a.name.localeCompare(b.name)
      : by === 'newest'
        ? b.order - a.order
        : a.category.localeCompare(b.category) || a.order - b.order,
  );
  return out;
}
