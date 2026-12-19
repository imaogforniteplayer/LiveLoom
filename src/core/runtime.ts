import { z } from 'zod';
import { EventEngine } from './events/engine.ts';
import type { UniversalEvent } from './events/schema.ts';
import { AutomationEngine, type Execution } from './automations/engine.ts';
import { ruleListSchema, type Action, type Rule } from './automations/schema.ts';
import { spin, wheelSchema, type RandomInt, type Spin, type Wheel } from './games/wheel.ts';
import { draw, enter, newGiveaway, type Giveaway } from './games/giveaway.ts';
import {
  addTime,
  newLikeathon,
  newSubathon,
  onEvent,
  onLikes,
  pause,
  reset,
  start,
  type Likeathon,
  type Subathon,
} from './games/timers.ts';
import {
  acceptAll,
  acceptOutgoing,
  acceptRequest,
  addDemoProfiles,
  addOutgoing,
  blockUser,
  buyItem,
  cancelOutgoing,
  changeBalance,
  editProfile,
  pickViewer,
  PRESENCE,
  testEvent,
  unblockUser,
  declineRequest,
  dropQueued,
  fulfilQueued,
  giveGift,
  newShop,
  normalizeShop,
  noteSupporter,
  QUEUE_FOR,
  setSupporter,
  onShopComment,
  removeFriend,
  shopItemsSchema,
  MAX_BALANCE,
  type Shop,
} from './games/shop.ts';
import { PointsLedger, type PointsTx } from './games/points.ts';
import { dropSchema, newDrop, rollReward, type Drop } from './games/drop.ts';
import {
  applyEvent as applyChallenge,
  challengeInputSchema,
  createChallenge,
  expire,
  type Challenge,
} from './games/challenges.ts';
import {
  defaultRewards,
  redeem,
  refund,
  rewardListSchema,
  type RedeemResult,
  type Redemption,
  type Reward,
} from './games/rewards.ts';
import { addToDay, archive, emptyHistory, type History } from './history.ts';
import { sanitizeChat } from './chat/outgoing.ts';
import { defaultModeration, moderateEvent, moderationSchema, type Moderation } from './moderation.ts';
import { CommandBot, commandListSchema, type Command, type Reply } from './chat/commands.ts';
import { applyEvent, emptyStats, type Stats } from './stats.ts';

export type Effect =
  | {
      kind: 'alert';
      id: string;
      title: string;
      message: string;
      durationSec: number;
      imageUrl?: string;
      source: 'demo' | 'live';
    }
  | { kind: 'sound'; preset: 'chime' | 'pop' | 'fanfare' }
  | { kind: 'tts'; text: string; source: 'demo' | 'live' }
  | { kind: 'wheel'; spin: Spin }
  /** Something to send outside LIVELOOM. Only ever produced for live events. */
  | { kind: 'outbound'; action: Action; platform: string; event: OutboundEvent }
  | { kind: 'chat'; text: string; platform: string };

/** The small, fixed set of fields a webhook receives. Nothing else about the event is shared. */
export interface OutboundEvent {
  id: string;
  type: string;
  platform: string;
  user?: string;
  message?: string;
  rule?: string;
  at: string;
}

/** Everything that survives a restart. */
export interface Saved {
  rules: Rule[];
  wheel: Wheel;
  commands: Command[];
  giveaway: Giveaway;
  shop: Shop;
  subathon: Subathon;
  likeathon: Likeathon;
  points: PointsTx[];
  balances: ReturnType<PointsLedger['entries']>;
  drop: Drop;
  challenges: Challenge[];
  rewards: Reward[];
  redemptions: Redemption[];
  history: History;
  moderation: Moderation;
}

