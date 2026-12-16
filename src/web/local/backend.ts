/**
 * The Studio's engine, running inside the browser tab. It answers the same requests the desktop
 * server does (so every page works unchanged), keeps everything in this browser's storage, and
 * talks to Twitch chat, OBS and Discord directly from the page. There is no LiveLoom server and no
 * account: clearing this site's data in your browser erases it, so use Settings > Export to back up.
 */
import { z, ZodError } from 'zod';
import { Runtime, defaultSaved, gameActionSchema, type Effect, type Saved } from '../../core/runtime.ts';
import { demoEvent } from '../../core/events/simulator.ts';
import { giveawayView } from '../../core/games/giveaway.ts';
import { shopView } from '../../core/games/shop.ts';
import { eventTypeSchema, platformSchema, universalEventSchema } from '../../core/events/schema.ts';
import { overlaySchema, type StoredOverlay } from '../../core/overlays/schema.ts';
import { createElement, fromTemplate, TEMPLATES, type TemplateId } from '../../core/overlays/templates.ts';
import { eventsToCsv } from '../../core/csv.ts';
import { defaultSettings, settingsSchema, type Settings } from '../../core/settings.ts';
import { checkDestinationUrl } from '../../core/net/safeUrl.ts';
import { sanitizeDiscord } from '../../core/chat/outgoing.ts';
import {
  CATEGORIES,
  builtInCatalog,
  renderBuiltIn,
  svgDataUri,
  type Decoration,
} from '../../core/library/catalog.ts';
import { checkImage, MAX_UPLOAD_BYTES, MIME_BY_KIND } from '../../core/library/upload.ts';
import { gearListSchema } from '../../core/gear.ts';
import { lastDays, weekly } from '../../core/history.ts';
import { encodeLink, LINK_MODES, type OverlayLink } from '../../core/overlays/link.ts';
import { cleanChannel, validChannel } from '../../core/platforms/twitchIrc.ts';
import { ObsBrowser, validObsTarget } from './obsBrowser.ts';
import { TwitchWatcher } from './twitchWatch.ts';
import { HelperClient } from './helper.ts';
import { cleanTikTok, validTikTok } from '../../core/platforms/tiktok.ts';
import { ruleListSchema } from '../../core/automations/schema.ts';
import { CloudSync, randomKey, type Level } from '../cloud/sync.ts';
import type { Cloud } from '../cloud/supabase.ts';
import { sharedCloud } from '../cloud/client.ts';

export const STORAGE_KEY = 'liveloom.studio.v1';
export const UPLOADS_KEY = 'liveloom.uploads.v1';
export const BRIDGE = 'liveloom-bridge';
const MAX_OVERLAYS = 50;
const MAX_UPLOAD_TOTAL = 2.5 * 1024 * 1024;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export interface Resp {
  status: number;
  data: any;
}
export type Message = { kind: string; [k: string]: unknown };

const demoSchema = z.object({
  type: eventTypeSchema.optional(),
  platform: platformSchema.optional(),
  user: z.string().max(60).optional(),
  message: z.string().max(500).optional(),
  giftName: z.string().max(60).optional(),
  giftCount: z.number().int().min(1).max(10_000).optional(),
  count: z.number().int().min(0).max(1_000_000).optional(),
  amount: z.number().min(0).max(1_000_000).optional(),
});
const safeHost = (u: string) => {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
};
const uid = () => crypto.randomUUID();
const randomInt = (max: number) => {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a);
  while (a[0]! >= limit);
  return a[0]! % max;
};

interface Persisted {
  version: 1;
  saved: Saved;
  overlays: StoredOverlay[];
  settings: Settings;
  /** The Twitch channel being watched, if the person turned that on. */
  watching: string;
  /** The TikTok user being watched through LiveLoom Helper. */
  tiktok: string;
}

export interface BackendOptions {
  storage?: Storage | null;
  /** Page address overlay links are built from. */
  base?: () => string;
  /** Tests replace the network; real use sends nothing but the person's own Discord/webhook posts. */
  fetch?: typeof fetch;
  /** Signed-in account: designs and rules are kept in Supabase as well as in this browser. */
  cloud?: Cloud;
  /** Tests point the chat reader at a fake chat server. */
  ircUrl?: () => string;
}

export class LocalBackend {
  readonly runtime: Runtime;
  private overlays: StoredOverlay[];
  private settings: Settings;
  private watching: string;
  private tiktok: string;
  private readonly helper: HelperClient;
  private uploads: Record<string, string>;
  private readonly listeners = new Set<(m: Message) => void>();
  private readonly storage: Storage | null;
  private readonly catalog = builtInCatalog();
  private readonly obs: ObsBrowser;
  private readonly watcher: TwitchWatcher;
  private readonly bridge: BroadcastChannel | null;
  private readonly seen = new Map<string, number>();
  private readonly tabs = new Map<string, number>();
  private readonly me = uid();
  private simulator: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private ticker: ReturnType<typeof setInterval>;
  private overlaysSent: StoredOverlay[] | null = null;
  private storageError = '';
  private readonly activity: { at: number; kind: string; target: string; ok: boolean; error?: string }[] = [];
  private readonly sendTimes = new Map<string, number[]>();
  private chatNoted = false;
  private closed = false;
  private readonly startedAt = Date.now();
  private readonly doFetch: typeof fetch;
  private readonly sync: CloudSync | null;
  private level: Level | null = null;
  private cloudState: 'local' | 'loading' | 'ready' | 'error' = 'local';
  private cloudError = '';
  private readonly storeKey: string;
  private readonly uploadsKey: string;
  readonly ready: Promise<void>;
  private readonly base: () => string;

