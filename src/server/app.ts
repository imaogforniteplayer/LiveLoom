import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { z, ZodError } from 'zod';
import { Runtime } from '../core/runtime.ts';
import { demoEvent } from '../core/events/simulator.ts';
import { eventTypeSchema, platformSchema, universalEventSchema } from '../core/events/schema.ts';
import { overlaySchema, type StoredOverlay } from '../core/overlays/schema.ts';
import { fromTemplate, TEMPLATES, type TemplateId } from '../core/overlays/templates.ts';
import { eventsToCsv } from '../core/csv.ts';
import { newToken, Store } from './store.ts';

const MAX_BODY = 5_000_000;
const MAX_OVERLAYS = 50;
const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
};
const ASSETS = new Set(['app.js', 'overlay.js', 'app.css', 'logo.svg']);
export const APP_ROUTES = [
  '/',
  '/platforms',
  '/obs',
  '/app',
  '/app/studio',
  '/app/automations',
  '/app/overlays',
  '/app/games',
  '/app/tools',
  '/app/analytics',
];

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

export function createApp(options: { dataDir: string; distDir: string }) {
  const store = new Store(options.dataDir);
  const data = store.load();
  const runtime = new Runtime(data.saved, (max) => randomInt(max));
  let overlays: StoredOverlay[] = data.overlays;
  let simulator: NodeJS.Timeout | null = null;

  // ---- persistence and broadcast -------------------------------------------------
  let saveTimer: NodeJS.Timeout | null = null;
  let pushTimer: NodeJS.Timeout | null = null;
  const persist = () => {
    saveTimer = null;
    store.write({ version: 1, saved: runtime.save(), overlays });
  };
  const changed = () => {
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

  /** What overlays may see: display data only, never rules, tokens or transactions. */
  const live = () => ({
    stats: runtime.stats,
    counters: runtime.counters,
    subathon: runtime.state.subathon,
    likeathon: runtime.state.likeathon,
    wheel: runtime.state.wheel,
    lastSpin: runtime.lastSpin,
    now: Date.now(),
  });
  let overlaysSent: StoredOverlay[] | null = null;
  let overlaysDirty = false;
  const snapshot = () => ({
    ...live(),
    giveaway: runtime.state.giveaway,
    rules: runtime.automations.getRules(),
    executions: runtime.automations.history.slice(0, 50),
    commands: runtime.bot.commands,
    replies: runtime.replies,
    overlays,
    simulating: simulator !== null,
    leaderboard: { demo: runtime.points.leaderboard('demo'), live: runtime.points.leaderboard('live') },
    transactions: runtime.points.transactions.slice(0, 30),
    errors: runtime.events.errors.slice(-10),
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
      `default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://${hosts()[0]} ws://${hosts()[1]}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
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

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const method = req.method ?? 'GET';
    if (method === 'GET') {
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
      if (!trusted(req, true)) return deny();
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
        server.listen(portNumber, '127.0.0.1', () => resolve(port()));
      }),
    close: async () => {
      clearInterval(ticker);
      setSimulator(false);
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