export const defaultSaved = (): Saved => ({
  rules: [
    {
      id: 'welcome-follow',
      name: 'Thank new followers',
      enabled: true,
      priority: 50,
      triggers: [{ type: 'event', event: 'follow' }],
      conditions: [],
      actions: [
        { type: 'alert', title: 'New follower', message: 'Welcome, {user}!', durationSec: 5 },
        { type: 'sound', preset: 'chime' },
      ],
      cooldownSec: 2,
      userCooldownSec: 60,
    },
    {
      id: 'gift-alert',
      name: 'Celebrate gifts',
      enabled: true,
      priority: 60,
      triggers: [{ type: 'gift' }],
      conditions: [],
      actions: [
        { type: 'alert', title: '{user} sent a gift', message: '{count} x {gift}', durationSec: 6 },
        { type: 'sound', preset: 'fanfare' },
      ],
      cooldownSec: 0,
      userCooldownSec: 0,
    },
    {
      id: 'spin-command',
      name: '!spin spins the wheel',
      enabled: true,
      priority: 40,
      triggers: [{ type: 'chat_command', command: '!spin' }],
      conditions: [],
      actions: [{ type: 'spin_wheel' }],
      cooldownSec: 15,
      userCooldownSec: 60,
    },
  ],
  wheel: {
    segments: [
      { label: 'Song request', weight: 3, color: '#7c3aed' },
      { label: 'Ask anything', weight: 3, color: '#2563eb' },
      { label: 'Mini challenge', weight: 2, color: '#0891b2' },
      { label: 'Shout-out', weight: 3, color: '#4f46e5' },
      { label: 'Jackpot', weight: 1, color: '#c026d3' },
    ],
  },
  commands: [
    {
      command: '!discord',
      response: 'Add your community link here, {user}.',
      cooldownSec: 20,
      enabled: true,
    },
  ],
  giveaway: newGiveaway(),
  shop: newShop(),
  subathon: newSubathon(),
  likeathon: newLikeathon(),
  points: [],
  balances: [],
  drop: newDrop(),
  challenges: [],
  rewards: defaultRewards(),
  redemptions: [],
  history: emptyHistory(),
  moderation: defaultModeration(),
});