  constructor(private readonly options: BackendOptions = {}) {
    this.storage = options.storage === undefined ? safeStorage() : options.storage;
    this.doFetch = options.fetch ?? ((...a) => fetch(...a));
    this.base = options.base ?? (() => location.href.split('#')[0]!.split('?')[0]!);
    this.sync = options.cloud?.session() ? new CloudSync(options.cloud) : null;
    const suffix = this.sync ? `.${this.sync.userId}` : '';
    this.storeKey = STORAGE_KEY + suffix;
    this.uploadsKey = UPLOADS_KEY + suffix;
    const loaded = this.load();
    this.runtime = new Runtime(loaded.saved, randomInt);
    this.overlays = loaded.overlays;
    this.settings = loaded.settings;
    this.watching = loaded.watching;
    this.tiktok = loaded.tiktok;
    this.uploads = this.loadUploads();

    this.obs = new ObsBrowser(() => this.changed());
    this.watcher = new TwitchWatcher(
      (e) => this.runtime.events.ingest(e),
      () => this.changed(),
      options.ircUrl,
    );
    this.helper = new HelperClient(
      (e) => this.runtime.events.ingest(e),
      () => this.changed(),
    );
    this.runtime.events.subscribe((event) => {
      this.emit({ kind: 'event', event });
      this.changed();
    });
    this.runtime.onEffect((effect) => {
      if (effect.kind === 'outbound' || effect.kind === 'chat') {
        void this.dispatch(effect).catch(() => {});
        return;
      }
      this.emit({ kind: 'effect', effect });
      if (effect.kind === 'alert' || effect.kind === 'sound' || effect.kind === 'wheel')
        this.bridge?.postMessage({ kind: 'effect', effect });
      this.changed();
    });
    this.ticker = setInterval(() => this.runtime.tick(), 1000);

    this.bridge = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(BRIDGE);
    if (this.bridge) {
      this.bridge.onmessage = (ev) => this.fromBridge(ev.data);
      this.bridge.postMessage({ kind: 'studio-ping', id: this.me });
    }
    if (typeof addEventListener !== 'undefined') {
      addEventListener('pagehide', () => this.flush());
    }
    if (this.watching) this.watcher.start(this.watching);
    if (this.tiktok) this.helper.start(this.tiktok);
    const o = this.settings.obs;
    if (o?.auto) this.obs.connect(o.host, o.port, o.password).catch(() => {});
    this.cloudState = this.sync ? 'loading' : 'local';
    this.ready = this.sync ? this.hydrate() : Promise.resolve();
  }

