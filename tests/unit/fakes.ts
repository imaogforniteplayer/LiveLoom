import { createServer, type IncomingMessage, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';

export const until = async (fn: () => boolean, ms = 3000, what = 'condition') => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

const body = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => resolve(s));
  });

/** A stand-in for id.twitch.tv, api.twitch.tv and the EventSub WebSocket, for tests only. */
export async function fakeTwitch(
  opts: { pendingPolls?: number; scopes?: string[]; keepaliveSec?: number } = {},
) {
  const calls: { method: string; path: string; body: any; auth?: string }[] = [];
  const sockets: WebSocket[] = [];
  const state = {
    pending: opts.pendingPolls ?? 2,
    refreshFails: false,
    chatReply: { is_sent: true } as any,
    subFail: new Set<string>(),
  };
  let sessions = 0;
  let validScopes = opts.scopes ?? [
    'user:read:chat',
    'user:write:chat',
    'moderator:read:followers',
    'channel:read:subscriptions',
    'bits:read',
  ];
  const http: Server = createServer(async (req, res) => {
    const raw = await body(req);
    const isForm = (req.headers['content-type'] ?? '').includes('x-www-form-urlencoded');
    const parsed = raw
      ? isForm
        ? Object.fromEntries(new URLSearchParams(raw))
        : JSON.parse(raw)
      : undefined;
    const path = req.url!;
    calls.push({ method: req.method!, path, body: parsed, auth: req.headers.authorization });
    const send = (status: number, json: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
    };
    if (path === '/oauth2/device')
      return send(200, {
        device_code: 'DEV',
        user_code: 'ABCD1234',
        verification_uri: 'https://www.twitch.tv/activate?public=true',
        expires_in: 1800,
        interval: 5,
      });
    if (path === '/oauth2/token' && parsed.grant_type?.includes('device_code')) {
      if (state.pending-- > 0) return send(400, { status: 400, message: 'authorization_pending' });
      return send(200, {
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        expires_in: 14400,
        scope: validScopes,
        token_type: 'bearer',
      });
    }
    if (path === '/oauth2/token' && parsed.grant_type === 'refresh_token') {
      if (state.refreshFails) return send(400, { status: 400, message: 'Invalid refresh token' });
      return send(200, {
        access_token: `access-after-${parsed.refresh_token}`,
        refresh_token: `${parsed.refresh_token}+`,
        expires_in: 14400,
      });
    }
    if (path === '/oauth2/validate')
      return send(200, {
        client_id: 'x',
        login: 'streamer',
        user_id: '123',
        scopes: validScopes,
        expires_in: 14000,
      });
    if (path === '/oauth2/revoke') return send(200, {});
    if (path === '/helix/eventsub/subscriptions') {
      if (state.subFail.has(parsed.type))
        return send(403, {
          error: 'Forbidden',
          status: 403,
          message: 'subscription missing proper authorization',
        });
      return send(202, { data: [{ id: 'sub', type: parsed.type }] });
    }
    if (path === '/helix/chat/messages')
      return send(200, { data: [{ message_id: 'm', ...state.chatReply }] });
    send(404, {});
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((r) => wss.on('listening', r));
  const wsPort = (wss.address() as { port: number }).port;
  wss.on('connection', (ws) => {
    sockets.push(ws);
    const id = `session-${++sessions}`;
    ws.send(
      JSON.stringify({
        metadata: {
          message_id: `w${id}`,
          message_type: 'session_welcome',
          message_timestamp: new Date().toISOString(),
        },
        payload: { session: { id, status: 'connected', keepalive_timeout_seconds: opts.keepaliveSec ?? 10 } },
      }),
    );
  });
  const notify = (ws: WebSocket, type: string, event: unknown, id = `n${Math.random()}`) =>
    ws.send(
      JSON.stringify({
        metadata: {
          message_id: id,
          message_type: 'notification',
          message_timestamp: '2026-12-02T01:02:03.000Z',
          subscription_type: type,
        },
        payload: { subscription: { type, status: 'enabled' }, event },
      }),
    );
  const port = (http.address() as { port: number }).port;
  return {
    calls,
    sockets,
    state,
    notify,
    urls: {
      id: `http://127.0.0.1:${port}`,
      api: `http://127.0.0.1:${port}/helix`,
      ws: `ws://127.0.0.1:${wsPort}`,
    },
    wsUrl: `ws://127.0.0.1:${wsPort}`,
    setScopes: (s: string[]) => (validScopes = s),
    sessions: () => sessions,
    async close() {
      for (const s of sockets) s.terminate();
      wss.close();
      http.closeAllConnections?.();
      await new Promise<void>((r) => http.close(() => r()));
    },
  };
}

/** A stand-in for OBS Studio's obs-websocket v5 server. */
export async function fakeObs(password: string | null = 'secret') {
  const { createHash } = await import('node:crypto');
  const requests: { type: string; data: any }[] = [];
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((r) => wss.on('listening', r));
  const salt = 'c2FsdA==',
    challenge = 'Y2hhbGxlbmdl';
  const scenes = ['Starting', 'Gameplay', 'Chatting'];
  let current = 'Starting';
  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        op: 0,
        d: {
          obsWebSocketVersion: '5.5.0',
          rpcVersion: 1,
          ...(password ? { authentication: { challenge, salt } } : {}),
        },
      }),
    );
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.op === 1) {
        if (password) {
          const secret = createHash('sha256')
            .update(password + salt)
            .digest('base64');
          const want = createHash('sha256')
            .update(secret + challenge)
            .digest('base64');
          if (m.d.authentication !== want) return ws.close(4009, 'Authentication failed.');
        }
        ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
      } else if (m.op === 6) {
        const { requestType: type, requestId, requestData } = m.d;
        requests.push({ type, data: requestData });
        const ok = (responseData: unknown = {}) =>
          ws.send(
            JSON.stringify({
              op: 7,
              d: { requestType: type, requestId, requestStatus: { result: true, code: 100 }, responseData },
            }),
          );
        if (type === 'GetSceneList')
          ok({
            currentProgramSceneName: current,
            scenes: [...scenes].reverse().map((sceneName, sceneIndex) => ({ sceneName, sceneIndex })),
          });
        else if (type === 'SetCurrentProgramScene') {
          if (!scenes.includes(requestData.sceneName))
            return ws.send(
              JSON.stringify({
                op: 7,
                d: {
                  requestType: type,
                  requestId,
                  requestStatus: {
                    result: false,
                    code: 600,
                    comment: 'No source was found by the name of `x`.',
                  },
                },
              }),
            );
          current = requestData.sceneName;
          ok();
        }
      }
    });
  });
  return {
    port: (wss.address() as { port: number }).port,
    requests,
    current: () => current,
    close: () =>
      new Promise<void>((r) => {
        for (const c of wss.clients) c.terminate();
        wss.close(() => r());
      }),
  };
}

/** A stand-in for Twitch's chat server (IRC over WebSocket), for tests only. */
export async function fakeChat() {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((r) => wss.on('listening', r));
  const received: string[] = [];
  const sockets = new Set<WebSocket>();
  wss.on('connection', (ws) => {
    sockets.add(ws);
    ws.on('close', () => sockets.delete(ws));
    ws.on('message', (raw) => {
      for (const line of raw.toString().split('\r\n')) {
        if (!line) continue;
        received.push(line);
        if (line.startsWith('JOIN #'))
          ws.send(`:justinfan1!justinfan1@justinfan1.tmi.twitch.tv JOIN ${line.slice(5)}\r\n`);
      }
    });
  });
  return {
    url: `ws://127.0.0.1:${(wss.address() as { port: number }).port}`,
    received,
    clients: () => sockets.size,
    send: (line: string) => sockets.forEach((s) => s.send(`${line}\r\n`)),
    dropAll: () => sockets.forEach((s) => s.terminate()),
    close: () =>
      new Promise<void>((r) => {
        for (const c of wss.clients) c.terminate();
        wss.close(() => r());
      }),
  };
}