export const gameActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('wheel.spin') }),
  z.object({ type: z.literal('wheel.set'), wheel: wheelSchema }),
  z.object({
    type: z.literal('giveaway.open'),
    keyword: z.string().trim().min(1).max(30),
    maxPerUser: z.number().int().min(1).max(100),
    source: z.enum(['demo', 'live']),
  }),
  z.object({ type: z.literal('giveaway.close') }),
  z.object({ type: z.literal('giveaway.draw') }),
  z.object({ type: z.literal('giveaway.clear') }),
  z.object({
    type: z.literal('shop.config'),
    currency: z.string().trim().min(1).max(20),
    open: z.boolean(),
    source: z.enum(['demo', 'live']),
    autoAccept: z.boolean(),
    maxGiftsPerFriend: z.number().int().min(1).max(50),
    autoFeed: z.boolean(),
    queueFor: z.enum(QUEUE_FOR).optional(),
    jump: z.number().int().min(0).max(10).optional(),
    startBalance: z.number().int().min(0).max(MAX_BALANCE).optional(),
    allowNegative: z.boolean().optional(),
    showBalance: z.boolean().optional(),
    animateBalance: z.boolean().optional(),
    sections: z.array(z.string().trim().max(30)).max(40).optional(),
    giftSeconds: z.number().int().min(3).max(30).optional(),
    giftMessage: z.string().trim().max(80).optional(),
    giftSound: z.boolean().optional(),
    showDeduction: z.boolean().optional(),
    showRecipient: z.boolean().optional(),
    pickMessage: z.string().trim().max(80).optional(),
    everyMin: z.number().int().min(5).max(180).optional(),
  }),
  z.object({
    type: z.literal('shop.supporter'),
    key: z.string().min(1).max(200),
    level: z.enum(['none', 'follower', 'subscriber']),
  }),
  z.object({
    type: z.literal('shop.balance'),
    mode: z.enum(['add', 'remove', 'set', 'reset']),
    amount: z.number().int().min(0).max(MAX_BALANCE).default(0),
  }),
  z.object({
    type: z.literal('shop.items'),
    items: shopItemsSchema,
    fromFeed: z.boolean().optional(),
    resetAt: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal('shop.buy'), name: z.string().min(1).max(60) }),
  z.object({ type: z.literal('shop.accept'), key: z.string().min(1).max(200) }),
  z.object({ type: z.literal('shop.decline'), key: z.string().min(1).max(200) }),
  z.object({ type: z.literal('shop.acceptAll') }),
  z.object({ type: z.literal('shop.unfriend'), key: z.string().min(1).max(200) }),
  z.object({ type: z.literal('shop.add'), name: z.string().min(1).max(60) }),
  z.object({ type: z.literal('shop.outAccept'), key: z.string().min(1).max(200) }),
  z.object({ type: z.literal('shop.outCancel'), key: z.string().min(1).max(200) }),
  z.object({
    type: z.literal('shop.profile'),
    key: z.string().min(1).max(200),
    epic: z.string().max(60).optional(),
    status: z.enum(PRESENCE as [string, ...string[]]).optional(),
    avatar: z.string().max(400).optional(),
  }),
  z.object({ type: z.literal('shop.block'), key: z.string().min(1).max(200) }),
  z.object({ type: z.literal('shop.unblock'), key: z.string().min(1).max(200) }),
  z.object({ type: z.literal('shop.demo') }),
  z.object({ type: z.literal('shop.pick') }),
  z.object({ type: z.literal('shop.test'), kind: z.enum(['gift', 'purchase']) }),
  z.object({
    type: z.literal('shop.gift'),
    key: z.string().min(1).max(200),
    name: z.string().min(1).max(60),
  }),
  z.object({ type: z.literal('shop.fulfil'), id: z.string().min(1).max(300) }),
  z.object({ type: z.literal('shop.unqueue'), id: z.string().min(1).max(300) }),
  z.object({ type: z.literal('shop.clear') }),
  z.object({ type: z.literal('subathon.start') }),
  z.object({ type: z.literal('subathon.pause') }),
  z.object({ type: z.literal('subathon.reset') }),
  z.object({
    type: z.literal('subathon.config'),
    startMin: z.number().min(1).max(1440),
    maxMin: z.number().min(1).max(10080),
    secondsPer: z.object({
      follow: z.number().int().min(0).max(3600),
      subscription: z.number().int().min(0).max(3600),
      gift: z.number().int().min(0).max(3600),
    }),
  }),
  z.object({ type: z.literal('drop.open'), drop: dropSchema.omit({ open: true, recent: true }) }),
  z.object({ type: z.literal('drop.close') }),
  z.object({ type: z.literal('drop.clear') }),
  z.object({ type: z.literal('challenge.create'), challenge: challengeInputSchema }),
  z.object({ type: z.literal('challenge.remove'), id: z.string().min(1).max(60) }),
  z.object({ type: z.literal('rewards.set'), rewards: rewardListSchema }),
  z.object({ type: z.literal('redemption.done'), id: z.string().min(1).max(60) }),
  z.object({ type: z.literal('redemption.refund'), id: z.string().min(1).max(60) }),
  z.object({ type: z.literal('moderation.set'), moderation: moderationSchema }),
  z.object({ type: z.literal('likeathon.reset') }),
  z.object({
    type: z.literal('likeathon.milestones'),
    milestones: z
      .array(z.object({ at: z.number().int().min(1).max(1_000_000_000), reward: z.string().min(1).max(80) }))
      .min(1)
      .max(20),
  }),
]);

/** Wires every feature to the one event engine. Contains no I/O. */
export class Runtime {
  readonly events = new EventEngine();
  readonly automations: AutomationEngine;
  readonly points: PointsLedger;
  readonly bot: CommandBot;
  stats: Stats = emptyStats();
  counters: { demo: Record<string, number>; live: Record<string, number> } = {
    demo: Object.create(null),
    live: Object.create(null),
  };
  replies: Reply[] = [];
  lastSpin: Spin | null = null;
  state: Pick<
    Saved,
    | 'wheel'
    | 'giveaway'
    | 'shop'
    | 'subathon'
    | 'likeathon'
    | 'drop'
    | 'challenges'
    | 'rewards'
    | 'redemptions'
    | 'history'
    | 'moderation'
  >;
  /** How many words or links were hidden since the app started. */
  hiddenCount = 0;
  private effectListeners: ((e: Effect) => void)[] = [];
  private effectSeq = 0;
  private idSeq = 0;
  private dropLast = new Map<string, number>();

