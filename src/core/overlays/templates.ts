import type { ElementKind, Overlay, OverlayElement } from './schema.ts';

export const WIDGETS: Record<ElementKind, { label: string; w: number; h: number; text: string }> = {
  text: { label: 'Text', w: 600, h: 100, text: 'Your text' },
  shape: { label: 'Shape', w: 400, h: 240, text: '' },
  image: { label: 'Image / GIF', w: 400, h: 300, text: '' },
  video: { label: 'Video loop', w: 640, h: 360, text: '' },
  counter: { label: 'Counter', w: 320, h: 150, text: 'Followers' },
  goal: { label: 'Goal bar', w: 640, h: 120, text: 'Follower goal' },
  recent: { label: 'Recent viewer', w: 520, h: 100, text: 'Latest follower' },
  leaderboard: { label: 'Top gifters', w: 420, h: 340, text: 'Top gifters' },
  chat: { label: 'Chat feed', w: 520, h: 600, text: '' },
  ticker: { label: 'Event ticker', w: 1200, h: 70, text: 'Welcome to the stream' },
  alert: { label: 'Alert box', w: 700, h: 300, text: '' },
  countdown: { label: 'Countdown', w: 460, h: 190, text: 'Starting in' },
  subathon: { label: 'Subathon timer', w: 460, h: 190, text: 'Subathon' },
  likeathon: { label: 'Likeathon', w: 640, h: 120, text: 'Likeathon' },
  wheel: { label: 'Spin wheel', w: 600, h: 600, text: '' },
  giftfeed: { label: 'Gift feed', w: 520, h: 420, text: 'Gifts' },
  giftcounter: { label: 'Gift counter', w: 380, h: 170, text: 'Gifts received' },
  viewers: { label: 'Viewer count', w: 320, h: 110, text: 'Watching' },
  coinjar: { label: 'Coin jar', w: 380, h: 480, text: 'Coin jar' },
  fireworks: { label: 'Fireworks', w: 900, h: 640, text: '' },
  frame: { label: 'Camera frame', w: 640, h: 360, text: '' },
};

export function createElement(
  kind: ElementKind,
  id: string,
  canvas: { width: number; height: number },
): OverlayElement {
  const meta = WIDGETS[kind];
  const w = Math.min(meta.w, canvas.width),
    h = Math.min(meta.h, canvas.height);
  const bare =
    kind === 'text' ||
    kind === 'image' ||
    kind === 'video' ||
    kind === 'wheel' ||
    kind === 'fireworks' ||
    kind === 'frame';
  return {
    id,
    kind,
    name: meta.label,
    x: Math.round((canvas.width - w) / 2),
    y: Math.round((canvas.height - h) / 2),
    w,
    h,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    style: {
      color: '#ffffff',
      background: bare ? 'transparent' : kind === 'alert' ? '#15131fee' : '#15131fd9',
      borderColor: '#8b5cf6',
      borderWidth: kind === 'frame' ? 10 : kind === 'alert' ? 3 : bare ? 0 : 2,
      radius: 18,
      fontFamily: 'System',
      fontSize:
        kind === 'chat' || kind === 'leaderboard' ? 26 : kind === 'giftfeed' ? 24 : kind === 'text' ? 64 : 34,
      animation: kind === 'alert' ? 'pop' : 'none',
      ...(bare ? {} : { glow: '#8b5cf666', glowBlur: 22 }),
      ...(kind === 'frame' ? { gradient: { from: '#8b5cf6', to: '#22d3ee', angle: 135 } } : {}),
    },
    props: {
      text: meta.text,
      src: '',
      metric: 'follows',
      counterKey: 'wins',
      recent: 'follow',
      target: 100,
      seconds: 300,
      limit: kind === 'chat' ? 8 : 5,
      source: 'demo',
    },
  };
}

