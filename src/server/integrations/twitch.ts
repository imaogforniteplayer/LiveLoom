import { WebSocket } from 'ws';
import { fromTwitch } from '../../core/platforms/adapters.ts';
import type { UniversalEvent } from '../../core/events/schema.ts';

/**
 * Official Twitch connection: device-code sign-in, then EventSub over WebSocket, plus sending chat
 * through the Helix API. It uses the streamer's own Twitch application (client id) and never sees
 * their password. Tokens are handed to `save` for storage on this machine only.
 */
export const TWITCH_URLS = {
  id: 'https://id.twitch.tv',
  api: 'https://api.twitch.tv/helix',
  ws: 'wss://eventsub.wss.twitch.tv/ws',
};

export interface Tokens {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: string[];
  userId: string;
  login: string;
}
export interface TwitchStatus {
  state: 'signed_out' | 'waiting_for_approval' | 'connecting' | 'connected' | 'error';
  error?: string;
  login?: string;
  userCode?: string;
  verificationUri?: string;
  codeExpiresAt?: number;
  subscriptions: { type: string; ok: boolean; reason?: string }[];
  canSendChat: boolean;
}

const SCOPES = [
  'user:read:chat',
  'user:write:chat',
  'moderator:read:followers',
  'channel:read:subscriptions',
  'bits:read',
];
const SUBSCRIPTIONS: {
  type: string;
  version: string;
  scope: string | null;
  condition: (id: string) => Record<string, string>;
}[] = [
  {
    type: 'channel.chat.message',
    version: '1',
    scope: 'user:read:chat',
    condition: (id) => ({ broadcaster_user_id: id, user_id: id }),
  },
  {
    type: 'channel.follow',
    version: '2',
    scope: 'moderator:read:followers',
    condition: (id) => ({ broadcaster_user_id: id, moderator_user_id: id }),
  },
  {
    type: 'channel.subscribe',
    version: '1',
    scope: 'channel:read:subscriptions',
    condition: (id) => ({ broadcaster_user_id: id }),
  },
  {
    type: 'channel.subscription.gift',
    version: '1',
    scope: 'channel:read:subscriptions',
    condition: (id) => ({ broadcaster_user_id: id }),
  },
  {
    type: 'channel.cheer',
    version: '1',
    scope: 'bits:read',
    condition: (id) => ({ broadcaster_user_id: id }),
  },
  { type: 'channel.raid', version: '1', scope: null, condition: (id) => ({ to_broadcaster_user_id: id }) },
];

export interface TwitchOptions {
  urls?: typeof TWITCH_URLS;
  fetch?: typeof fetch;
  tokens: Tokens | null;
  save: (tokens: Tokens | null) => void;
  onEvent: (e: UniversalEvent) => void;
  onChange?: () => void;
  now?: () => number;
  /** Test hooks. Real use leaves these at their defaults. */
  pollMs?: number;
  keepaliveGraceMs?: number;
  reconnectBaseMs?: number;
}

const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

export class TwitchConnector {
  private urls: typeof TWITCH_URLS;
  private doFetch: typeof fetch;
  private tokens: Tokens | null;
  private ws: WebSocket | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private keepTimer: NodeJS.Timeout | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private refreshTimer: NodeJS.Timeout | null = null;
  private retries = 0;
  private keepSec = 10;
  private wanted = false;
  private generation = 0;
  private chatSent: number[] = [];
  private s: TwitchStatus = { state: 'signed_out', subscriptions: [], canSendChat: false };

  constructor(private readonly o: TwitchOptions) {
    this.urls = o.urls ?? TWITCH_URLS;
    this.doFetch = o.fetch ?? fetch;
    this.tokens = o.tokens;
    if (o.tokens) this.s.login = o.tokens.login;
  }
  private now = () => (this.o.now ?? Date.now)();
  status(): TwitchStatus {
    return { ...this.s, subscriptions: [...this.s.subscriptions] };
  }
  hasSignedIn() {
    return this.tokens !== null;
  }
  private set(patch: Partial<TwitchStatus>) {
    this.s = { ...this.s, ...patch };
    this.o.onChange?.();
  }