  constructor(
    saved: Saved,
    private readonly randomInt: RandomInt,
    private readonly clock: () => number = Date.now,
  ) {
    this.automations = new AutomationEngine(saved.rules);
    this.points = new PointsLedger(saved.points, saved.balances);
    this.bot = new CommandBot(commandListSchema.parse(saved.commands));
    this.state = {
      wheel: saved.wheel,
      giveaway: saved.giveaway,
      shop: normalizeShop(saved.shop),
      subathon: saved.subathon,
      likeathon: saved.likeathon,
      drop: saved.drop,
      challenges: saved.challenges,
      rewards: saved.rewards,
      redemptions: saved.redemptions,
      history: saved.history,
      moderation: saved.moderation ?? defaultModeration(),
    };
    this.events.setFilter((e) => {
      const r = moderateEvent(e, this.state.moderation);
      this.hiddenCount += r.hidden;
      return r.event;
    });
    this.events.subscribe((e) => applyEvent(this.stats, e));
    this.events.subscribe((e) => {
      this.state.history = addToDay(this.state.history, e);
    });
    this.events.subscribe((e) => this.points.onEvent(e, this.clock()));
    this.events.subscribe((e) => {
      this.state.giveaway = enter(this.state.giveaway, e);
    });
    this.events.subscribe((e) => {
      this.state.shop = noteSupporter(this.state.shop, e);
    });
    this.events.subscribe((e) => {
      const r = onShopComment(this.state.shop, e, this.clock());
      this.state.shop = r.shop;
      if (r.reply)
        this.reply({
          at: this.clock(),
          command: r.reply.command,
          user: e.user?.name ?? '',
          platform: e.platform,
          source: e.source,
          text: r.reply.text,
        });
    });
    this.events.subscribe((e) => {
      this.state.subathon = onEvent(this.state.subathon, e, this.clock());
    });
    this.events.subscribe((e) => {
      this.state.likeathon = onLikes(this.state.likeathon, e);
    });
    this.events.subscribe((e) => this.playDrop(e));
    this.events.subscribe((e) => this.playChallenges(e));
    this.events.subscribe((e) => this.viewerCommands(e));
    this.events.subscribe((e) => {
      const reply = this.bot.handle(e, this.clock());
      if (reply) this.reply(reply);
    });
    this.events.subscribe((e) =>
      this.automations.process(e, this.clock()).forEach((x) => this.perform(x, e)),
    );
  }

  onEffect(listener: (e: Effect) => void) {
    this.effectListeners.push(listener);
  }
  tick() {
    this.automations.tick(this.clock()).forEach((x) => this.perform(x));
    this.state.challenges = expire(this.state.challenges, this.clock());
  }
  setRules(rules: unknown) {
    return this.automations.setRules(ruleListSchema.parse(rules));
  }
  setCommands(commands: unknown) {
    this.bot.commands = commandListSchema.parse(commands);
  }

  testRule(id: string, sample: UniversalEvent) {
    const x = this.automations.test(id, sample, this.clock());
    // Tests preview effects only: they never change points, counters or timers.
    if (x)
      this.perform(
        {
          ...x,
          actions: x.actions.filter(
            (a) => a.type === 'alert' || a.type === 'sound' || a.type === 'tts' || a.type === 'spin_wheel',
          ),
        },
        sample,
      );
    return x;
  }

