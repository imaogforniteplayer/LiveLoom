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
  emojirain: { label: 'Emoji rain', w: 700, h: 900, text: '❤️🎁⭐' },
  topgift: { label: 'Top gift', w: 520, h: 130, text: 'Biggest gift' },
  topstreak: { label: 'Top streak', w: 520, h: 130, text: 'Biggest combo' },
  podium: { label: 'Top 3 podium', w: 520, h: 380, text: 'Top supporters' },
  ring: { label: 'Goal ring', w: 300, h: 300, text: 'Like goal' },
  battle: { label: 'Team battle', w: 860, h: 170, text: 'vs' },
  auction: { label: 'Gift auction', w: 460, h: 250, text: 'Gift auction' },
  throne: { label: 'King of the throne', w: 420, h: 220, text: 'King of the throne' },
  poll: { label: 'Chat poll', w: 520, h: 330, text: 'Vote in chat' },
  bossbar: { label: 'Boss HP bar', w: 760, h: 130, text: 'The Boss' },
  socials: { label: 'Socials card', w: 440, h: 230, text: 'Find me' },
  lastlist: { label: 'Latest list', w: 420, h: 330, text: 'Latest followers' },
  eventlog: { label: 'Event log', w: 560, h: 420, text: 'Activity' },
  stopwatch: { label: 'Stream timer', w: 460, h: 190, text: 'Live for' },
  clock: { label: 'Clock', w: 460, h: 190, text: 'Local time' },
  metrics: { label: 'Stream stats', w: 620, h: 280, text: 'Stream stats' },
  hype: { label: 'Hype meter', w: 640, h: 120, text: 'Hype' },
  quiz: { label: 'Chat quiz', w: 560, h: 380, text: 'Which city is the capital of France?' },
  plinko: { label: 'Plinko', w: 420, h: 560, text: 'Plinko' },
  giveaway: { label: 'Giveaway', w: 520, h: 190, text: 'Giveaway' },
  scene: { label: 'Scene card', w: 900, h: 300, text: 'Starting soon' },
  nowplaying: { label: 'Now playing', w: 560, h: 130, text: 'Now playing' },
  scoreboard: { label: 'Scoreboard', w: 440, h: 300, text: 'Scoreboard' },
  spotlight: { label: 'New viewer spotlight', w: 560, h: 190, text: 'New follower' },
  itemshop: { label: 'Item shop', w: 900, h: 640, text: 'Item Shop' },
  friendreq: { label: 'Friend requests to send', w: 420, h: 380, text: 'Friend requests' },
  giftqueue: { label: 'Gift queue', w: 420, h: 380, text: 'Gift queue' },
  vbucks: { label: 'V-Bucks balance', w: 520, h: 130, text: 'V-Bucks' },
  giftanim: { label: 'Gift animation', w: 900, h: 640, text: 'Simulated gift' },
  recentgifts: { label: 'Recent gifts', w: 460, h: 380, text: 'Recent gifts' },
  viewerpick: { label: 'Viewer selection', w: 800, h: 300, text: 'Viewer pick' },
};

const DEFAULT_LINES: Partial<Record<ElementKind, string>> = {
  poll: 'Pizza | 1\nTacos | 2\nSushi | 3',
  battle: 'Red team | !red\nBlue team | !blue',
  socials: 'TikTok | @yourname\nTwitch | yourname\nYouTube | @yourname',
  quiz: 'Paris | 1\nRome | 2\nMadrid | 3',
  scoreboard: 'Wins | wins\nLosses | losses',
  nowplaying: 'Song title | Artist',
  scene: 'We begin in a few minutes\nThanks for waiting',
};

