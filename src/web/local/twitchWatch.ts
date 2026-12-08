import type { UniversalEvent } from '../../core/events/schema.ts';
import { fromTwitchIrc, parseIrc, validChannel } from '../../core/platforms/twitchIrc.ts';

export interface WatchStatus {
  state: 'idle' | 'connecting' | 'connected' | 'error';
  channel: string;
  error?: string;
}

/** Only these hosts are used outside local testing, so a link cannot point the feed somewhere else. */
const DEFAULT_URL = 'wss://irc-ws.chat.twitch.tv:443';
export const watchUrl = () =>
  (typeof location !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(location.hostname) &&
    new URLSearchParams(location.search).get('irc')) ||
  DEFAULT_URL;

/**
 * Reads a channel's public chat from the browser with no sign-in (an anonymous guest name, which
 * Twitch allows for reading). Reconnects on its own. Read only: it never sends anything but the
 * handshake and the answers to Twitch's pings.
 */
export class TwitchWatcher {
  private ws: WebSocket | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retry = 0;
  private channel = '';
  private on = false;
  private status_: WatchStatus = { state: 'idle', channel: '' };
  constructor(
    private readonly onEvent: (e: UniversalEvent) => void,
    private readonly onChange: () => void = () => {},
    private readonly url: () => string = watchUrl,
  ) {}
  status(): WatchStatus {
    return { ...this.status_ };
  }
  private set(patch: Partial<WatchStatus>) {
    this.status_ = { ...this.status_, ...patch };
    this.onChange();
  }
  start(channel: string) {
    this.stop();
    if (!validChannel(channel)) {
      this.set({
        state: 'error',
        channel,
        error: 'A Twitch channel name uses letters, numbers and _ (3 to 25).',
      });
      return;
    }
    this.channel = channel.toLowerCase();
    this.on = true;
    this.retry = 0;
    this.set({ state: 'connecting', channel: this.channel, error: undefined });
    this.open();
  }
  stop() {
    this.on = false;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close();
    } catch {
      /* already closed */
    }
    if (this.status_.state !== 'idle') this.set({ state: 'idle', error: undefined });
  }
  private open() {
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url());
    } catch {
      this.set({ state: 'error', error: 'Could not start the chat connection.' });
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send('PASS SCHMOOZE');
      ws.send(`NICK justinfan${Math.floor(10_000 + Math.random() * 89_999)}`);
      ws.send(`JOIN #${this.channel}`);
    };
    ws.onmessage = (ev) => {
      for (const line of String(ev.data).split('\r\n')) {
        const m = parseIrc(line);
        if (!m) continue;
        if (m.command === 'PING') ws.send(`PONG :${m.trailing ?? 'tmi.twitch.tv'}`);
        else if (m.command === 'RECONNECT') ws.close();
        else if (m.command === 'JOIN' || m.command === 'ROOMSTATE') {
          this.retry = 0;
          if (this.status_.state !== 'connected') this.set({ state: 'connected', error: undefined });
        } else if (m.command === 'NOTICE' && /invalid|suspended|banned/i.test(m.trailing ?? ''))
          this.set({ state: 'error', error: `Twitch said: ${(m.trailing ?? '').slice(0, 120)}` });
        else {
          const e = fromTwitchIrc(m);
          if (e) this.onEvent(e);
        }
      }
    };
    // Browsers always follow an error with a close; other runtimes may not, so either one ends this attempt.
    const lost = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      if (!this.on) return;
      if (this.status_.state !== 'error') this.set({ state: 'connecting' });
      this.timer = setTimeout(() => this.open(), Math.min(30_000, 1000 * 2 ** this.retry++));
    };
    ws.onclose = lost;
    ws.onerror = () => {
      if (this.retry >= 2 && this.status_.state !== 'connected')
        this.set({ state: 'error', error: 'Cannot reach Twitch chat. Still trying.' });
      lost();
    };
  }
}