  game(input: unknown) {
    const a = gameActionSchema.parse(input);
    const now = this.clock(),
      s = this.state;
    switch (a.type) {
      case 'wheel.spin':
        this.spinWheel();
        break;
      case 'wheel.set':
        s.wheel = a.wheel;
        this.lastSpin = null;
        break;
      case 'giveaway.open':
        s.giveaway = {
          ...s.giveaway,
          open: true,
          keyword: a.keyword,
          maxPerUser: a.maxPerUser,
          source: a.source,
          entries: a.source === s.giveaway.source ? s.giveaway.entries : [],
        };
        break;
      case 'giveaway.close':
        s.giveaway = { ...s.giveaway, open: false };
        break;
      case 'giveaway.draw':
        s.giveaway = draw(s.giveaway, this.randomInt, now);
        break;
      case 'giveaway.clear':
        s.giveaway = { ...s.giveaway, open: false, entries: [] };
        break;
      case 'shop.config': {
        const sourceChanged = a.source !== s.shop.source;
        s.shop = {
          ...s.shop,
          currency: a.currency,
          open: a.open,
          autoAccept: a.autoAccept,
          maxGiftsPerFriend: a.maxGiftsPerFriend,
          queueFor: a.queueFor ?? s.shop.queueFor,
          jump: a.jump ?? s.shop.jump,
          startBalance: a.startBalance ?? s.shop.startBalance,
          allowNegative: a.allowNegative ?? s.shop.allowNegative,
          showBalance: a.showBalance ?? s.shop.showBalance,
          animateBalance: a.animateBalance ?? s.shop.animateBalance,
          sections: a.sections ?? s.shop.sections,
          giftSeconds: a.giftSeconds ?? s.shop.giftSeconds,
          giftMessage: a.giftMessage ?? s.shop.giftMessage,
          giftSound: a.giftSound ?? s.shop.giftSound,
          showDeduction: a.showDeduction ?? s.shop.showDeduction,
          showRecipient: a.showRecipient ?? s.shop.showRecipient,
          pickMessage: a.pickMessage ?? s.shop.pickMessage,
          feed: { ...s.shop.feed, auto: a.autoFeed, everyMin: a.everyMin ?? s.shop.feed.everyMin },
          // Switching between demo and live viewers must never carry one group's friends to the other.
          ...(sourceChanged
            ? {
                source: a.source,
                requests: [],
                friends: [],
                gifts: [],
                queue: [],
                outgoing: [],
                supporters: {},
                last: null,
                pick: null,
              }
            : {}),
        };
        break;
      }
      case 'shop.supporter':
        s.shop = setSupporter(s.shop, a.key, a.level);
        break;
      case 'shop.balance':
        s.shop = changeBalance(s.shop, a.mode, a.amount, now);
        break;
      case 'shop.items':
        s.shop = {
          ...s.shop,
          items: a.items,
          feed: a.fromFeed
            ? { ...s.shop.feed, at: now, resetAt: a.resetAt ?? 0 }
            : { ...s.shop.feed, at: 0, resetAt: 0 },
        };
        break;
      case 'shop.buy': {
        const r = buyItem(s.shop, a.name, now);
        if (r.ok) s.shop = r.shop;
        break;
      }
      case 'shop.accept':
        s.shop = acceptRequest(s.shop, a.key, now);
        break;
      case 'shop.decline':
        s.shop = declineRequest(s.shop, a.key);
        break;
      case 'shop.acceptAll':
        s.shop = acceptAll(s.shop, now);
        break;
      case 'shop.unfriend':
        s.shop = removeFriend(s.shop, a.key);
        break;
      case 'shop.add': {
        const r = addOutgoing(s.shop, a.name, now);
        if (r.ok) s.shop = r.shop;
        break;
      }
      case 'shop.outAccept':
        s.shop = acceptOutgoing(s.shop, a.key, now);
        break;
      case 'shop.outCancel':
        s.shop = cancelOutgoing(s.shop, a.key);
        break;
      case 'shop.profile':
        s.shop = editProfile(s.shop, a.key, {
          ...(a.epic === undefined ? {} : { epic: a.epic }),
          ...(a.status === undefined ? {} : { status: a.status as 'online' | 'away' | 'offline' }),
          ...(a.avatar === undefined ? {} : { avatar: a.avatar }),
        });
        break;
      case 'shop.block':
        s.shop = blockUser(s.shop, a.key, now);
        break;
      case 'shop.unblock':
        s.shop = unblockUser(s.shop, a.key);
        break;
      case 'shop.demo':
        s.shop = addDemoProfiles(s.shop, now);
        break;
      case 'shop.pick':
        s.shop = pickViewer(s.shop, this.randomInt, now);
        break;
      case 'shop.test':
        s.shop = testEvent(s.shop, a.kind, now);
        break;
      case 'shop.gift': {
        const r = giveGift(s.shop, a.key, a.name, now);
        if (r.ok) s.shop = r.shop;
        break;
      }
      case 'shop.fulfil':
        s.shop = fulfilQueued(s.shop, a.id, now);
        break;
      case 'shop.unqueue':
        s.shop = dropQueued(s.shop, a.id);
        break;
      case 'shop.clear':
        s.shop = {
          ...s.shop,
          requests: [],
          friends: [],
          gifts: [],
          queue: [],
          outgoing: [],
          blocked: [],
          history: [],
          owned: [],
          last: null,
          pick: null,
        };
        break;
      case 'subathon.start':
        s.subathon = start(s.subathon, now);
        break;
      case 'subathon.pause':
        s.subathon = pause(s.subathon, now);
        break;
      case 'subathon.reset':
        s.subathon = reset(s.subathon);
        break;
      case 'subathon.config':
        s.subathon = reset({
          ...s.subathon,
          startMs: a.startMin * 60_000,
          maxMs: Math.max(a.maxMin, a.startMin) * 60_000,
          secondsPer: a.secondsPer,
        });
        break;
      case 'drop.open':
        s.drop = {
          ...s.drop,
          ...a.drop,
          open: true,
          recent: a.drop.source === s.drop.source ? s.drop.recent : [],
        };
        this.dropLast.clear();
        break;
      case 'drop.close':
        s.drop = { ...s.drop, open: false };
        break;
      case 'drop.clear':
        s.drop = { ...s.drop, open: false, recent: [] };
        break;
      case 'challenge.create':
        s.challenges = createChallenge(s.challenges, a.challenge, `c${now}-${++this.idSeq}`, now);
        break;
      case 'challenge.remove':
        s.challenges = s.challenges.filter((c) => c.id !== a.id);
        break;
      case 'rewards.set':
        s.rewards = a.rewards;
        break;
      case 'redemption.done':
        s.redemptions = s.redemptions.map((r) =>
          r.id === a.id && r.status === 'pending' ? { ...r, status: 'done' } : r,
        );
        break;
      case 'redemption.refund':
        s.redemptions = refund(this.points, s.redemptions, a.id, now);
        break;
      case 'moderation.set':
        s.moderation = a.moderation;
        break;
      case 'likeathon.reset':
        s.likeathon = { ...s.likeathon, likes: 0 };
        break;
      case 'likeathon.milestones':
        s.likeathon = { ...s.likeathon, milestones: [...a.milestones].sort((x, y) => x.at - y.at) };
        break;
    }
  }

