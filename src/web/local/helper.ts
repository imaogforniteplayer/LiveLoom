import {
  acceptHelperEvent,
  cleanTikTok,
  helperMessage,
  HELPER_URL,
  validTikTok,
} from '../../core/platforms/tiktok.ts';
import type { UniversalEvent } from '../../core/events/schema.ts';

export interface HelperStatus {
  /** Whether this page can reach LiveLoom Helper on this computer. */
  link: 'idle' | 'connecting' | 'open' | 'missing';
  /** What the helper says about the TikTok user it is watching. */
  state: 'idle' | 'connecting' | 'offline' | 'live' | 'ended' | 'error' | 'no_connector';
  username: string;
  error?: string;
  version?: string;
}

/** Tests may point the page at a fake helper. Only loopback addresses are accepted. */
export const helperUrl = () => {
  if (typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname)) {
    const t = new URLSearchParams(location.search).get('helper');
    if (t && /^ws:\/\/127\.0\.0\.1:\d{2,5}$/.test(t)) return t;
  }
  return HELPER_URL;
};

/**
 * Talks to LiveLoom Helper, a small program the streamer runs on their own computer to read a TikTok LIVE.
 * The helper reads TikTok without TikTok's approval, so everything it sends is shown as unofficial. This
 * page never trusts it: every event is checked before it is used. Reconnects by itself when the helper starts later.
 */
export class HelperClient {
  private ws: WebSocket | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private on = false;
  private s: HelperStatus = { link: 'idle', state: 'idle', username: '' };
  constructor(
    private readonly onEvent: (e: UniversalEvent) => void,
    private readonly onChange: () => void = () => {},
    private readonly url: () => string = helperUrl,
  ) {}
  status(): HelperStatus {
    return { ...this.s };
  }
  private set(patch: Partial<HelperStatus>) {
    this.s = { ...this.s, ...patch };
    this.onChange();
  }
  start(username: string) {
    this.stop();
    const name = cleanTikTok(username);
    if (!validTikTok(name)) {
      this.set({
        state: 'error',
        username: name,
        error: 'A TikTok user name uses letters, numbers, _ and . (2 to 24).',
      });
      return;
    }
    this.on = true;
    this.set({ link: 'connecting', state: 'connecting', username: name, error: undefined });
    this.open();
  }
  stop() {
    this.on = false;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    try {
      if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'stop', username: this.s.username }));
      ws?.close();
    } catch {
      /* already closed */
    }
    if (this.s.link !== 'idle') this.set({ link: 'idle', state: 'idle', error: undefined });
  }
  private open() {
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      this.set({ link: 'missing', error: 'This browser did not allow a connection to LiveLoom Helper.' });
      return;
    }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      ws.send(JSON.stringify({ type: 'watch', username: this.s.username }));
      this.set({ link: 'open', error: undefined });
    };
    ws.onmessage = (ev) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      const m = helperMessage.safeParse(raw);
      if (!m.success) return;
      const msg = m.data;
      if (msg.type === 'hello') this.set({ version: msg.version });
      else if (msg.type === 'status' && msg.username === this.s.username)
        this.set({ state: msg.state, error: msg.error });
      else if (msg.type === 'event' && msg.username === this.s.username) {
        const e = acceptHelperEvent(msg.event);
        if (e) this.onEvent(e);
      }
    };
    const lost = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.on) return;
      this.set({
        link: 'missing',
        state: 'connecting',
        error: opened
          ? 'The connection to LiveLoom Helper dropped. Reconnecting…'
          : 'LiveLoom Helper is not running on this computer, or this browser blocks the connection. Start it and this page connects by itself.',
      });
      this.timer = setTimeout(() => this.on && this.open(), 4000);
    };
    ws.onerror = lost;
    ws.onclose = lost;
  }
}
