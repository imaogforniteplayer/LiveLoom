import { createHash, randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';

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

/**
 * Minimal obs-websocket v5 client: Hello, Identify (with the SHA-256 challenge when a password is
 * set), then requests. It controls scenes only. The password stays on this machine.
 */
export class ObsClient {
  private ws: WebSocket | null = null;
  private pending = new Map<
    string,
    { resolve: (d: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >();
  private status_: ObsStatus = { state: 'disconnected', scenes: [] };
  private onChange: () => void;
  constructor(
    onChange: () => void = () => {},
    private readonly timeoutMs = 5000,
  ) {
    this.onChange = onChange;
  }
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
      const ws = new WebSocket(`ws://${host.includes(':') ? `[${host}]` : host}:${port}`, [
        'obswebsocket.json',
      ]);
      this.ws = ws;
      let settled = false;
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        this.set({ state: 'error', error: message });
        try {
          ws.close();
        } catch {}
        reject(new Error(message));
      };
      const timer = setTimeout(
        () => fail('OBS did not answer. Check that OBS is open and WebSocket Server is on.'),
        this.timeoutMs,
      );
      ws.on('error', () =>
        fail('Could not reach OBS. Check the address, port and that WebSocket Server is on.'),
      );
      ws.on('close', (code) => {
        clearTimeout(timer);
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error('OBS disconnected'));
        }
        this.pending.clear();
        if (this.ws === ws) {
          this.ws = null;
          if (!settled) fail(code === 4009 ? 'OBS rejected the password.' : 'OBS closed the connection.');
          else if (this.status_.state === 'connected')
            this.set({ state: 'disconnected', scenes: [], current: undefined });
        }
      });
      ws.on('message', async (raw) => {
        let msg: any;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }
        if (msg.op === 0) {
          const auth = msg.d?.authentication;
          const identify: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: 0 };
          if (auth) {
            if (!password)
              return fail('OBS needs a password. Enter the one from OBS Tools, WebSocket Server Settings.');
            const secret = createHash('sha256')
              .update(password + auth.salt)
              .digest('base64');
            identify.authentication = createHash('sha256')
              .update(secret + auth.challenge)
              .digest('base64');
          }
          ws.send(JSON.stringify({ op: 1, d: identify }));
          this.status_.version = msg.d?.obsWebSocketVersion;
        } else if (msg.op === 2) {
          clearTimeout(timer);
          settled = true;
          this.set({ state: 'connected', error: undefined, version: this.status_.version });
          try {
            await this.refreshScenes();
          } catch {}
          resolve();
        } else if (msg.op === 7) {
          const p = this.pending.get(msg.d?.requestId);
          if (!p) return;
          this.pending.delete(msg.d.requestId);
          clearTimeout(p.timer);
          if (msg.d.requestStatus?.result) p.resolve(msg.d.responseData ?? {});
          else
            p.reject(
              new Error(
                msg.d.requestStatus?.comment || `OBS refused the request (code ${msg.d.requestStatus?.code})`,
              ),
            );
        }
      });
    });
  }

  disconnect() {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        ws.close();
      } catch {}
    }
    this.status_ = { state: 'disconnected', scenes: [] };
    this.onChange();
  }

  private request(requestType: string, requestData?: unknown): Promise<any> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || this.status_.state !== 'connected')
      return Promise.reject(new Error('OBS is not connected.'));
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('OBS did not answer in time.'));
      }, this.timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }

  async refreshScenes() {
    const d = await this.request('GetSceneList');
    this.set({
      scenes: (d.scenes ?? []).map((s: any) => String(s.sceneName)).reverse(),
      current: d.currentProgramSceneName,
    });
  }

  /** Only switches to a scene OBS itself lists, so a typo never creates or changes anything. */
  async setScene(name: string) {
    if (!this.status_.scenes.includes(name)) await this.refreshScenes();
    if (!this.status_.scenes.includes(name)) throw new Error(`OBS has no scene called "${name}".`);
    await this.request('SetCurrentProgramScene', { sceneName: name });
    this.set({ current: name });
  }
}
