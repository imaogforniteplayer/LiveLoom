import type { ElementKind, OverlayElement } from './schema.ts';

type Style = OverlayElement['style'];
export interface Design {
  id: string;
  name: string;
  /** Style fields a design sets when it is picked, so it looks right at once. Everything stays editable. */
  style?: Partial<Style>;
}
const d = (id: string, name: string, style?: Partial<Style>): Design => ({
  id,
  name,
  ...(style ? { style } : {}),
});

const STAT = [
  d('stack', 'Stacked'),
  d('inline', 'Side by side'),
  d('badge', 'Badge'),
  d('big', 'Huge number'),
  d('split', 'Two-tone'),
];
const TIME = [d('stack', 'Stacked'), d('boxes', 'Clock boxes'), d('inline', 'Side by side')];
const PROGRESS = [d('bar', 'Bar'), d('segments', 'Segments'), d('slim', 'Slim line'), d('pill', 'Pill')];
const ROWS = [d('cards', 'Cards'), d('plain', 'Plain list'), d('compact', 'Compact'), d('chips', 'Chips')];

/**
 * Every piece has at least two designs. The first one is what the piece looked like before designs existed,
 * and what a piece with no design chosen uses. A design is a different layout, not only different colours.
 */
export const DESIGNS: Record<ElementKind, Design[]> = {
  text: [
    d('plain', 'Plain'),
    d('outline', 'Outlined'),
    d('gradient', 'Gradient text'),
    d('retro', 'Retro shadow'),
  ],
  shape: [
    d('box', 'Box'),
    d('circle', 'Circle'),
    d('stripes', 'Stripes'),
    d('glass', 'Frosted glass', { backdropBlur: 14, background: '#ffffff1f', borderColor: '#ffffff55' }),
  ],
  image: [d('plain', 'Plain'), d('framed', 'Framed'), d('circle', 'Circle'), d('polaroid', 'Photo print')],
  video: [d('plain', 'Plain'), d('framed', 'Framed'), d('circle', 'Circle')],
  counter: STAT,
  goal: PROGRESS,
  recent: [d('stack', 'Stacked'), d('inline', 'Side by side'), d('badge', 'Badge'), d('split', 'Two-tone')],
  leaderboard: [d('plain', 'Plain list'), d('bars', 'Bars'), d('cards', 'Cards'), d('compact', 'Compact')],
  chat: [d('lines', 'Lines'), d('bubbles', 'Bubbles'), d('cards', 'Cards'), d('minimal', 'Minimal')],
  ticker: [d('scroll', 'Scrolling'), d('rotate', 'One at a time'), d('chips', 'Scrolling chips')],
  alert: [d('card', 'Card'), d('banner', 'Banner'), d('burst', 'Burst')],
  countdown: TIME,
  subathon: TIME,
  likeathon: PROGRESS,
  wheel: [d('classic', 'Classic'), d('lights', 'Bulb rim'), d('flat', 'Flat')],
  giftfeed: [d('cards', 'Cards'), d('plain', 'Plain list'), d('compact', 'Compact')],
  giftcounter: STAT,
  viewers: STAT,
  coinjar: [d('jar', 'Glass jar'), d('vial', 'Tall vial')],
  fireworks: [d('fireworks', 'Fireworks'), d('confetti', 'Confetti'), d('sparkles', 'Sparkles')],
  frame: [d('rounded', 'Rounded ring'), d('corners', 'Corner brackets'), d('double', 'Double line')],
  emojirain: [d('rain', 'Rain'), d('float', 'Floating up'), d('burst', 'Burst')],
  topgift: STAT,
  topstreak: STAT,
  podium: [d('podium', 'Podium'), d('bars', 'Bars'), d('orbs', 'Orbs')],
  ring: [d('ring', 'Ring'), d('arc', 'Half dial'), d('donut', 'Thick donut')],
  battle: [d('bar', 'Tug bar'), d('versus', 'Versus'), d('tug', 'Marker line')],
  auction: [d('list', 'List'), d('spotlight', 'Leader spotlight')],
  throne: [d('crown', 'Crown card'), d('banner', 'Banner'), d('plain', 'Name only')],
  poll: [d('bars', 'Bars'), d('columns', 'Columns'), d('pills', 'Pills')],
  bossbar: [d('bar', 'Bar'), d('segments', 'Segments'), d('slim', 'Slim line')],
  socials: [d('list', 'List'), d('chips', 'Chips'), d('inline', 'One line')],
  lastlist: ROWS,
  eventlog: [d('cards', 'Cards'), d('plain', 'Plain list'), d('compact', 'Compact')],
  stopwatch: TIME,
  clock: TIME,
  metrics: [d('grid', 'Tiles'), d('list', 'List'), d('strip', 'One line')],
  hype: [d('bar', 'Bar'), d('gauge', 'Half dial'), d('segments', 'Segments')],
  quiz: [d('bars', 'Bars'), d('cards', 'Answer cards')],
  plinko: [d('classic', 'Classic'), d('dense', 'Dense pegs')],
  giveaway: [d('card', 'Card'), d('banner', 'Banner'), d('ticket', 'Ticket')],
  scene: [d('center', 'Centered'), d('left', 'Left aligned'), d('split', 'Split')],
  nowplaying: [d('card', 'Card'), d('slim', 'Slim line'), d('vinyl', 'Spinning disc')],
  scoreboard: [d('list', 'List'), d('tiles', 'Tiles'), d('versus', 'Versus')],
  spotlight: [d('card', 'Card'), d('banner', 'Banner'), d('burst', 'Burst')],
  itemshop: [d('grid', 'Tile grid'), d('list', 'List'), d('featured', 'Featured offer')],
  friendreq: [d('list', 'List'), d('cards', 'Cards'), d('toast', 'Pop-up')],
  giftqueue: [d('list', 'List'), d('cards', 'Cards'), d('toast', 'Pop-up')],
  vbucks: [d('pill', 'Pill'), d('card', 'Card'), d('big', 'Big number')],
  giftanim: [
    d('box', 'Gift box'),
    d('banner', 'Banner', {
      background: '#7a1410',
      borderWidth: 2,
      radius: 12,
      gradient: { from: '#e0481c', to: '#5a0a10', angle: 160 },
    }),
  ],
  recentgifts: [d('list', 'List'), d('cards', 'Cards'), d('strip', 'Picture strip')],
  viewerpick: [
    d('spotlight', 'Spotlight'),
    d('banner', 'Banner', {
      background: '#7a1410',
      borderWidth: 2,
      radius: 12,
      gradient: { from: '#e0481c', to: '#5a0a10', angle: 160 },
    }),
  ],
};

/** The design in use: the chosen one if it exists for this piece, otherwise the first (the original look). */
export const designId = (kind: ElementKind, chosen: string | undefined) =>
  (DESIGNS[kind].find((x) => x.id === chosen) ?? DESIGNS[kind][0]!).id;

/** Picks a design: records it and applies the style it comes with. */
export function applyDesign(el: OverlayElement, id: string): OverlayElement {
  const found = DESIGNS[el.kind].find((x) => x.id === id);
  if (!found) return el;
  return { ...el, props: { ...el.props, design: id }, style: { ...el.style, ...(found.style ?? {}) } };
}