  /** Step 1: ask Twitch for a code. The person approves it on twitch.tv; we never see a password. */
  async signIn(clientId: string) {
    this.stop();
    if (!/^[a-z0-9]{10,64}$/i.test(clientId)) {
      this.set({ state: 'error', error: 'That does not look like a Twitch client id.' });
      return;
    }
    const gen = ++this.generation;
    try {
      const res = await this.doFetch(`${this.urls.id}/oauth2/device`, {
        method: 'POST',
        headers: FORM,
        body: form({ client_id: clientId, scopes: SCOPES.join(' ') }),
      });
      const d: any = await res.json().catch(() => ({}));
      if (!res.ok || !d.device_code) throw new Error(d.message || `Twitch answered HTTP ${res.status}`);
      this.set({
        state: 'waiting_for_approval',
        error: undefined,
        userCode: d.user_code,
        verificationUri: d.verification_uri,
        codeExpiresAt: this.now() + d.expires_in * 1000,
      });
      const interval = this.o.pollMs ?? Math.max(2, d.interval ?? 5) * 1000;
      const poll = async () => {
        if (gen !== this.generation) return;
        if (this.now() >= (this.s.codeExpiresAt ?? 0)) {
          this.set({ state: 'error', error: 'The sign-in code expired. Start again.', userCode: undefined });
          return;
        }
        try {
          const r = await this.doFetch(`${this.urls.id}/oauth2/token`, {
            method: 'POST',
            headers: FORM,
            body: form({
              client_id: clientId,
              scopes: SCOPES.join(' '),
              device_code: d.device_code,
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            }),
          });
          const t: any = await r.json().catch(() => ({}));
          if (gen !== this.generation) return;
          if (r.ok && t.access_token) {
            await this.adopt(clientId, t);
            return;
          }
          if (String(t.message ?? '').includes('authorization_pending')) {
            this.pollTimer = setTimeout(poll, interval);
            return;
          }
          this.set({
            state: 'error',
            error: `Twitch did not approve the sign-in (${t.message ?? r.status}).`,
            userCode: undefined,
          });
        } catch {
          if (gen === this.generation) this.pollTimer = setTimeout(poll, interval);
        }
      };
      this.pollTimer = setTimeout(poll, interval);
    } catch (err) {
      this.set({ state: 'error', error: `Could not start sign-in: ${(err as Error).message}` });
    }
  }

  private async adopt(clientId: string, t: any) {
    const v = await this.validate(t.access_token);
    if (!v) {
      this.set({ state: 'error', error: 'Twitch did not accept the new token.', userCode: undefined });
      return;
    }
    this.tokens = {
      clientId,
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: this.now() + (t.expires_in ?? 14400) * 1000,
      scopes: v.scopes,
      userId: v.user_id,
      login: v.login,
    };
    this.o.save(this.tokens);
    this.set({
      login: v.login,
      userCode: undefined,
      verificationUri: undefined,
      codeExpiresAt: undefined,
      error: undefined,
    });
    this.start();
  }

  private async validate(token: string) {
    try {
      const r = await this.doFetch(`${this.urls.id}/oauth2/validate`, {
        headers: { Authorization: `OAuth ${token}` },
      });
      if (!r.ok) return null;
      const v: any = await r.json();
      return { user_id: String(v.user_id), login: String(v.login), scopes: (v.scopes ?? []) as string[] };
    } catch {
      return null;
    }
  }

