import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { z, ZodError } from 'zod';
import { Runtime } from '../core/runtime.ts';
import { giveawayView } from '../core/games/giveaway.ts';
import { shopView } from '../core/games/shop.ts';
import { demoEvent } from '../core/events/simulator.ts';
import { eventTypeSchema, platformSchema, universalEventSchema } from '../core/events/schema.ts';
import { overlaySchema, type StoredOverlay } from '../core/overlays/schema.ts';
import { fromTemplate, TEMPLATES, type TemplateId } from '../core/overlays/templates.ts';
import { eventsToCsv } from '../core/csv.ts';
import { newToken, Store, defaultSettings, type Settings } from './store.ts';
import { Lock } from './lock.ts';
import { ObsClient, validObsTarget } from './integrations/obs.ts';
import { TwitchConnector } from './integrations/twitch.ts';
import { postJson } from './integrations/outbound.ts';
import { checkDestinationUrl } from '../core/net/safeUrl.ts';
import { sanitizeDiscord } from '../core/chat/outgoing.ts';
import type { Effect } from '../core/runtime.ts';
import {
  CATEGORIES,
  builtInCatalog,
  renderBuiltIn,
  svgDataUri,
  type Decoration,
} from '../core/library/catalog.ts';
import { checkImage, MIME_BY_KIND, MAX_UPLOAD_BYTES } from '../core/library/upload.ts';
import { gearListSchema } from '../core/gear.ts';
import { createElement } from '../core/overlays/templates.ts';
import { lastDays, weekly } from '../core/history.ts';
import { statSync } from 'node:fs';

const MAX_BODY = 5_000_000;
const MAX_OVERLAYS = 50;
const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
};
const ASSETS = new Set(['app.js', 'overlay.js', 'app.css', 'logo.svg', 'manifest.webmanifest']);
export const APP_ROUTES = [
  '/',
  '/platforms',
  '/obs',
  '/app',
  '/app/studio',
  '/app/automations',
  '/app/overlays',
  '/app/games',
  '/app/simulator',
  '/app/tools',
  '/app/analytics',
  '/app/rewards',
  '/app/library',
  '/app/gear',
  '/app/integrations',
  '/app/account',
  '/app/settings',
  '/features',
  '/pricing',
  '/about',
  '/help',
  '/contact',
];
const MAX_UPLOAD_TOTAL = 50 * 1024 * 1024;
const COOKIE = 'liveloom_session';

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

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const safeHost = (u: string) => {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
};

