/**
 * obs-websocket v5 from the browser: scene switching only. A page on https can open ws://localhost
 * in Chrome, Edge and Firefox; Safari blocks it. The password stays in this browser.
 */
export interface ObsStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  error?: string;
  version?: string;
  scenes: string[];
  current?: string;
}
const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;
export const validObsTarget = (host: string, port: number) =>
  HOST.test(host) && Number.isInteger(port) && port >= 1 && port <= 65535;

const sha256b64 = async (text: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  let bin = '';
  new Uint8Array(digest).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
};

export class ObsBrowser {
  private ws: WebSocket | null = null;
  private pending = new Map<
    string,
    { resolve: (d: any) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private status_: ObsStatus = { state: 'disconnected', scenes: [] };
  private seq = 0;
  constructor(
    private readonly onChange: () => void = () => {},
    private readonly timeoutMs = 5000,
  ) {}
  status(): ObsStatus {
    return { ...this.status_, scenes: [...this.status_.scenes] };
  }
  private set(patch: Partial<ObsStatus>) {
    this.status_ = { ...this.status_, ...patch };
    this.onChange();
  }
  connect(host: string, port: number, password: string): Promise<void> {
    this.disconnect();
    if (!validObsTarget(host, port)) {
      this.set({ state: 'error', error: 'That host or port is not valid.' });
      return Promise.reject(new Error('invalid target'));
    }
    this.set({ state: 'connecting', error: undefined, scenes: [], current: undefined });
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      let settled = false;
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.set({ state: 'error', error: message });
        try {
          ws.close();
        } catch {
          /* closed */
        }
        reject(new Error(message));
      };
      const timer = setTimeout(
        () => fail('OBS did not answer. Check that OBS is open and WebSocket Server is on.'),
        this.timeoutMs,
      );
      try {
        ws = new WebSocket(`ws://${host.includes(':') ? `[${host}]` : host}:${port}`, ['obswebsocket.json']);
      } catch {
        return fail('This browser blocked the connection to OBS.');
      }
      this.ws = ws;
      ws.onerror = () =>
        fail(
          'Could not reach OBS. Check the address, that WebSocket Server is on, and that your browser allows this page to reach ws://localhost (Safari does not).',
        );
      ws.onclose = (ev) => {
        clearTimeout(timer);
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error('OBS disconnected'));
        }
        this.pending.clear();
        if (this.ws === ws) {
          this.ws = null;
          if (!settled) fail(ev.code === 4009 ? 'OBS rejected the password.' : 'OBS closed the connection.');
          else if (this.status_.state === 'connected')
            this.set({ state: 'disconnected', scenes: [], current: undefined });
        }
      };
      ws.onmessage = async (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (msg.op === 0) {
          const auth = msg.d?.authentication;
          const identify: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: 0 };
          if (auth) {
            if (!password)
              return fail('OBS needs a password. Enter the one from OBS Tools, WebSocket Server Settings.');
            const secret = await sha256b64(password + auth.salt);
            identify.authentication = await sha256b64(secret + auth.challenge);
          }
          ws.send(JSON.stringify({ op: 1, d: identify }));
          this.status_.version = msg.d?.obsWebSocketVersion;
        } else if (msg.op === 2) {
          clearTimeout(timer);
          settled = true;
          this.set({ state: 'connected', error: undefined, version: this.status_.version });
          try {
            await this.refreshScenes();
          } catch {
            /* scenes stay empty */
          }
          resolve();
        } else if (msg.op === 7) {
          const p = this.pending.get(msg.d?.requestId);
          if (!p) return;
          this.pending.delete(msg.d.requestId);
          clearTimeout(p.timer);
          if (msg.d.requestStatus?.result) p.resolve(msg.d.responseData ?? {});
          else p.reject(new Error(msg.d.requestStatus?.comment ?? 'OBS refused the request.'));
        }
      };
    });
  }
  disconnect() {
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close();
    } catch {
      /* closed */
    }
    if (this.status_.state !== 'disconnected')
      this.set({ state: 'disconnected', scenes: [], current: undefined });
  }
  private request(type: string, data?: unknown): Promise<any> {
    const ws = this.ws;
    if (!ws || this.status_.state !== 'connected') return Promise.reject(new Error('OBS is not connected.'));
    const requestId = `r${++this.seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('OBS did not answer.'));
      }, this.timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId, requestData: data } }));
    });
  }
  async refreshScenes() {
    const r = await this.request('GetSceneList');
    this.set({
      scenes: (r.scenes ?? []).map((s: { sceneName: string }) => s.sceneName).reverse(),
      current: r.currentProgramSceneName,
    });
  }
  async setScene(scene: string) {
    if (!this.status_.scenes.includes(scene)) await this.refreshScenes();
    if (!this.status_.scenes.includes(scene)) throw new Error(`OBS has no scene called "${scene}".`);
    await this.request('SetCurrentProgramScene', { sceneName: scene });
    this.set({ current: scene });
  }
}