  /** Refreshes when the token is close to expiry. Twitch refresh tokens are single-use, so the new one is saved at once. */
  private async fresh(force = false): Promise<Tokens | null> {
    const t = this.tokens;
    if (!t) return null;
    if (!force && t.expiresAt - this.now() > 5 * 60_000) return t;
    try {
      const r = await this.doFetch(`${this.urls.id}/oauth2/token`, {
        method: 'POST',
        headers: FORM,
        body: form({ client_id: t.clientId, grant_type: 'refresh_token', refresh_token: t.refreshToken }),
      });
      const d: any = await r.json().catch(() => ({}));
      if (!r.ok || !d.access_token) {
        if (r.status === 400 || r.status === 401) {
          this.tokens = null;
          this.o.save(null);
          this.teardown();
          this.set({
            state: 'signed_out',
            login: undefined,
            error: 'Twitch asked you to sign in again.',
            subscriptions: [],
            canSendChat: false,
          });
        }
        return null;
      }
      this.tokens = {
        ...t,
        accessToken: d.access_token,
        refreshToken: d.refresh_token ?? t.refreshToken,
        expiresAt: this.now() + (d.expires_in ?? 14400) * 1000,
      };
      this.o.save(this.tokens);
      this.scheduleRefresh();
      return this.tokens;
    } catch {
      return null;
    }
  }
  private scheduleRefresh() {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (!this.tokens) return;
    const wait = Math.max(30_000, this.tokens.expiresAt - this.now() - 10 * 60_000);
    this.refreshTimer = setTimeout(() => void this.fresh(true), Math.min(wait, 2 ** 31 - 1));
    this.refreshTimer.unref?.();
  }

  /** Opens the event connection if signed in. Safe to call more than once. */
  start() {
    if (!this.tokens) return;
    this.wanted = true;
    this.set({ state: 'connecting', error: undefined });
    this.scheduleRefresh();
    void this.dial(this.urls.ws, false);
  }

  private async dial(url: string, migrating: boolean) {
    const gen = this.generation;
    const t = await this.fresh();
    if (!t || gen !== this.generation || !this.wanted) {
      if (this.wanted && this.tokens) this.retry();
      return;
    }
    const ws = new WebSocket(url);
    const old = this.ws;
    if (!migrating) this.ws = ws;
    let welcomed = false;
    ws.on('message', (raw) => {
      let m: any;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const type = m.metadata?.message_type;
      if (ws !== this.ws && !(migrating && type === 'session_welcome')) return;
      if (type !== 'session_welcome') this.arm(ws);
      if (type === 'session_welcome') {
        welcomed = true;
        this.retries = 0;
        this.keepSec = m.payload.session.keepalive_timeout_seconds ?? 10;
        this.arm(ws);
        if (migrating) {
          // Subscriptions carry over to the new session; only now is it safe to drop the old one.
          this.ws = ws;
          try {
            old?.close();
          } catch {}
        } else void this.subscribe(m.payload.session.id);
      } else if (type === 'session_keepalive') {
        // Seeing it re-arms the timer above.
      } else if (type === 'notification') {
        const sub = m.payload?.subscription?.type;
        const ev = fromTwitch(sub, m.payload?.event, m.metadata.message_id, m.metadata.message_timestamp);
        if (ev) this.o.onEvent(ev);
      } else if (type === 'session_reconnect') {
        const next = m.payload?.session?.reconnect_url;
        if (typeof next === 'string' && /^wss:\/\/|^ws:\/\/127\.0\.0\.1/.test(next))
          void this.dial(next, true);
      } else if (type === 'revocation') {
        const sub = m.payload?.subscription;
        this.set({
          subscriptions: this.s.subscriptions.map((x) =>
            x.type === sub?.type ? { ...x, ok: false, reason: `Twitch ended it (${sub?.status})` } : x,
          ),
        });
      }
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      if (ws !== this.ws) return;
      this.ws = null;
      if (this.keepTimer) clearTimeout(this.keepTimer);
      if (this.wanted && this.tokens) {
        this.set({ state: 'connecting', error: welcomed ? 'Connection lost. Reconnecting…' : this.s.error });
        this.retry();
      }
    });
  }

  private arm(ws: WebSocket) {
    if (this.keepTimer) clearTimeout(this.keepTimer);
    const ms = this.keepSec * 1000 + (this.o.keepaliveGraceMs ?? 5000);
    this.keepTimer = setTimeout(() => {
      // Twitch said it would send something by now. Treat silence as a dead connection.
      if (ws === this.ws) {
        try {
          ws.terminate();
        } catch {}
      }
    }, ms);
    this.keepTimer.unref?.();
  }