const FONT_SIZE: Partial<Record<ElementKind, number>> = {
  chat: 26,
  leaderboard: 26,
  giftfeed: 24,
  text: 64,
  poll: 26,
  podium: 26,
  socials: 28,
  auction: 28,
  topgift: 30,
  topstreak: 30,
  throne: 40,
  emojirain: 56,
  quiz: 26,
  eventlog: 24,
  lastlist: 28,
  metrics: 26,
  scene: 40,
  nowplaying: 32,
  scoreboard: 30,
  hype: 30,
  giveaway: 34,
  spotlight: 40,
  plinko: 28,
  itemshop: 28,
  friendreq: 26,
  giftqueue: 26,
  vbucks: 34,
  giftanim: 34,
  recentgifts: 26,
  viewerpick: 40,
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
    kind === 'frame' ||
    kind === 'emojirain' ||
    kind === 'scene' ||
    kind === 'plinko' ||
    kind === 'giftanim' ||
    kind === 'viewerpick';
  const shopLook =
    kind === 'itemshop' ||
    kind === 'friendreq' ||
    kind === 'giftqueue' ||
    kind === 'vbucks' ||
    kind === 'recentgifts';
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
      background: bare ? 'transparent' : kind === 'alert' ? '#15131fee' : shopLook ? '#7a1410' : '#15131fd9',
      borderColor: shopLook ? '#ffb02e' : '#8b5cf6',
      borderWidth: kind === 'frame' ? 10 : kind === 'alert' ? 3 : bare ? 0 : 2,
      radius: 18,
      fontFamily: 'System',
      fontSize: FONT_SIZE[kind] ?? 34,
      animation: kind === 'alert' ? 'pop' : 'none',
      ...(bare ? {} : { glow: shopLook ? '#ff7a2a55' : '#8b5cf666', glowBlur: 22 }),
      ...(shopLook ? { gradient: { from: '#e0481c', to: '#5a0a10', angle: 160 }, radius: 10 } : {}),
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
      ...(DEFAULT_LINES[kind] ? { lines: DEFAULT_LINES[kind] } : {}),
      ...(kind === 'emojirain' ? { metric: 'likes' as const } : {}),
      ...(kind === 'ring' ? { metric: 'likes' as const, target: 1000 } : {}),
      ...(kind === 'bossbar' ? { metric: 'likes' as const, target: 500 } : {}),
      ...(kind === 'battle' ? { board: 'gifters' as const } : {}),
      ...(kind === 'podium' || kind === 'throne' ? { board: 'gifters' as const } : {}),
      ...(kind === 'auction' ? { seconds: 120 } : {}),
      ...(kind === 'quiz' ? { seconds: 45, unit: '1' } : {}),
      ...(kind === 'spotlight' ? { seconds: 8, recent: 'follow' as const } : {}),
      ...(kind === 'lastlist' ? { recent: 'follow' as const, limit: 6 } : {}),
      ...(kind === 'eventlog' ? { limit: 8 } : {}),
      ...(kind === 'plinko' ? { metric: 'gifts' as const } : {}),
      ...(kind === 'itemshop' ? { limit: 7 } : {}),
      ...(kind === 'friendreq' || kind === 'giftqueue' ? { limit: 6 } : {}),
      ...(kind === 'recentgifts' ? { limit: 5 } : {}),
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
  { id: 'arcade', name: 'Boss fight, battle and poll', width: 1920, height: 1080 },
  { id: 'engage', name: 'Throne, auction and gift stars', width: 1920, height: 1080 },
  { id: 'stats', name: 'Stream stats and activity', width: 1920, height: 1080 },
  { id: 'games', name: 'Quiz, plinko and giveaway', width: 1920, height: 1080 },
  { id: 'shop', name: 'Gifting simulator: all overlays together', width: 1920, height: 1080 },
  { id: 'sim-shop', name: 'Gifting simulator: item shop', width: 1920, height: 1080 },
  { id: 'sim-balance', name: 'Gifting simulator: V-Bucks balance', width: 1920, height: 1080 },
  { id: 'sim-gift', name: 'Gifting simulator: gift animation', width: 1920, height: 1080 },
  { id: 'sim-friends', name: 'Gifting simulator: friend requests', width: 1920, height: 1080 },
  { id: 'sim-recent', name: 'Gifting simulator: recent gifts', width: 1920, height: 1080 },
  { id: 'sim-pick', name: 'Gifting simulator: viewer selection', width: 1920, height: 1080 },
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
  arcade: [
    ['bossbar', 560, 40],
    ['battle', 530, 190],
    ['poll', 60, 420],
    ['ring', 1560, 60, { metric: 'likes', text: 'Like goal', target: 1000 }],
    ['ring', 1560, 400, { metric: 'follows', text: 'Follow goal', target: 100 }],
  ],
  engage: [
    ['emojirain', 1180, 60, { metric: 'likes', text: '❤️✨' }],
    ['throne', 60, 60],
    ['auction', 60, 320],
    ['topgift', 60, 610],
    ['topstreak', 60, 770],
    ['podium', 1380, 560],
    ['socials', 640, 800],
  ],
  stats: [
    ['metrics', 40, 40],
    ['stopwatch', 40, 350],
    ['hype', 40, 570],
    ['eventlog', 1340, 40],
    ['lastlist', 1340, 500, { recent: 'follow', text: 'Latest followers' }],
    ['lastlist', 920, 500, { recent: 'gift', text: 'Latest gifters' }],
    ['spotlight', 680, 60],
    ['nowplaying', 40, 900],
  ],
  games: [
    ['quiz', 40, 40],
    ['plinko', 660, 40],
    ['giveaway', 1180, 40],
    ['scoreboard', 1180, 280],
    ['scene', 480, 800, { text: 'Be right back' }],
  ],
  shop: [
    ['itemshop', 40, 40, { limit: 7 }, { fontSize: 30 }, [1180, 780]],
    ['vbucks', 1260, 40, undefined, undefined, [560, 130]],
    ['friendreq', 1260, 200, undefined, undefined, [560, 380]],
    ['recentgifts', 1260, 600, undefined, undefined, [560, 380]],
    ['viewerpick', 40, 860, undefined, undefined, [1180, 190]],
    ['giftanim', 560, 150, undefined, undefined, [800, 640]],
  ],
  'sim-shop': [['itemshop', 160, 100, { limit: 7 }, { fontSize: 36 }, [1600, 880]]],
  'sim-balance': [['vbucks', 40, 40, undefined, undefined, [520, 130]]],
  'sim-gift': [['giftanim', 460, 220, undefined, undefined, [1000, 700]]],
  'sim-friends': [['friendreq', 40, 40, undefined, undefined, [460, 420]]],
  'sim-recent': [['recentgifts', 40, 40, undefined, undefined, [460, 420]]],
  'sim-pick': [['viewerpick', 460, 380, undefined, undefined, [1000, 320]]],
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