export function createApp(options: {
  dataDir: string;
  distDir: string;
  /** Tests point the Twitch connector at a fake server. Real use leaves this out. */
  twitchUrls?: { id: string; api: string; ws: string };
  twitchPollMs?: number;
}) {
  const store = new Store(options.dataDir);
  const data = store.load();
  const runtime = new Runtime(data.saved, (max) => randomInt(max));
  let overlays: StoredOverlay[] = data.overlays;
  let settings: Settings = data.settings ?? defaultSettings();
  let simulator: NodeJS.Timeout | null = null;
  const catalog = builtInCatalog();
  const uploadsDir = join(options.dataDir, 'uploads');
  const lock = new Lock(settings.lock, (r) => {
    settings = { ...settings, lock: r };
    changed();
  });
  const cookieOf = (req: IncomingMessage) =>
    (req.headers.cookie ?? '')
      .split(';')
      .map((c) => c.trim().split('='))
      .find(([k]) => k === COOKIE)?.[1];

  // ---- persistence and broadcast -------------------------------------------------
  let saveTimer: NodeJS.Timeout | null = null;
  let pushTimer: NodeJS.Timeout | null = null;
  const persist = () => {
    saveTimer = null;
    store.write({ version: 1, saved: runtime.save(), overlays, settings });
  };
  let closed = false;
  const changed = () => {
    if (closed) return;
    saveTimer ??= setTimeout(() => {
      try {
        persist();
      } catch (e) {
        console.error('Save failed:', e);
      }
    }, 300);
    pushTimer ??= setTimeout(() => {
      pushTimer = null;
      push();
    }, 100);
  };

  const studios = new Set<WebSocket>();
  const sources = new Map<WebSocket, string>();
  const send = (ws: WebSocket, msg: unknown) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 20_000_000) ws.terminate();
    else ws.send(JSON.stringify(msg));
  };

  // ---- integrations ----------------------------------------------------------------
  const activity: { at: number; kind: string; target: string; ok: boolean; error?: string }[] = [];
  const note = (kind: string, target: string, r: { ok: boolean; error?: string }) => {
    activity.unshift({ at: Date.now(), kind, target, ok: r.ok, error: r.ok ? undefined : r.error });
    activity.length = Math.min(activity.length, 40);
    changed();
  };
  const obs = new ObsClient(() => changed());
  const twitchSettings = () => settings.twitch;
  const twitch = new TwitchConnector({
    urls: options.twitchUrls,
    pollMs: options.twitchPollMs,
    tokens: settings.twitch?.tokens ?? null,
    save: (tokens) => {
      if (settings.twitch) settings = { ...settings, twitch: { ...settings.twitch, tokens } };
      try {
        persist();
      } catch (e) {
        console.error('Save failed:', e);
      }
    },
    onEvent: (e) => runtime.events.ingest(e),
    onChange: () => changed(),
  });
  const hookToken = () => {
    if (!settings.hookToken) settings = { ...settings, hookToken: newToken() };
    return settings.hookToken;
  };
  const sendTimes = new Map<string, number[]>();
  const allowed = (key: string) => {
    const now = Date.now();
    const recent = (sendTimes.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 20) return false;
    recent.push(now);
    sendTimes.set(key, recent);
    return true;
  };
  const sendTo = async (id: string, build: (kind: 'discord' | 'webhook') => unknown) => {
    const d = settings.destinations.find((x) => x.id === id);
    if (!d) return { ok: false as const, error: 'That destination no longer exists.', name: id };
    if (!allowed(d.id))
      return { ok: false as const, error: 'Sending paused: more than 20 a minute.', name: d.name };
    const r = await postJson(d.kind, d.url, build(d.kind));
    return { ...r, name: d.name };
  };
  async function dispatch(effect: Effect) {
    if (effect.kind === 'chat') {
      if (effect.platform !== 'twitch') return;
      if (!twitch.status().canSendChat)
        return note('chat', 'Twitch', { ok: false, error: 'Twitch chat is not connected.' });
      return note('chat', 'Twitch', await twitch.sendChat(effect.text));
    }
    if (effect.kind !== 'outbound') return;
    const a = effect.action;
    if (a.type === 'obs_scene') {
      try {
        await obs.setScene(a.scene);
        return note('obs', a.scene, { ok: true });
      } catch (e) {
        return note('obs', a.scene, { ok: false, error: (e as Error).message });
      }
    }
    if (a.type === 'discord' || a.type === 'webhook') {
      const r = await sendTo(a.destination, () =>
        a.type === 'discord'
          ? { username: 'LIVELOOM', content: sanitizeDiscord(a.message), allowed_mentions: { parse: [] } }
          : { source: 'liveloom', rule: effect.event.rule, event: effect.event },
      );
      return note(a.type, r.name, r);
    }
  }

  const startedAt = Date.now();
  const health = () => {
    let dataBytes = 0;
    try {
      dataBytes = statSync(join(options.dataDir, 'state.json')).size;
    } catch {}
    return {
      version: '0.4.0',
      node: process.version,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      dataBytes,
      overlays: overlays.length,
      rules: runtime.automations.getRules().length,
      uploads: settings.library.uploads.length,
      studioTabs: studios.size,
      browserSources: sources.size,
      eventsInMemory: runtime.events.history().length,
      recentErrors: runtime.events.errors.slice(-5),
    };
  };

  /** What overlays may see: display data only, never rules, tokens or transactions. */
  const live = () => ({
    stats: runtime.stats,
    counters: runtime.counters,
    subathon: runtime.state.subathon,
    likeathon: runtime.state.likeathon,
    wheel: runtime.state.wheel,
    lastSpin: runtime.lastSpin,
    raffle: giveawayView(runtime.state.giveaway),
    shop: shopView(runtime.state.shop),
    now: Date.now(),
  });
  let overlaysSent: StoredOverlay[] | null = null;
  let overlaysDirty = false;
  const snapshot = () => ({
    ...live(),
    giveaway: runtime.state.giveaway,
    shopAdmin: runtime.state.shop,
    rules: runtime.automations.getRules(),
    executions: runtime.automations.history.slice(0, 50),
    commands: runtime.bot.commands,
    replies: runtime.replies,
    overlays,
    simulating: simulator !== null,
    leaderboard: { demo: runtime.points.leaderboard('demo'), live: runtime.points.leaderboard('live') },
    standings: { demo: runtime.points.standings('demo', 25), live: runtime.points.standings('live', 25) },
    transactions: runtime.points.transactions.slice(0, 30),
    errors: runtime.events.errors.slice(-10),
    moderation: runtime.state.moderation,
    hiddenCount: runtime.hiddenCount,
    health: health(),
    drop: runtime.state.drop,
    challenges: runtime.state.challenges,
    rewards: runtime.state.rewards,
    redemptions: runtime.state.redemptions.slice(0, 50),
    gear: settings.gear,
    library: {
      favourites: settings.library.favourites,
      collections: settings.library.collections,
      uploads: settings.library.uploads,
    },
    lockEnabled: lock.enabled,
    hookPath: `/hooks/${hookToken()}`,
    integrations: {
      // Secrets (addresses, passwords, tokens) never leave this machine's server.
      destinations: settings.destinations.map((d) => ({
        id: d.id,
        kind: d.kind,
        name: d.name,
        host: safeHost(d.url),
      })),
      obs: {
        ...obs.status(),
        config: settings.obs
          ? {
              host: settings.obs.host,
              port: settings.obs.port,
              auto: settings.obs.auto,
              hasPassword: settings.obs.password !== '',
            }
          : null,
      },
      twitch: { ...twitch.status(), clientId: twitchSettings()?.clientId ?? '' },
      activity,
    },
  });
  const push = () => {
    let state: Partial<ReturnType<typeof snapshot>> | null = studios.size ? snapshot() : null;
    if (state && !overlaysDirty && overlaysSent === overlays) delete state.overlays;
    else if (state) {
      overlaysSent = overlays;
      overlaysDirty = false;
    }
    studios.forEach((ws) => send(ws, { kind: 'state', state }));
    const l = live();
    sources.forEach((_, ws) => send(ws, { kind: 'live', live: l }));
  };
  const pushOverlay = (id: string) =>
    sources.forEach((oid, ws) => {
      if (oid !== id) return;
      const o = overlays.find((x) => x.id === id);
      if (o) {
        const { token: _, ...doc } = o;
        send(ws, { kind: 'overlay', overlay: doc });
      } else ws.close(4004, 'removed');
    });

  runtime.events.subscribe((event) => {
    studios.forEach((ws) => send(ws, { kind: 'event', event }));
    changed();
  });
  runtime.onEffect((effect) => {
    // Outbound and chat effects carry event details meant for Discord, OBS or chat only.
    if (effect.kind === 'outbound' || effect.kind === 'chat') {
      void dispatch(effect).catch((e) => console.error('Dispatch failed:', e));
      return;
    }
    [...studios, ...sources.keys()].forEach((ws) => send(ws, { kind: 'effect', effect }));
    changed();
  });
  const ticker = setInterval(() => runtime.tick(), 1000);

  const setSimulator = (running: boolean, intervalMs = 1500) => {
    if (simulator) clearInterval(simulator);
    simulator = running ? setInterval(() => runtime.events.ingest(demoEvent()), intervalMs) : null;
  };

  // ---- request security ----------------------------------------------------------
  const port = () => (server.address() as { port: number }).port;
  const hosts = () => [`127.0.0.1:${port()}`, `localhost:${port()}`];
  /** Rejects DNS rebinding (unknown Host) and cross-site requests (foreign Origin). */
  const trusted = (req: IncomingMessage, needOrigin: boolean) => {
    const host = req.headers.host ?? '';
    if (!hosts().includes(host)) return false;
    const origin = req.headers.origin;
    return origin === undefined ? !needOrigin : origin === `http://${host}`;
  };

  let windowStart = 0,
    writes = 0;
  const rateLimit = () => {
    const now = Date.now();
    if (now - windowStart > 1000) {
      windowStart = now;
      writes = 0;
    }
    if (++writes > 60) throw new HttpError(429, 'Too many requests. Slow down.');
  };

  const headers = (res: ServerResponse) => {
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; img-src 'self' https: data:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; connect-src 'self' https://fortnite-api.com ws://${hosts()[0]} ws://${hosts()[1]}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
  };
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const body = async (req: IncomingMessage): Promise<unknown> => {
    if (!req.headers['content-type']?.startsWith('application/json'))
      throw new HttpError(415, 'Send application/json');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > MAX_BODY) throw new HttpError(413, 'Request too large');
      chunks.push(chunk as Buffer);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    } catch {
      throw new HttpError(400, 'Invalid JSON');
    }
  };

  const findOverlay = (id: string) => {
    const o = overlays.find((x) => x.id === id);
    if (!o) throw new HttpError(404, 'Overlay not found');
    return o;
  };
  const addOverlay = (doc: Omit<StoredOverlay, 'token'>) => {
    if (overlays.length >= MAX_OVERLAYS)
      throw new HttpError(409, `Limit of ${MAX_OVERLAYS} overlays reached`);
    const o = { ...doc, token: newToken() };
    overlays = [...overlays, o];
    return o;
  };

  const allDecorations = (): Decoration[] => [
    ...catalog,
    ...settings.library.uploads.map(({ ext: _e, ...d }) => d),
  ];
  async function decorationFile(id: string) {
    const svg = renderBuiltIn(id);
    if (svg) return { type: 'image/svg+xml', ext: 'svg', bytes: Buffer.from(svg) };
    const up = settings.library.uploads.find((x) => x.id === id);
    if (!up) return null;
    try {
      return {
        type: MIME_BY_KIND[up.ext],
        ext: up.ext === 'jpeg' ? 'jpg' : up.ext,
        bytes: await readFile(join(uploadsDir, `${up.id}.${up.ext}`)),
      };
    } catch {
      return null;
    }
  }

  async function auth(
    req: IncomingMessage,
    res: ServerResponse,
    path: string,
    input: unknown,
    authed: boolean,
  ) {
    const pw = z
      .object({ password: z.string().max(200), current: z.string().max(200).optional() })
      .partial({ password: true })
      .parse(input);
    const cookie = (v: string, age: number) =>
      res.setHeader('Set-Cookie', `${COOKIE}=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`);
    if (path === '/api/auth/login') {
      const r = await lock.login(pw.password ?? '');
      if ('error' in r) throw new HttpError(r.wait ? 429 : 401, r.error);
      cookie(r.token, 43_200);
    } else if (path === '/api/auth/logout') {
      lock.logout(cookieOf(req));
      cookie('', 0);
    } else if (path === '/api/auth/set' || path === '/api/auth/remove') {
      if (!authed) throw new HttpError(401, 'locked');
      try {
        if (path === '/api/auth/set') {
          await lock.set(pw.password ?? '', pw.current);
          const r = await lock.login(pw.password ?? '');
          if ('token' in r) cookie(r.token, 43_200);
        } else {
          await lock.remove(pw.password ?? '');
          cookie('', 0);
        }
      } catch (e) {
        throw new HttpError(400, (e as Error).message);
      }
    } else throw new HttpError(404, 'Not found');
    changed();
    return json(res, 200, { ok: true, locked: lock.enabled });
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const method = req.method ?? 'GET';
    const authed = lock.valid(cookieOf(req));
    if (method === 'GET' && path === '/api/auth/status')
      return json(res, 200, { locked: lock.enabled, authed });
    if (!authed && !path.startsWith('/api/auth/')) throw new HttpError(401, 'locked');
    if (method === 'GET') {
      let m: RegExpMatchArray | null;
      if (path === '/api/history') {
        const h = runtime.state.history;
        return json(res, 200, {
          days: { demo: lastDays(h, 'demo', 30), live: lastDays(h, 'live', 30) },
          weeks: { demo: weekly(lastDays(h, 'demo', 56)), live: weekly(lastDays(h, 'live', 56)) },
          sessions: h.sessions.slice(0, 30),
        });
      }
      if (path === '/api/export') {
        // Everything except secrets: no tokens, passwords, destination addresses or sign-in data.
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Disposition': 'attachment; filename="liveloom-backup.json"',
        });
        const { rules, commands, wheel, rewards, drop, moderation } = runtime.save();
        return res.end(
          JSON.stringify(
            {
              app: 'LIVELOOM',
              exportedAt: new Date().toISOString(),
              rules,
              commands,
              wheel,
              rewards,
              moderation,
              drop: { ...drop, recent: [] },
              gear: settings.gear,
              overlays: overlays.map(({ token: _t, ...o }) => o),
            },
            null,
            2,
          ),
        );
      }
      if (path === '/api/library/items') return json(res, 200, { items: allDecorations() });
      if ((m = path.match(/^\/api\/library\/file\/([\w-]+)$/))) {
        const f = await decorationFile(m[1]!);
        if (!f) throw new HttpError(404, 'Not found');
        const download = new URL(req.url ?? '', 'http://local').searchParams.has('download');
        res.writeHead(200, {
          'Content-Type': f.type,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          ...(download ? { 'Content-Disposition': `attachment; filename="${m[1]}.${f.ext}"` } : {}),
        });
        return res.end(f.bytes);
      }
      if (path === '/api/state') return json(res, 200, { ...snapshot(), events: runtime.events.history() });
      if (path === '/api/events.csv') {
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="liveloom-events.csv"',
        });
        return res.end(eventsToCsv(runtime.events.history()));
      }
      throw new HttpError(404, 'Not found');
    }
    if (method !== 'POST') throw new HttpError(405, 'Method not allowed');
    rateLimit();
    const input = await body(req);
    let result: unknown = { ok: true };
    let match: RegExpMatchArray | null;
    if (path.startsWith('/api/auth/')) return auth(req, res, path, input, authed);
    if (path === '/api/demo') result = runtime.events.ingest(demoEvent(demoSchema.parse(input)));
    else if (path === '/api/simulator') {
      const s = z
        .object({ running: z.boolean(), intervalMs: z.number().int().min(250).max(30_000).optional() })
        .parse(input);
      setSimulator(s.running, s.intervalMs);
    } else if (path === '/api/rules') runtime.setRules(z.object({ rules: z.unknown() }).parse(input).rules);
    else if ((match = path.match(/^\/api\/rules\/([\w-]+)\/test$/))) {
      const rule = runtime.automations.getRules().find((r) => r.id === match![1]);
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
      runtime.testRule(rule.id, universalEventSchema.parse(demoEvent({ type, user: 'demo_tester' })));
    } else if (path === '/api/commands')
      runtime.setCommands(z.object({ commands: z.unknown() }).parse(input).commands);
    else if (path === '/api/games') runtime.game(input);
    else if (path === '/api/session/reset') {
      setSimulator(false);
      runtime.resetSession();
      studios.forEach((ws) => send(ws, { kind: 'cleared' }));
    } else if (path === '/api/overlays/import') {
      const raw = z.object({ overlay: z.record(z.unknown()) }).parse(input).overlay;
      result = addOverlay(overlaySchema.parse({ ...raw, id: randomUUID(), updatedAt: Date.now() }));
    } else if (path === '/api/redeem') {
      const r = z.object({ key: z.string().max(200), rewardId: z.string().max(60) }).parse(input);
      result = runtime.redeem(r.key, r.rewardId);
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
      settings = {
        ...settings,
        destinations: list.map((d) => {
          const id = d.id ?? randomUUID().slice(0, 8);
          const url = d.url?.trim() || settings.destinations.find((x) => x.id === id)?.url || '';
          const c = checkDestinationUrl(d.kind, url);
          if (!c.ok) throw new HttpError(400, `${d.name}: ${c.reason}`);
          return { id, kind: d.kind, name: d.name, url };
        }),
      };
    } else if ((match = path.match(/^\/api\/destinations\/([\w-]+)\/test$/))) {
      const r = await sendTo(match[1]!, (kind) =>
        kind === 'discord'
          ? {
              username: 'LIVELOOM',
              content: 'LIVELOOM test message. This destination works.',
              allowed_mentions: { parse: [] },
            }
          : { source: 'liveloom', test: true },
      );
      note('test', r.name, r);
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
      settings = {
        ...settings,
        obs: {
          host: c.host,
          port: c.port,
          auto: c.auto,
          password: c.password ?? settings.obs?.password ?? '',
        },
      };
    } else if (path === '/api/obs/connect') {
      if (!settings.obs) throw new HttpError(400, 'Save the OBS address first.');
      try {
        await obs.connect(settings.obs.host, settings.obs.port, settings.obs.password);
        note('obs', 'Connected', { ok: true });
      } catch (e) {
        note('obs', 'Connect', { ok: false, error: obs.status().error ?? (e as Error).message });
      }
    } else if (path === '/api/obs/disconnect') obs.disconnect();
    else if (path === '/api/obs/scene') {
      const { scene } = z.object({ scene: z.string().trim().min(1).max(200) }).parse(input);
      try {
        await obs.setScene(scene);
      } catch (e) {
        throw new HttpError(400, (e as Error).message);
      }
    } else if (path === '/api/twitch/client') {
      const { clientId } = z.object({ clientId: z.string().trim().max(64) }).parse(input);
      settings = {
        ...settings,
        twitch: { clientId, tokens: settings.twitch?.clientId === clientId ? settings.twitch.tokens : null },
      };
    } else if (path === '/api/twitch/signin') {
      if (!settings.twitch?.clientId) throw new HttpError(400, 'Enter your Twitch client id first.');
      await twitch.signIn(settings.twitch.clientId);
    } else if (path === '/api/twitch/signout') await twitch.signOut();
    else if (path === '/api/twitch/reconnect') {
      twitch.stop();
      twitch.start();
    } else if (path === '/api/hook/new') settings = { ...settings, hookToken: newToken() };
    else if (path === '/api/gear')
      settings = {
        ...settings,
        gear: gearListSchema.parse(z.object({ gear: z.unknown() }).parse(input).gear),
      };
    else if (path === '/api/library/favourite') {
      const f = z.object({ id: z.string().max(60), on: z.boolean() }).parse(input);
      const set = new Set(settings.library.favourites);
      if (f.on) set.add(f.id);
      else set.delete(f.id);
      settings = { ...settings, library: { ...settings.library, favourites: [...set].slice(0, 500) } };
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
      settings = { ...settings, library: { ...settings.library, collections: c } };
    } else if (path === '/api/library/use') {
      const u = z.object({ id: z.string().max(60), overlayId: z.string().max(60) }).parse(input);
      const o = findOverlay(u.overlayId);
      const item = allDecorations().find((d) => d.id === u.id);
      const f = item && (await decorationFile(item.id));
      if (!item || !f) throw new HttpError(404, 'Decoration not found');
      if (o.elements.length >= 100) throw new HttpError(409, 'This overlay already has 100 layers.');
      const el = createElement('image', randomUUID(), o);
      const scale = Math.min(1, (o.width * 0.6) / item.width, (o.height * 0.6) / item.height);
      el.name = item.name;
      el.w = Math.max(10, Math.round(item.width * scale));
      el.h = Math.max(10, Math.round(item.height * scale));
      el.x = Math.round((o.width - el.w) / 2);
      el.y = Math.round((o.height - el.h) / 2);
      el.props.src =
        f.type === 'image/svg+xml'
          ? svgDataUri(f.bytes.toString())
          : `data:${f.type};base64,${f.bytes.toString('base64')}`;
      const next = { ...o, elements: [...o.elements, el], updatedAt: Date.now() };
      overlaySchema.parse(next);
      overlays = overlays.map((x) => (x === o ? next : x));
      pushOverlay(o.id);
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
      if (settings.library.uploads.length >= 100) throw new HttpError(409, 'Limit of 100 uploads reached.');
      const bytes = Buffer.from(u.data, 'base64');
      const used = (
        await Promise.all(
          settings.library.uploads.map(
            async (x) =>
              (await readFile(join(uploadsDir, `${x.id}.${x.ext}`)).catch(() => Buffer.alloc(0))).length,
          ),
        )
      ).reduce((a, b) => a + b, 0);
      if (used + bytes.length > MAX_UPLOAD_TOTAL) throw new HttpError(409, 'Upload storage is full (50 MB).');
      const checked = checkImage(bytes);
      if (!checked.ok) throw new HttpError(400, checked.error);
      const id = `up-${randomUUID().slice(0, 12)}`;
      await mkdir(uploadsDir, { recursive: true, mode: 0o700 });
      await writeFile(join(uploadsDir, `${id}.${checked.kind}`), bytes, { mode: 0o600 });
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
        order: 1000 + settings.library.uploads.length,
        ext: checked.kind,
      };
      settings = {
        ...settings,
        library: { ...settings.library, uploads: [...settings.library.uploads, item] },
      };
      result = item;
    } else if (path === '/api/library/delete') {
      const { id } = z.object({ id: z.string().max(60) }).parse(input);
      const up = settings.library.uploads.find((x) => x.id === id);
      if (!up) throw new HttpError(404, 'Only your own uploads can be removed.');
      await rm(join(uploadsDir, `${up.id}.${up.ext}`), { force: true });
      settings = {
        ...settings,
        library: {
          favourites: settings.library.favourites.filter((x) => x !== id),
          collections: settings.library.collections.map((c) => ({
            ...c,
            items: c.items.filter((x) => x !== id),
          })),
          uploads: settings.library.uploads.filter((x) => x !== up),
        },
      };
    } else if (path === '/api/overlays') {
      const { template } = z
        .object({ template: z.enum(TEMPLATES.map((t) => t.id) as [TemplateId, ...TemplateId[]]) })
        .parse(input);
      result = addOverlay(fromTemplate(template, randomUUID(), Date.now()));
    } else if ((match = path.match(/^\/api\/overlays\/([\w-]+)(\/duplicate|\/delete|\/new-url)?$/))) {
      const o = findOverlay(match[1]!);
      if (match[2] === '/duplicate') {
        const { token: _, ...doc } = o;
        result = addOverlay({
          ...structuredClone(doc),
          id: randomUUID(),
          name: `${o.name} copy`.slice(0, 80),
          updatedAt: Date.now(),
        });
      } else if (match[2] === '/delete') {
        overlays = overlays.filter((x) => x !== o);
        pushOverlay(o.id);
      } else if (match[2] === '/new-url') {
        o.token = newToken();
        overlaysDirty = true;
        sources.forEach((id, ws) => {
          if (id === o.id) ws.close(4001, 'url changed');
        });
        result = o;
      } else {
        const doc = overlaySchema.parse(input);
        if (doc.id !== o.id) throw new HttpError(400, 'Overlay id mismatch');
        const next = { ...doc, updatedAt: Date.now(), token: o.token };
        overlays = overlays.map((x) => (x === o ? next : x));
        pushOverlay(o.id);
        result = next;
      }
    } else throw new HttpError(404, 'Not found');
    changed();
    return json(res, 200, result);
  }

  /** A local trigger for the person's own tools (a script, a stream deck). Needs the secret address and sends a custom event. */
  async function incomingHook(req: IncomingMessage, res: ServerResponse, token: string) {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    if (!settings.hookToken || !sameToken(settings.hookToken, token)) throw new HttpError(404, 'Not found');
    rateLimit();
    const b = z
      .object({
        type: eventTypeSchema.default('custom'),
        user: z.string().trim().min(1).max(60).default('Webhook'),
        message: z.string().max(500).optional(),
        count: z.number().int().min(0).max(1_000_000).optional(),
      })
      .parse(await body(req));
    const e = universalEventSchema.parse({
      id: `hook-${randomUUID()}`,
      platform: 'custom',
      type: b.type,
      source: 'live',
      timestamp: new Date().toISOString(),
      user: { name: b.user },
      message: b.message,
      count: b.count,
      metadata: { via: 'incoming webhook' },
    });
    runtime.events.ingest(e);
    changed();
    return json(res, 200, { ok: true, id: e.id });
  }

  async function file(res: ServerResponse, name: string, status = 200) {
    try {
      const content = await readFile(join(options.distDir, name));
      res.writeHead(status, { 'Content-Type': MIME[name.split('.').pop()!]! });
      res.end(content);
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      res.end('The interface is not built yet. Run: npm run build');
    }
  }

  const server = createServer((req, res) => {
    headers(res);
    const handle = async () => {
      const path = new URL(req.url ?? '/', 'http://local').pathname;
      if (!trusted(req, false)) throw new HttpError(403, 'Forbidden');
      if (path.startsWith('/api/')) return api(req, res, path);
      if (path.startsWith('/hooks/')) return incomingHook(req, res, path.slice(7));
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      if (path.startsWith('/o/')) return file(res, 'overlay.html');
      if (ASSETS.has(path.slice(1))) return file(res, path.slice(1));
      return file(
        res,
        'index.html',
        APP_ROUTES.includes(path) || /^\/app\/overlays\/[\w-]+$/.test(path) ? 200 : 404,
      );
    };
    handle().catch((err) => {
      if (err instanceof ZodError)
        return json(res, 400, {
          error: err.issues.map((i) => `${i.path.join('.') || 'value'}: ${i.message}`).join('; '),
        });
      if (err instanceof HttpError) return json(res, err.status, { error: err.message });
      console.error(err);
      return json(res, 500, { error: 'Something went wrong' });
    });
  });

  // ---- websockets ----------------------------------------------------------------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const sameToken = (a: string, b: string) =>
    a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  server.on('upgrade', (req, socket, head) => {
    const deny = () => {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    };
    socket.on('error', () => socket.destroy());
    const url = URL.canParse(req.url ?? '', 'http://local') ? new URL(req.url ?? '', 'http://local') : null;
    if (!url) return deny();
    if (url.pathname === '/ws/studio') {
      if (!trusted(req, true) || !lock.valid(cookieOf(req))) return deny();
      wss.handleUpgrade(req, socket, head, (ws) => {
        studios.add(ws);
        ws.on('error', () => ws.terminate());
        ws.on('close', () => studios.delete(ws));
        send(ws, { kind: 'hello', state: snapshot(), events: runtime.events.history() });
      });
    } else if (url.pathname === '/ws/overlay') {
      const token = url.searchParams.get('token') ?? '';
      const overlay = overlays.find((o) => sameToken(o.token, token));
      if (!trusted(req, false) || !overlay) return deny();
      wss.handleUpgrade(req, socket, head, (ws) => {
        sources.set(ws, overlay.id);
        ws.on('error', () => ws.terminate());
        ws.on('close', () => sources.delete(ws));
        pushOverlay(overlay.id);
        send(ws, { kind: 'live', live: live() });
      });
    } else deny();
  });

  return {
    server,
    runtime,
    listen: (portNumber: number) =>
      new Promise<number>((resolve, reject) => {
        server.once('error', reject);
        // Loopback only: there are no user accounts yet, so the app must not be reachable from the network.
        server.listen(portNumber, '127.0.0.1', () => {
          // Pick up where the last session left off: only if the person already signed in or asked for auto-connect.
          if (settings.twitch?.tokens) twitch.start();
          if (settings.obs?.auto)
            obs.connect(settings.obs.host, settings.obs.port, settings.obs.password).catch(() => {});
          resolve(port());
        });
      }),
    close: async () => {
      closed = true;
      clearInterval(ticker);
      setSimulator(false);
      twitch.stop();
      obs.disconnect();
      if (saveTimer) clearTimeout(saveTimer);
      if (pushTimer) clearTimeout(pushTimer);
      persist();
      [...studios, ...sources.keys()].forEach((ws) => ws.terminate());
      wss.close();
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
