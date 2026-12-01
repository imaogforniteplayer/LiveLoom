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
import { PointsLedger, type PointsTx } from './games/points.ts';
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
  | { kind: 'wheel'; spin: Spin };

/** Everything that survives a restart. */
export interface Saved {
  rules: Rule[];
  wheel: Wheel;
  commands: Command[];
  giveaway: Giveaway;
  subathon: Subathon;
  likeathon: Likeathon;
  points: PointsTx[];
  balances: ReturnType<PointsLedger['entries']>;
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
  subathon: newSubathon(),
  likeathon: newLikeathon(),
  points: [],
  balances: [],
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
  state: Pick<Saved, 'wheel' | 'giveaway' | 'subathon' | 'likeathon'>;
  private effectListeners: ((e: Effect) => void)[] = [];
  private effectSeq = 0;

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
      subathon: saved.subathon,
      likeathon: saved.likeathon,
    };
    this.events.subscribe((e) => applyEvent(this.stats, e));
    this.events.subscribe((e) => this.points.onEvent(e, this.clock()));
    this.events.subscribe((e) => {
      this.state.giveaway = enter(this.state.giveaway, e);
    });
    this.events.subscribe((e) => {
      this.state.subathon = onEvent(this.state.subathon, e, this.clock());
    });
    this.events.subscribe((e) => {
      this.state.likeathon = onLikes(this.state.likeathon, e);
    });
    this.events.subscribe((e) => {
      const reply = this.bot.handle(e, this.clock());
      if (reply) {
        this.replies.unshift(reply);
        this.replies.length = Math.min(this.replies.length, 50);
      }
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
      case 'likeathon.reset':
        s.likeathon = { ...s.likeathon, likes: 0 };
        break;
      case 'likeathon.milestones':
        s.likeathon = { ...s.likeathon, milestones: [...a.milestones].sort((x, y) => x.at - y.at) };
        break;
    }
  }

  /** Starts a fresh stream session. Configuration, winners and points are kept. */
  resetSession() {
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
    for (const a of x.actions) this.act(a, x.source, e);
  }

  private act(a: Action, source: 'demo' | 'live', e?: UniversalEvent) {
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
    }
  }

  private emit(effect: Effect) {
    for (const l of this.effectListeners) l(effect);
  }
}