  private retry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const delay = Math.min(60_000, (this.o.reconnectBaseMs ?? 1000) * 2 ** this.retries++);
    this.retryTimer = setTimeout(() => void this.dial(this.urls.ws, false), delay);
    this.retryTimer.unref?.();
  }

  private async subscribe(sessionId: string) {
    const t = this.tokens;
    if (!t) return;
    const results: TwitchStatus['subscriptions'] = [];
    for (const sub of SUBSCRIPTIONS) {
      if (sub.scope && !t.scopes.includes(sub.scope)) {
        results.push({ type: sub.type, ok: false, reason: `Missing permission ${sub.scope}` });
        continue;
      }
      try {
        const r = await this.api('POST', '/eventsub/subscriptions', {
          type: sub.type,
          version: sub.version,
          condition: sub.condition(t.userId),
          transport: { method: 'websocket', session_id: sessionId },
        });
        const d: any = await r.json().catch(() => ({}));
        results.push(
          r.ok
            ? { type: sub.type, ok: true }
            : { type: sub.type, ok: false, reason: String(d.message ?? `HTTP ${r.status}`) },
        );
      } catch {
        results.push({ type: sub.type, ok: false, reason: 'Could not reach Twitch' });
      }
    }
    this.set({
      state: 'connected',
      error: undefined,
      subscriptions: results,
      canSendChat: t.scopes.includes('user:write:chat'),
    });
  }

  private async api(method: string, path: string, body?: unknown, retried = false): Promise<Response> {
    const t = await this.fresh();
    if (!t) throw new Error('not signed in');
    const r = await this.doFetch(this.urls.api + path, {
      method,
      headers: {
        Authorization: `Bearer ${t.accessToken}`,
        'Client-Id': t.clientId,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 401 && !retried && (await this.fresh(true))) return this.api(method, path, body, true);
    return r;
  }

  /** Sends one chat message as the signed-in account. At most 15 per 30 seconds. */
  async sendChat(text: string): Promise<{ ok: boolean; error?: string }> {
    const t = this.tokens;
    if (!t || !t.scopes.includes('user:write:chat'))
      return { ok: false, error: 'Chat sending is not connected.' };
    const now = this.now();
    this.chatSent = this.chatSent.filter((x) => now - x < 30_000);
    if (this.chatSent.length >= 15) return { ok: false, error: 'Chat rate limit reached.' };
    this.chatSent.push(now);
    try {
      const r = await this.api('POST', '/chat/messages', {
        broadcaster_id: t.userId,
        sender_id: t.userId,
        message: text.slice(0, 500),
      });
      const d: any = await r.json().catch(() => ({}));
      const row = d.data?.[0];
      if (!r.ok) return { ok: false, error: String(d.message ?? `HTTP ${r.status}`) };
      if (row && row.is_sent === false)
        return { ok: false, error: `Twitch did not post it (${row.drop_reason?.code ?? 'dropped'}).` };
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not reach Twitch.' };
    }
  }

  private teardown() {
    this.wanted = false;
    for (const t of [this.pollTimer, this.keepTimer, this.retryTimer, this.refreshTimer])
      if (t) clearTimeout(t);
    this.pollTimer = this.keepTimer = this.retryTimer = this.refreshTimer = null;
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close();
    } catch {}
  }
  /** Stops timers and the socket without forgetting the sign-in. */
  stop() {
    this.generation++;
    this.teardown();
    if (this.s.state !== 'signed_out')
      this.set({ state: 'signed_out', userCode: undefined, subscriptions: [], canSendChat: false });
  }
  /** Forgets the sign-in and asks Twitch to revoke the token. */
  async signOut() {
    const t = this.tokens;
    this.stop();
    this.tokens = null;
    this.o.save(null);
    this.set({
      state: 'signed_out',
      login: undefined,
      error: undefined,
      subscriptions: [],
      canSendChat: false,
    });
    if (t)
      try {
        await this.doFetch(`${this.urls.id}/oauth2/revoke`, {
          method: 'POST',
          headers: FORM,
          body: form({ client_id: t.clientId, token: t.accessToken }),
        });
      } catch {}
  }
}