  /** Spends a viewer's points on a reward. All maths happens here, never in the browser. */
  redeem(key: string, rewardId: string): RedeemResult {
    const result = redeem(
      this.points,
      this.state.rewards.find((r) => r.id === rewardId),
      key,
      `r${this.clock()}-${++this.idSeq}`,
      this.clock(),
    );
    if (result.ok) this.state.redemptions = [result.redemption, ...this.state.redemptions].slice(0, 200);
    return result;
  }

  /** Starts a fresh stream session. Configuration, winners and points are kept; the session is archived. */
  resetSession() {
    this.state.history = archive(
      this.state.history,
      this.stats,
      `s${this.clock()}`,
      new Date(this.clock()).toISOString(),
    );
    this.stats = emptyStats();
    this.counters = { demo: Object.create(null), live: Object.create(null) };
    this.replies = [];
    this.events.clear();
    this.automations.history = [];
  }

  save(): Saved {
    return {
      rules: this.automations.getRules(),
      commands: this.bot.commands,
      ...this.state,
      points: this.points.transactions,
      balances: this.points.entries(),
    };
  }

  private spinWheel() {
    this.lastSpin = spin(this.state.wheel, this.randomInt, this.clock());
    this.emit({ kind: 'wheel', spin: this.lastSpin });
  }

  private perform(x: Execution, e?: UniversalEvent) {
    for (const a of x.actions) this.act(a, x.source, e, x.ruleName);
  }

  private act(a: Action, source: 'demo' | 'live', e: UniversalEvent | undefined, ruleName: string) {
    switch (a.type) {
      case 'alert':
        this.emit({
          kind: 'alert',
          id: `a${this.clock()}-${++this.effectSeq}`,
          title: a.title,
          message: a.message,
          durationSec: a.durationSec,
          imageUrl: a.imageUrl || undefined,
          source,
        });
        break;
      case 'sound':
        this.emit({ kind: 'sound', preset: a.preset });
        break;
      case 'tts':
        this.emit({ kind: 'tts', text: a.template, source });
        break;
      case 'points':
        if (e) this.points.award(e, a.amount, 'automation', this.clock());
        break;
      case 'counter':
        this.counters[source][a.key] = (this.counters[source][a.key] ?? 0) + a.delta;
        break;
      case 'spin_wheel':
        this.spinWheel();
        break;
      case 'subathon_time':
        if (this.state.subathon.source === source)
          this.state.subathon = addTime(this.state.subathon, a.seconds, this.clock());
        break;
      case 'discord':
      case 'webhook':
      case 'obs_scene':
      case 'chat_message':
        // Demo events never reach Discord, OBS, a webhook or a chat room.
        if (source !== 'live') break;
        if (a.type === 'chat_message') {
          const text = sanitizeChat(a.text);
          if (text && e) this.emit({ kind: 'chat', text, platform: e.platform });
          break;
        }
        this.emit({
          kind: 'outbound',
          action: a,
          platform: e?.platform ?? 'custom',
          event: {
            id: e?.id ?? `timer-${this.clock()}`,
            type: e?.type ?? 'timer',
            platform: e?.platform ?? 'custom',
            user: e?.user?.name,
            message: e?.message?.slice(0, 300),
            rule: ruleName,
            at: new Date(this.clock()).toISOString(),
          },
        });
        break;
    }
  }