  // ---- account -------------------------------------------------------------------------
  private newToken() {
    return this.sync ? randomKey() : 'local';
  }
  private workspace() {
    const { rules, commands, wheel, rewards, moderation } = this.runtime.save();
    return { rules, commands, wheel, rewards, moderation, gear: this.settings.gear };
  }
  private bundle() {
    const { rules, commands, wheel } = this.runtime.save();
    return { rules, commands, wheel };
  }
  /** Loads this account's designs and rules from Supabase, replacing the copy cached in this browser. */
  private async hydrate() {
    const sync = this.sync!;
    try {
      const got = await sync.pull();
      this.level = got.level;
      if (got.workspace) this.applyWorkspace(got.workspace);
      if (got.overlays.length) {
        this.overlays = got.overlays.flatMap((row) => {
          const parsed = overlaySchema.safeParse({ ...row.document, id: row.id, name: row.name });
          return parsed.success ? [{ ...parsed.data, token: row.link_key }] : [];
        });
      } else {
        // A new account: keep the starter overlay, and save it so its link works.
        for (const o of this.overlays) await sync.putOverlay(o, this.bundle());
      }
      if (!got.workspace)
        sync.queueWorkspace(this.workspace(), this.bundle(), (m) => (this.cloudError = m), 0);
      this.cloudState = 'ready';
      this.cloudError = '';
    } catch (e) {
      this.cloudState = 'error';
      this.cloudError = (e as Error).message;
    }
    this.overlaysSent = null;
    this.changed();
  }
  /** Applies a saved workspace. A malformed one is ignored rather than breaking the Studio. */
  private applyWorkspace(w: Record<string, unknown>) {
    try {
      const rules = ruleListSchema.parse(w.rules ?? []);
      const actions = [
        { type: 'wheel.set', wheel: w.wheel },
        { type: 'rewards.set', rewards: w.rewards },
        { type: 'moderation.set', moderation: w.moderation },
      ];
      for (const a of actions) gameActionSchema.parse(a);
      this.runtime.setRules(rules);
      if (w.commands !== undefined) this.runtime.setCommands(w.commands);
      for (const a of actions) this.runtime.game(a);
      const gear = gearListSchema.safeParse(w.gear);
      if (gear.success) this.set({ gear: gear.data });
    } catch {
      this.cloudError = 'Your saved rules could not be read, so this browser kept its own copy.';
    }
  }
  private account() {
    const session = this.sync ? (this.options.cloud?.session() ?? null) : null;
    if (!session) return { mode: 'local' as const };
    const providers = [...new Set((session.user.identities ?? []).map((i) => i.provider))];
    return {
      mode: 'cloud' as const,
      state: this.cloudState,
      error: this.cloudError,
      email: session.user.email ?? '',
      providers,
      level: this.level ?? {
        level: 'basic' as const,
        overlays: this.overlays.length,
        overlayLimit: 3,
        ruleLimit: 10,
        customCss: false,
      },
    };
  }
  /** Friendly checks before a change goes to the database, which enforces the same limits itself. */
  private checkOverlayRoom(adding: number) {
    if (!this.sync) return;
    const lim = this.level?.overlayLimit ?? 3;
    if (this.overlays.length + adding > lim)
      throw new HttpError(
        403,
        `You have reached your limit of ${lim} overlays. Connect Twitch, YouTube or TikTok to raise it.`,
      );
  }
  private async cloud<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (e) {
      throw new HttpError(((e as { status?: number }).status ?? 0) === 401 ? 401 : 409, (e as Error).message);
    }
  }

  // ---- storage ---------------------------------------------------------------------
  private load(): Persisted {
    const fresh = (): Persisted => ({
      version: 1,
      saved: defaultSaved(),
      overlays: [{ ...fromTemplate('alerts', uid(), Date.now()), token: this.newToken() }],
      settings: defaultSettings(),
      watching: '',
      tiktok: '',
    });
    try {
      const text = this.storage?.getItem(this.storeKey);
      if (!text) return fresh();
      const raw = JSON.parse(text);
      if (raw?.version !== 1) return fresh();
      z.object({ rules: ruleListSchema }).passthrough().parse(raw.saved);
      const overlays = z
        .array(overlaySchema)
        .parse(raw.overlays)
        .map((o) => ({
          ...o,
          token: this.sync
            ? (raw.overlays.find((x: { id: string; token?: string }) => x.id === o.id)?.token ?? randomKey())
            : 'local',
        }));
      return {
        version: 1,
        saved: { ...defaultSaved(), ...raw.saved },
        overlays,
        settings: { ...defaultSettings(), ...settingsSchema.partial().parse(raw.settings ?? {}) },
        watching: typeof raw.watching === 'string' && validChannel(raw.watching) ? raw.watching : '',
        tiktok: typeof raw.tiktok === 'string' && validTikTok(raw.tiktok) ? raw.tiktok : '',
      };
    } catch {
      // Keep the unreadable copy so nothing is lost, then start clean.
      try {
        const bad = this.storage?.getItem(this.storeKey);
        if (bad) this.storage?.setItem(`${this.storeKey}.unreadable-${Date.now()}`, bad);
      } catch {
        /* storage full */
      }
      return fresh();
    }
  }
  private loadUploads(): Record<string, string> {
    try {
      const raw = JSON.parse(this.storage?.getItem(this.uploadsKey) ?? '{}');
      return z.record(z.string()).parse(raw);
    } catch {
      return {};
    }
  }
  private persist() {
    this.saveTimer = null;
    if (!this.storage || this.closed) return;
    try {
      const data: Persisted = {
        version: 1,
        saved: this.runtime.save(),
        overlays: this.overlays,
        settings: this.settings,
        watching: this.watching,
        tiktok: this.tiktok,
      };
      this.storage.setItem(this.storeKey, JSON.stringify(data));
      this.storage.setItem(this.uploadsKey, JSON.stringify(this.uploads));
      this.storageError = '';
    } catch {
      this.storageError = 'This browser has no room left to save. Export a backup and remove uploads.';
    }
  }
  flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.persist();
  }
  /** Erases everything this site keeps in the browser. The page reloads afterwards. */
  wipe() {
    this.close(false);
    try {
      const keys: string[] = [];
      for (let i = 0; i < (this.storage?.length ?? 0); i++) {
        const k = this.storage!.key(i);
        if (k?.startsWith('liveloom.')) keys.push(k);
      }
      keys.forEach((k) => this.storage!.removeItem(k));
    } catch {
      /* nothing to erase */
    }
  }
  private changed() {
    if (this.closed) return;
    if (this.sync && this.cloudState === 'ready')
      this.sync.queueWorkspace(this.workspace(), this.bundle(), (m) => (this.cloudError = m));
    this.saveTimer ??= setTimeout(() => this.persist(), 300);
    this.pushTimer ??= setTimeout(() => {
      this.pushTimer = null;
      this.push();
    }, 100);
  }

  // ---- studio and overlay messaging --------------------------------------------------
  subscribe(fn: (m: Message) => void) {
    this.listeners.add(fn);
    fn({ kind: 'hello', state: this.snapshot(), events: this.runtime.events.history() });
    return () => this.listeners.delete(fn);
  }
  private emit(m: Message) {
    this.listeners.forEach((l) => l(m));
  }
  private live() {
    const r = this.runtime;
    return {
      stats: r.stats,
      counters: r.counters,
      subathon: r.state.subathon,
      likeathon: r.state.likeathon,
      wheel: r.state.wheel,
      lastSpin: r.lastSpin,
      raffle: giveawayView(r.state.giveaway),
      shop: shopView(r.state.shop),
      now: Date.now(),
    };
  }
  private push() {
    if (this.listeners.size) {
      const state: Record<string, unknown> = { ...this.snapshot() };
      if (this.overlaysSent === this.overlays) delete state.overlays;
      else this.overlaysSent = this.overlays;
      this.emit({ kind: 'state', state });
    }
    this.bridge?.postMessage({ kind: 'live', live: this.live() });
  }
  private pushOverlay(id: string) {
    const o = this.overlays.find((x) => x.id === id);
    if (!o) return;
    const { token: _t, ...doc } = o;
    this.bridge?.postMessage({ kind: 'overlay', overlay: doc });
  }
  private fromBridge(m: any) {
    if (m?.kind === 'beat' && typeof m.id === 'string') {
      this.seen.set(m.id, Date.now());
      return;
    }
    if (m?.kind === 'hello' && typeof m.overlayId === 'string') {
      this.pushOverlay(m.overlayId);
      this.bridge?.postMessage({ kind: 'live', live: this.live() });
    } else if (m?.kind === 'studio-ping' && m.id !== this.me) {
      this.bridge?.postMessage({ kind: 'studio-here', id: this.me });
      this.tabs.set(m.id, Date.now());
      this.changed();
    } else if (m?.kind === 'studio-here' && m.id !== this.me) {
      this.tabs.set(m.id, Date.now());
      this.changed();
    }
  }

  // ---- integrations ------------------------------------------------------------------
  private note(kind: string, target: string, r: { ok: boolean; error?: string }) {
    this.activity.unshift({ at: Date.now(), kind, target, ok: r.ok, error: r.ok ? undefined : r.error });
    this.activity.length = Math.min(this.activity.length, 40);
    this.changed();
  }
  private allowed(key: string) {
    const now = Date.now();
    const recent = (this.sendTimes.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 20) return false;
    recent.push(now);
    this.sendTimes.set(key, recent);
    return true;
  }
  private async sendTo(id: string, build: (kind: 'discord' | 'webhook') => unknown) {
    const d = this.settings.destinations.find((x) => x.id === id);
    if (!d) return { ok: false as const, error: 'That destination no longer exists.', name: id };
    if (!this.allowed(d.id))
      return { ok: false as const, error: 'Sending paused: more than 20 a minute.', name: d.name };
    const checked = checkDestinationUrl(d.kind, d.url);
    if (!checked.ok) return { ok: false as const, error: checked.reason, name: d.name };
    const body = JSON.stringify(build(d.kind));
    if (body.length > 100_000)
      return { ok: false as const, error: 'The message is too large to send.', name: d.name };
    try {
      if (d.kind === 'discord') {
        const res = await this.doFetch(d.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          redirect: 'error',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        return res.ok
          ? { ok: true as const, name: d.name }
          : { ok: false as const, error: `Discord answered with an error (${res.status}).`, name: d.name };
      }
      // Most webhook receivers do not allow browser pages to read their reply, so this is sent
      // blind: it can be delivered but this page cannot confirm it.
      await this.doFetch(d.url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body,
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      return { ok: true as const, name: `${d.name} (sent, not confirmed)` };
    } catch {
      return {
        ok: false as const,
        error: 'The message could not be sent. Check the address and your connection.',
        name: d.name,
      };
    }
  }
  private async dispatch(effect: Effect) {
    if (effect.kind === 'chat') {
      if (!this.chatNoted) {
        this.chatNoted = true;
        this.note('chat', 'Twitch', {
          ok: false,
          error: 'Replying in chat needs a signed-in connection. The browser version only reads chat.',
        });
      }
      return;
    }
    if (effect.kind !== 'outbound') return;
    const a = effect.action;
    if (a.type === 'obs_scene') {
      try {
        await this.obs.setScene(a.scene);
        return this.note('obs', a.scene, { ok: true });
      } catch (e) {
        return this.note('obs', a.scene, { ok: false, error: (e as Error).message });
      }
    }
    if (a.type === 'discord' || a.type === 'webhook') {
      const r = await this.sendTo(a.destination, () =>
        a.type === 'discord'
          ? { username: 'LIVELOOM', content: sanitizeDiscord(a.message), allowed_mentions: { parse: [] } }
          : { source: 'liveloom', rule: effect.event.rule, event: effect.event },
      );
      this.note(a.type, r.name, r);
    }
  }

  // ---- snapshot ------------------------------------------------------------------------
  private twitchStatus() {
    const w = this.watcher.status();
    const state = w.state === 'idle' ? 'signed_out' : w.state === 'connecting' ? 'connecting' : w.state;
    return {
      state: state as 'signed_out' | 'connecting' | 'connected' | 'error',
      error: w.error,
      login: w.channel || undefined,
      subscriptions:
        w.state === 'connected'
          ? [
              { type: 'Chat messages', ok: true },
              { type: 'Cheers (bits)', ok: true },
              { type: 'Subscriptions and gifts', ok: true },
              { type: 'Raids', ok: true },
              {
                type: 'Follows',
                ok: false,
                reason: 'Twitch only sends follows to a signed-in app. Not available without sign-in.',
              },
            ]
          : [],
      canSendChat: false,
    };
  }
  private allDecorations(): Decoration[] {
    return [...this.catalog, ...this.settings.library.uploads.map(({ ext: _e, ...d }) => d)];
  }
  snapshot() {
    const r = this.runtime;
    const now = Date.now();
    const sources = [...this.seen.values()].filter((t) => now - t < 8000).length;
    const tabs = [...this.tabs.values()].filter((t) => now - t < 60_000).length;
    return {
      ...this.live(),
      giveaway: r.state.giveaway,
      shopAdmin: r.state.shop,
      rules: r.automations.getRules(),
      executions: r.automations.history.slice(0, 50),
      commands: r.bot.commands,
      replies: r.replies,
      overlays: this.overlays,
      account: this.account(),
      simulating: this.simulator !== null,
      leaderboard: { demo: r.points.leaderboard('demo'), live: r.points.leaderboard('live') },
      standings: { demo: r.points.standings('demo', 25), live: r.points.standings('live', 25) },
      transactions: r.points.transactions.slice(0, 30),
      errors: r.events.errors.slice(-10),
      moderation: r.state.moderation,
      hiddenCount: r.hiddenCount,
      health: {
        version: '0.4.0',
        node: 'browser',
        uptimeSec: Math.round((now - this.startedAt) / 1000),
        dataBytes: (() => {
          try {
            return (
              (this.storage?.getItem(this.storeKey)?.length ?? 0) +
              (this.storage?.getItem(this.uploadsKey)?.length ?? 0)
            );
          } catch {
            return 0;
          }
        })(),
        overlays: this.overlays.length,
        rules: r.automations.getRules().length,
        uploads: this.settings.library.uploads.length,
        studioTabs: 1 + tabs,
        browserSources: sources,
        eventsInMemory: r.events.history().length,
        recentErrors: [
          ...(this.storageError ? [{ at: new Date().toISOString(), message: this.storageError }] : []),
          ...r.events.errors.slice(-5),
        ],
      },
      drop: r.state.drop,
      challenges: r.state.challenges,
      rewards: r.state.rewards,
      redemptions: r.state.redemptions.slice(0, 50),
      gear: this.settings.gear,
      library: {
        favourites: this.settings.library.favourites,
        collections: this.settings.library.collections,
        uploads: this.settings.library.uploads,
      },
      lockEnabled: false,
      hookPath: '',
      integrations: {
        destinations: this.settings.destinations.map((d) => ({
          id: d.id,
          kind: d.kind,
          name: d.name,
          host: safeHost(d.url),
        })),
        obs: {
          ...this.obs.status(),
          config: this.settings.obs
            ? {
                host: this.settings.obs.host,
                port: this.settings.obs.port,
                auto: this.settings.obs.auto,
                hasPassword: this.settings.obs.password !== '',
              }
            : null,
        },
        twitch: { ...this.twitchStatus(), clientId: '' },
        tiktok: this.helper.status(),
        activity: this.activity,
      },
    };
  }

  // ---- files -------------------------------------------------------------------------
  /** A picture the page can show directly (no server to ask). */
  fileDataUri(id: string): string | null {
    const svg = renderBuiltIn(id);
    if (svg) return svgDataUri(svg);
    return this.uploads[id] ?? null;
  }
  download(kind: 'csv' | 'export'): { filename: string; type: string; text: string } {
    if (kind === 'csv')
      return {
        filename: 'liveloom-events.csv',
        type: 'text/csv',
        text: eventsToCsv(this.runtime.events.history()),
      };
    // Everything except connection secrets and uploaded pictures.
    const { rules, commands, wheel, rewards, drop, moderation } = this.runtime.save();
    return {
      filename: 'liveloom-backup.json',
      type: 'application/json',
      text: JSON.stringify(
        {
          app: 'LIVELOOM',
          exportedAt: new Date().toISOString(),
          rules,
          commands,
          wheel,
          rewards,
          moderation,
          drop: { ...drop, recent: [] },
          gear: this.settings.gear,
          overlays: this.overlays.map(({ token: _t, ...o }) => o),
        },
        null,
        2,
      ),
    };
  }

  // ---- requests ------------------------------------------------------------------------
  async request(method: 'GET' | 'POST', path: string, input: unknown = {}): Promise<Resp> {
    try {
      const data = method === 'GET' ? this.get(path) : await this.post(path, input);
      return { status: 200, data };
    } catch (err) {
      if (err instanceof ZodError)
        return {
          status: 400,
          data: { error: err.issues.map((i) => `${i.path.join('.') || 'value'}: ${i.message}`).join('; ') },
        };
      if (err instanceof HttpError) return { status: err.status, data: { error: err.message } };
      return { status: 500, data: { error: 'Something went wrong' } };
    }
  }

  private get(path: string): unknown {
    if (path === '/api/auth/status') return { locked: false, authed: true };
    if (path === '/api/history') {
      const h = this.runtime.state.history;
      return {
        days: { demo: lastDays(h, 'demo', 30), live: lastDays(h, 'live', 30) },
        weeks: { demo: weekly(lastDays(h, 'demo', 56)), live: weekly(lastDays(h, 'live', 56)) },
        sessions: h.sessions.slice(0, 30),
      };
    }
    if (path === '/api/library/items') return { items: this.allDecorations() };
    if (path === '/api/state') return { ...this.snapshot(), events: this.runtime.events.history() };
    throw new HttpError(404, 'Not found');
  }

  private findOverlay(id: string) {
    const o = this.overlays.find((x) => x.id === id);
    if (!o) throw new HttpError(404, 'Overlay not found');
    return o;
  }
  private async addOverlay(doc: Omit<StoredOverlay, 'token'>) {
    if (this.overlays.length >= MAX_OVERLAYS)
      throw new HttpError(409, `Limit of ${MAX_OVERLAYS} overlays reached`);
    this.checkOverlayRoom(1);
    const o = { ...doc, token: this.newToken() };
    if (this.sync) await this.cloud(() => this.sync!.putOverlay(o, this.bundle()));
    this.overlays = [...this.overlays, o];
    return o;
  }
  private setSimulator(running: boolean, intervalMs = 1500) {
    if (this.simulator) clearInterval(this.simulator);
    this.simulator = running ? setInterval(() => this.runtime.events.ingest(demoEvent()), intervalMs) : null;
  }
  private set(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
  }

  private async post(path: string, input: unknown): Promise<unknown> {
    const rt = this.runtime;
    let result: unknown = { ok: true };
    let match: RegExpMatchArray | null;
    if (path.startsWith('/api/auth/')) return { ok: true, locked: false };
    if (path === '/api/demo') result = rt.events.ingest(demoEvent(demoSchema.parse(input)));
    else if (path === '/api/simulator') {
      const s = z
        .object({ running: z.boolean(), intervalMs: z.number().int().min(250).max(30_000).optional() })
        .parse(input);
      this.setSimulator(s.running, s.intervalMs);
    } else if (path === '/api/rules') {
      const rules = z.object({ rules: z.unknown() }).parse(input).rules;
      const lim = this.level?.ruleLimit;
      if (this.sync && lim && Array.isArray(rules) && rules.length > lim)
        throw new HttpError(
          403,
          `You have reached your limit of ${lim} rules. Connect Twitch, YouTube or TikTok to raise it.`,
        );
      rt.setRules(rules);
    } else if ((match = path.match(/^\/api\/rules\/([\w-]+)\/test$/))) {
      const rule = rt.automations.getRules().find((r) => r.id === match![1]);
      if (!rule) throw new HttpError(404, 'Rule not found');
      const trigger = rule.triggers[0]!;
      const type =
        trigger.type === 'gift'
          ? 'gift'
          : trigger.type === 'like_milestone'
            ? 'like'
            : trigger.type === 'event'
              ? trigger.event
              : 'comment';
      rt.testRule(rule.id, universalEventSchema.parse(demoEvent({ type, user: 'demo_tester' })));
    } else if (path === '/api/commands')
      rt.setCommands(z.object({ commands: z.unknown() }).parse(input).commands);
    else if (path === '/api/games') rt.game(input);
    else if (path === '/api/session/reset') {
      this.setSimulator(false);
      rt.resetSession();
      this.emit({ kind: 'cleared' });
    } else if (path === '/api/restore') {
      // Check every part first so a bad file changes nothing.
      const b = z
        .object({
          app: z.literal('LIVELOOM'),
          rules: ruleListSchema,
          commands: z.unknown(),
          wheel: z.unknown(),
          rewards: z.unknown(),
          moderation: z.unknown(),
          gear: gearListSchema,
          overlays: z.array(overlaySchema).max(MAX_OVERLAYS),
        })
        .parse((input as { backup?: unknown }).backup);
      const actions = [
        { type: 'wheel.set', wheel: b.wheel },
        { type: 'rewards.set', rewards: b.rewards },
        { type: 'moderation.set', moderation: b.moderation },
      ];
      for (const a of actions) gameActionSchema.parse(a);
      rt.setRules(b.rules);
      rt.setCommands(b.commands);
      for (const a of actions) rt.game(a);
      this.set({ gear: b.gear });
      if (this.sync) {
        const lim = this.level?.overlayLimit ?? 3;
        if (b.overlays.length > lim)
          throw new HttpError(403, `This backup has ${b.overlays.length} overlays but your limit is ${lim}.`);
        const next = b.overlays.map((o) => ({
          ...o,
          token: this.overlays.find((x) => x.id === o.id)?.token ?? this.newToken(),
        }));
        for (const o of next) await this.cloud(() => this.sync!.putOverlay(o, this.bundle()));
        for (const old of this.overlays)
          if (!next.some((n) => n.id === old.id)) await this.cloud(() => this.sync!.deleteOverlay(old.id));
        this.overlays = next;
      } else this.overlays = b.overlays.map((o) => ({ ...o, token: 'local' }));
      this.overlaysSent = null;
      result = { ok: true, overlays: this.overlays.length, rules: b.rules.length };
    } else if (path === '/api/overlays/import') {
      const raw = z.object({ overlay: z.record(z.unknown()) }).parse(input).overlay;
      result = await this.addOverlay(overlaySchema.parse({ ...raw, id: uid(), updatedAt: Date.now() }));
    } else if (path === '/api/redeem') {
      const r = z.object({ key: z.string().max(200), rewardId: z.string().max(60) }).parse(input);
      result = rt.redeem(r.key, r.rewardId);
    } else if (path === '/api/destinations') {
      const list = z
        .object({
          destinations: z
            .array(
              z.object({
                id: z
                  .string()
                  .regex(/^[\w-]{1,40}$/)
                  .optional(),
                kind: z.enum(['discord', 'webhook']),
                name: z.string().trim().min(1).max(60),
                url: z.string().max(2000).optional(),
              }),
            )
            .max(20),
        })
        .parse(input).destinations;
      this.set({
        destinations: list.map((d) => {
          const id = d.id ?? uid().slice(0, 8);
          const url = d.url?.trim() || this.settings.destinations.find((x) => x.id === id)?.url || '';
          const c = checkDestinationUrl(d.kind, url);
          if (!c.ok) throw new HttpError(400, `${d.name}: ${c.reason}`);
          return { id, kind: d.kind, name: d.name, url };
        }),
      });
    } else if ((match = path.match(/^\/api\/destinations\/([\w-]+)\/test$/))) {
      const r = await this.sendTo(match[1]!, (kind) =>
        kind === 'discord'
          ? {
              username: 'LIVELOOM',
              content: 'LIVELOOM test message. This destination works.',
              allowed_mentions: { parse: [] },
            }
          : { source: 'liveloom', test: true },
      );
      this.note('test', r.name, r);
      result = r.ok ? { ok: true } : { ok: false, error: r.error };
    } else if (path === '/api/obs/config') {
      const c = z
        .object({
          host: z.string().trim().max(253),
          port: z.number().int(),
          password: z.string().max(200).optional(),
          auto: z.boolean(),
        })
        .parse(input);
      if (!validObsTarget(c.host, c.port)) throw new HttpError(400, 'That host or port is not valid.');
      this.set({
        obs: {
          host: c.host,
          port: c.port,
          auto: c.auto,
          password: c.password ?? this.settings.obs?.password ?? '',
        },
      });
    } else if (path === '/api/obs/connect') {
      const o = this.settings.obs;
      if (!o) throw new HttpError(400, 'Save the OBS address first.');
      try {
        await this.obs.connect(o.host, o.port, o.password);
        this.note('obs', 'Connected', { ok: true });
      } catch (e) {
        this.note('obs', 'Connect', { ok: false, error: this.obs.status().error ?? (e as Error).message });
      }
    } else if (path === '/api/obs/disconnect') this.obs.disconnect();
    else if (path === '/api/obs/scene') {
      const { scene } = z.object({ scene: z.string().trim().min(1).max(200) }).parse(input);
      try {
        await this.obs.setScene(scene);
      } catch (e) {
        throw new HttpError(400, (e as Error).message);
      }
    } else if (path === '/api/twitch/watch') {
      const channel = cleanChannel(z.object({ channel: z.string().max(40) }).parse(input).channel);
      if (!validChannel(channel))
        throw new HttpError(400, 'A Twitch channel name uses letters, numbers and _ (3 to 25 characters).');
      this.watching = channel;
      this.watcher.start(channel);
    } else if (path === '/api/tiktok/watch') {
      const username = cleanTikTok(z.object({ username: z.string().max(40) }).parse(input).username);
      if (!validTikTok(username))
        throw new HttpError(400, 'A TikTok user name uses letters, numbers, _ and . (2 to 24 characters).');
      this.tiktok = username;
      this.helper.start(username);
    } else if (path === '/api/tiktok/stop') {
      this.tiktok = '';
      this.helper.stop();
    } else if (path === '/api/twitch/stop') {
      this.watching = '';
      this.watcher.stop();
    } else if (path === '/api/gear')
      this.set({ gear: gearListSchema.parse(z.object({ gear: z.unknown() }).parse(input).gear) });
    else if (path === '/api/library/favourite') {
      const f = z.object({ id: z.string().max(60), on: z.boolean() }).parse(input);
      const set = new Set(this.settings.library.favourites);
      if (f.on) set.add(f.id);
      else set.delete(f.id);
      this.set({ library: { ...this.settings.library, favourites: [...set].slice(0, 500) } });
    } else if (path === '/api/library/collections') {
      const c = z
        .object({
          collections: z
            .array(
              z.object({
                id: z.string().regex(/^[\w-]{1,40}$/),
                name: z.string().trim().min(1).max(60),
                items: z.array(z.string().max(60)).max(200),
              }),
            )
            .max(30),
        })
        .parse(input).collections;
      this.set({ library: { ...this.settings.library, collections: c } });
    } else if (path === '/api/library/use') {
      const u = z.object({ id: z.string().max(60), overlayId: z.string().max(60) }).parse(input);
      const o = this.findOverlay(u.overlayId);
      const item = this.allDecorations().find((d) => d.id === u.id);
      const src = item && this.fileDataUri(item.id);
      if (!item || !src) throw new HttpError(404, 'Decoration not found');
      if (o.elements.length >= 100) throw new HttpError(409, 'This overlay already has 100 layers.');
      const el = createElement('image', uid(), o);
      const scale = Math.min(1, (o.width * 0.6) / item.width, (o.height * 0.6) / item.height);
      el.name = item.name;
      el.w = Math.max(10, Math.round(item.width * scale));
      el.h = Math.max(10, Math.round(item.height * scale));
      el.x = Math.round((o.width - el.w) / 2);
      el.y = Math.round((o.height - el.h) / 2);
      el.props.src = src;
      const next = { ...o, elements: [...o.elements, el], updatedAt: Date.now() };
      overlaySchema.parse(next);
      this.overlays = this.overlays.map((x) => (x === o ? next : x));
      this.pushOverlay(o.id);
      result = { ok: true, elementId: el.id };
    } else if (path === '/api/library/upload') {
      const u = z
        .object({
          name: z.string().trim().min(1).max(80),
          category: z.enum(CATEGORIES),
          tags: z.array(z.string().trim().min(1).max(30)).max(10),
          data: z.string().max(Math.ceil(MAX_UPLOAD_BYTES * 1.4)),
        })
        .parse(input);
      if (this.settings.library.uploads.length >= 100)
        throw new HttpError(409, 'Limit of 100 uploads reached.');
      let bytes: Uint8Array;
      try {
        bytes = Uint8Array.from(atob(u.data), (c) => c.charCodeAt(0));
      } catch {
        throw new HttpError(400, 'The file could not be read.');
      }
      const used = Object.values(this.uploads).reduce((a, s) => a + s.length * 0.75, 0);
      if (used + bytes.length > MAX_UPLOAD_TOTAL)
        throw new HttpError(409, 'Upload storage is full (2.5 MB in the browser version).');
      const checked = checkImage(bytes);
      if (!checked.ok) throw new HttpError(400, checked.error);
      const id = `up-${uid().slice(0, 12)}`;
      this.uploads[id] = `data:${MIME_BY_KIND[checked.kind]};base64,${u.data}`;
      const item = {
        id,
        name: u.name,
        category: u.category,
        tags: [...new Set([u.category, 'upload', ...u.tags])].slice(0, 10),
        colors: ['#8b5cf6', '#22d3ee'] as [string, string],
        width: checked.width,
        height: checked.height,
        source: 'upload' as const,
        license: 'Uploaded by you. You are responsible for having the right to use it.',
        order: 1000 + this.settings.library.uploads.length,
        ext: checked.kind,
      };
      this.set({ library: { ...this.settings.library, uploads: [...this.settings.library.uploads, item] } });
      result = item;
    } else if (path === '/api/library/delete') {
      const { id } = z.object({ id: z.string().max(60) }).parse(input);
      const up = this.settings.library.uploads.find((x) => x.id === id);
      if (!up) throw new HttpError(404, 'Only your own uploads can be removed.');
      delete this.uploads[id];
      this.set({
        library: {
          favourites: this.settings.library.favourites.filter((x) => x !== id),
          collections: this.settings.library.collections.map((c) => ({
            ...c,
            items: c.items.filter((x) => x !== id),
          })),
          uploads: this.settings.library.uploads.filter((x) => x !== up),
        },
      });
    } else if (path === '/api/overlays') {
      const { template } = z
        .object({ template: z.enum(TEMPLATES.map((t) => t.id) as [TemplateId, ...TemplateId[]]) })
        .parse(input);
      result = await this.addOverlay(fromTemplate(template, uid(), Date.now()));
    } else if ((match = path.match(/^\/api\/overlays\/([\w-]+)(\/duplicate|\/delete|\/link)?$/))) {
      const o = this.findOverlay(match[1]!);
      if (match[2] === '/duplicate') {
        const { token: _t, ...doc } = o;
        result = await this.addOverlay({
          ...structuredClone(doc),
          id: uid(),
          name: `${o.name} copy`.slice(0, 80),
          updatedAt: Date.now(),
        });
      } else if (match[2] === '/delete') {
        if (this.sync) await this.cloud(() => this.sync!.deleteOverlay(o.id));
        this.overlays = this.overlays.filter((x) => x !== o);
      } else if (match[2] === '/link') {
        const b = z
          .object({ mode: z.enum(LINK_MODES), channel: z.string().max(40).default('') })
          .parse(input);
        const channel = b.mode === 'helper' ? cleanTikTok(b.channel) : cleanChannel(b.channel);
        if (b.mode === 'twitch' && !validChannel(channel))
          throw new HttpError(400, 'Enter the Twitch channel this link should read.');
        if (b.mode === 'helper' && !validTikTok(channel))
          throw new HttpError(400, 'Enter the TikTok user name this link should watch.');
        const { token: _t, ...doc } = o;
        const { rules, commands, wheel } = rt.save();
        const link: OverlayLink = {
          v: 1,
          o: doc,
          mode: b.mode,
          channel: b.mode === 'twitch' || b.mode === 'helper' ? channel : '',
          ...(b.mode === 'studio' ? {} : { saved: { rules, commands, wheel } }),
        };
        const url = new URL('overlay.html', this.base());
        if (this.sync) {
          // The design stays in the account; the link is only an id and a key.
          const q = new URLSearchParams({ o: o.id, k: o.token, m: b.mode });
          if (b.mode === 'twitch' || b.mode === 'helper') q.set('c', channel);
          url.hash = q.toString();
        } else url.hash = await encodeLink(link);
        result = { url: url.toString(), length: url.toString().length };
      } else {
        const doc = overlaySchema.parse(input);
        if (doc.id !== o.id) throw new HttpError(400, 'Overlay id mismatch');
        const next = { ...doc, updatedAt: Date.now(), token: o.token };
        if (this.sync) await this.cloud(() => this.sync!.putOverlay(next, this.bundle()));
        this.overlays = this.overlays.map((x) => (x === o ? next : x));
        this.pushOverlay(o.id);
        result = next;
      }
    } else throw new HttpError(404, 'Not found');
    this.changed();
    return result;
  }

  close(save = true) {
    clearInterval(this.ticker);
    this.setSimulator(false);
    this.watcher.stop();
    this.helper.stop();
    this.obs.disconnect();
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (save) this.persist();
    this.closed = true;
    this.bridge?.close();
    if (this.pushTimer) clearTimeout(this.pushTimer);
  }
}

function safeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem('liveloom.probe', '1');
    s.removeItem('liveloom.probe');
    return s;
  } catch {
    return null;
  }
}

let instance: LocalBackend | null = null;
export const local = () => (instance ??= new LocalBackend({ cloud: sharedCloud() ?? undefined }));