export const TEMPLATES = [
  { id: 'blank', name: 'Blank canvas', width: 1920, height: 1080 },
  { id: 'alerts', name: 'Alerts and goal', width: 1920, height: 1080 },
  { id: 'chatting', name: 'Chat and supporters', width: 1920, height: 1080 },
  { id: 'vertical', name: 'Vertical LIVE', width: 1080, height: 1920 },
  { id: 'starting', name: 'Starting soon', width: 1920, height: 1080 },
  { id: 'square', name: 'Square games', width: 1080, height: 1080 },
  { id: 'gifts', name: 'Gifts and fireworks', width: 1920, height: 1080 },
  { id: 'supporters', name: 'Top supporters', width: 1920, height: 1080 },
  { id: 'camera', name: 'Camera frame and counters', width: 1920, height: 1080 },
] as const;
export type TemplateId = (typeof TEMPLATES)[number]['id'];

type Spec = [
  ElementKind,
  number,
  number,
  Partial<OverlayElement['props']>?,
  Partial<OverlayElement['style']>?,
  [number, number]?,
];
const LAYOUTS: Record<TemplateId, Spec[]> = {
  blank: [],
  alerts: [
    ['alert', 610, 90],
    ['goal', 40, 920],
    ['recent', 1360, 940],
  ],
  chatting: [
    ['chat', 40, 440],
    ['leaderboard', 1460, 40],
    ['ticker', 600, 970],
  ],
  vertical: [
    ['alert', 190, 260],
    ['goal', 220, 90],
    ['chat', 40, 1180],
    ['counter', 720, 1600, { metric: 'likes', text: 'Likes' }],
  ],
  starting: [
    ['text', 460, 300, { text: 'Starting soon' }, { fontSize: 110, fontFamily: 'Display' }, [1000, 160]],
    ['countdown', 730, 500],
  ],
  square: [
    ['wheel', 240, 160],
    ['likeathon', 220, 900],
  ],
  gifts: [
    ['fireworks', 510, 120, { metric: 'gifts' }, undefined, [900, 640]],
    ['giftfeed', 40, 560, { limit: 6 }, undefined, [560, 480]],
    ['giftcounter', 1480, 60, { unit: '' }],
    ['coinjar', 1480, 560, { target: 500, unit: '' }],
  ],
  supporters: [
    ['leaderboard', 60, 80, { text: 'Top gifters', board: 'gifters', limit: 5 }, undefined, [480, 420]],
    ['leaderboard', 580, 80, { text: 'Top likers', board: 'likers', limit: 5 }, undefined, [480, 420]],
    ['recent', 60, 540, { text: 'Latest follower', recent: 'follow' }],
    ['recent', 60, 680, { text: 'Latest share', recent: 'share' }],
    ['recent', 60, 820, { text: 'Latest gifter', recent: 'gift' }],
  ],
  camera: [
    ['frame', 60, 60],
    ['viewers', 60, 450],
    ['goal', 60, 600, { metric: 'likes', text: 'Like goal', target: 1000 }, undefined, [640, 120]],
    ['goal', 60, 750, { metric: 'follows', text: 'Follow goal', target: 100 }, undefined, [640, 120]],
    ['goal', 60, 900, { metric: 'shares', text: 'Share goal', target: 50 }, undefined, [640, 120]],
  ],
};

export function fromTemplate(templateId: TemplateId, id: string, now: number): Overlay {
  const t = TEMPLATES.find((x) => x.id === templateId)!;
  const elements = LAYOUTS[templateId].map(([kind, x, y, props, style, size], i) => {
    const e = createElement(kind, `${id}-el${i}`, t);
    return {
      ...e,
      x,
      y,
      w: size?.[0] ?? e.w,
      h: size?.[1] ?? e.h,
      props: { ...e.props, ...props },
      style: { ...e.style, ...style },
    };
  });
  return {
    id,
    name: t.name,
    width: t.width,
    height: t.height,
    background: templateId === 'starting' ? '#15131f' : 'transparent',
    elements,
    updatedAt: now,
  };
}