  private reply(reply: Reply) {
    this.replies.unshift(reply);
    this.replies.length = Math.min(this.replies.length, 50);
    if (reply.source === 'live') {
      const text = sanitizeChat(reply.text);
      if (text) this.emit({ kind: 'chat', text, platform: reply.platform });
    }
  }

  /** !points and !redeem, answered from the server-side ledger. */
  private viewerCommands(e: UniversalEvent) {
    if (e.type !== 'comment' || !e.message || !e.user) return;
    const [word, ...rest] = e.message.trim().split(/\s+/);
    const cmd = word?.toLowerCase();
    if (cmd !== '!points' && cmd !== '!redeem') return;
    const key = this.points.keyOf(e);
    const base = {
      at: this.clock(),
      command: cmd,
      user: e.user.name,
      platform: e.platform,
      source: e.source,
    };
    if (cmd === '!points') {
      const v = this.points.find(key);
      this.reply({
        ...base,
        text: v ? `${e.user.name}: ${v.balance} points, level ${v.level}` : `${e.user.name}: no points yet`,
      });
      return;
    }
    const wanted = rest.join(' ').trim().toLowerCase();
    const reward = this.state.rewards.find(
      (r) => r.id.toLowerCase() === wanted || r.name.toLowerCase() === wanted,
    );
    if (!wanted) {
      const list = this.state.rewards
        .filter((r) => r.enabled)
        .map((r) => `${r.name} (${r.cost})`)
        .join(', ');
      this.reply({
        ...base,
        text: list ? `Rewards: ${list}. Use !redeem <name>` : 'No rewards are set up yet.',
      });
      return;
    }
    const r = reward ? this.redeem(key, reward.id) : ({ ok: false, reason: 'unknown_reward' } as const);
    const text = r.ok
      ? `${e.user.name} redeemed ${r.redemption.reward}`
      : {
          unknown_viewer: 'no points yet',
          unknown_reward: 'that reward does not exist',
          disabled: 'that reward is off',
          not_enough: 'not enough points',
        }[r.reason];
    this.reply({ ...base, text: r.ok ? text : `${e.user.name}: ${text}` });
  }

  private playDrop(e: UniversalEvent) {
    const d = this.state.drop;
    if (!d.open || e.source !== d.source || e.type !== 'comment' || !e.user) return;
    if (e.message?.trim().toLowerCase() !== d.keyword.toLowerCase()) return;
    const key = this.points.keyOf(e);
    const now = this.clock();
    if (now - (this.dropLast.get(key) ?? -Infinity) < d.cooldownSec * 1000) return;
    this.dropLast.set(key, now);
    const points = rollReward(d.rewards, this.randomInt);
    this.points.award(e, points, 'drop', now);
    this.state.drop = {
      ...d,
      recent: [
        { id: `d${now}-${++this.idSeq}`, user: e.user.name, points, at: now, source: e.source },
        ...d.recent,
      ].slice(0, 20),
    };
    this.emit({
      kind: 'alert',
      id: `a${now}-${++this.effectSeq}`,
      title: `${e.user.name} caught a drop`,
      message: `+${points} points`,
      durationSec: 4,
      source: e.source,
    });
  }

  private playChallenges(e: UniversalEvent) {
    const { list, won } = applyChallenge(this.state.challenges, e, this.clock());
    this.state.challenges = list;
    for (const c of won)
      this.emit({
        kind: 'alert',
        id: `a${this.clock()}-${++this.effectSeq}`,
        title: 'Challenge complete',
        message: c.reward ? `${c.title}: ${c.reward}` : c.title,
        durationSec: 7,
        source: c.source,
      });
  }

  private emit(effect: Effect) {
    for (const l of this.effectListeners) l(effect);
  }
}
