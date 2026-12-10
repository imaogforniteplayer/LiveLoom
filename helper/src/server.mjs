import { WebSocketServer } from 'ws';
import { mapEvent, MAPPED_KINDS } from './map.mjs';

export const VERSION = '0.1.0';
const NAME = /^[a-z0-9_.]{2,24}$/;
const clean = (s) =>
  String(s ?? '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();

/**
 * LiveLoom Helper: reads a TikTok LIVE on this computer and hands the events to LiveLoom pages in the
 * browser. It only accepts pages from allowed origins, listens only on this computer, and does nothing
 * until a page asks it to watch a user name. It never sends anything to LiveLoom's own servers (there are none).
 *
 * `connect(username)` is supplied by the caller and returns an object with .on(name, fn), .connect() and
 * .disconnect(), which is how the optional tiktok-live-connector library is used. Tests pass a fake one.
 */
export function startHelper({
  port = 47321,
  host = '127.0.0.1',
  origins,
  makeConnection,
  pollMs = 30_000,
  log = () => {},
}) {
  const wss = new WebSocketServer({
    host,
    port,
    maxPayload: 4096,
    verifyClient: ({ origin }) =>
      Boolean(origin) && origins.some((o) => (o instanceof RegExp ? o.test(origin) : o === origin)),
  });
  /** username -> { clients:Set, timer, conn, state } */
  const sessions = new Map();
  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const tell = (s, msg) => s.clients.forEach((c) => send(c, msg));
  const setState = (name, s, state, error) => {
    s.state = state;
    tell(s, { type: 'status', username: name, state, ...(error ? { error } : {}) });
  };

  async function attempt(name, s) {
    if (s.stopped) return;
    s.conn?.disconnect?.();
    setState(name, s, 'connecting');
    let conn;
    try {
      conn = await makeConnection(name);
    } catch {
      return setState(
        name,
        s,
        'no_connector',
        'The TikTok connector is not installed. Run: npm install tiktok-live-connector',
      );
    }
    if (s.stopped) return;
    s.conn = conn;
    conn.removeAllListeners?.();
    for (const kind of MAPPED_KINDS)
      conn.on(kind, (d) => {
        const event = mapEvent(kind, d);
        if (event) tell(s, { type: 'event', username: name, event });
      });
    const again = (state) => {
      if (s.stopped || s.conn !== conn) return;
      s.conn = null;
      setState(name, s, state);
      s.timer = setTimeout(() => void attempt(name, s), pollMs);
    };
    conn.on('streamEnd', () => again('ended'));
    conn.on('disconnected', () => again('ended'));
    try {
      await conn.connect();
      if (!s.stopped && s.conn === conn) setState(name, s, 'live');
    } catch (e) {
      // Not being live is the normal case while waiting. Anything else is shown so it can be fixed.
      const msg = String(e?.message ?? e);
      if (/offline|not live|isn'?t live|userOffline|LIVE has ended|not found/i.test(msg)) again('offline');
      else {
        log(`TikTok ${name}: ${msg}`);
        s.conn = null;
        setState(name, s, 'error', msg.slice(0, 250));
        s.timer = setTimeout(() => void attempt(name, s), pollMs * 2);
      }
    }
  }
  function release(ws, name) {
    const s = sessions.get(name);
    if (!s) return;
    s.clients.delete(ws);
    if (s.clients.size) return;
    s.stopped = true;
    clearTimeout(s.timer);
    try {
      s.conn?.disconnect?.();
    } catch {
      /* already gone */
    }
    sessions.delete(name);
  }

  wss.on('connection', (ws) => {
    const watching = new Set();
    send(ws, { type: 'hello', version: VERSION, connector: true });
    ws.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      const name = clean(m?.username);
      if (!NAME.test(name) || name.endsWith('.')) return;
      if (m.type === 'watch') {
        if (watching.size >= 3 && !watching.has(name)) return;
        watching.add(name);
        let s = sessions.get(name);
        if (!s) {
          if (sessions.size >= 3)
            return send(ws, {
              type: 'status',
              username: name,
              state: 'error',
              error: 'The helper is already watching 3 users.',
            });
          s = { clients: new Set(), timer: undefined, conn: null, state: 'connecting', stopped: false };
          sessions.set(name, s);
          s.clients.add(ws);
          void attempt(name, s);
        } else {
          s.clients.add(ws);
          send(ws, { type: 'status', username: name, state: s.state });
        }
      } else if (m.type === 'stop') {
        watching.delete(name);
        release(ws, name);
      }
    });
    ws.on('close', () => watching.forEach((n) => release(ws, n)));
  });
  return {
    port: () => wss.address().port,
    close: () =>
      new Promise((resolve) => {
        for (const [, s] of sessions) {
          s.stopped = true;
          clearTimeout(s.timer);
          try {
            s.conn?.disconnect?.();
          } catch {
            /* ignore */
          }
        }
        sessions.clear();
        wss.clients.forEach((c) => c.terminate());
        wss.close(() => resolve());
      }),
  };
}
