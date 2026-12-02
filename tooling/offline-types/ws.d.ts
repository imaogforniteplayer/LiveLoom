declare module 'ws' {
  import type { IncomingMessage } from 'node:http';
  import type { Duplex } from 'node:stream';
  export class WebSocket {
    static OPEN: number;
    constructor(
      url: string,
      protocolsOrOptions?: string | string[] | Record<string, unknown>,
      options?: Record<string, unknown>,
    );
    readyState: number;
    bufferedAmount: number;
    send(data: string): void;
    close(code?: number, reason?: string): void;
    terminate(): void;
    on(event: 'message', cb: (data: Buffer) => void): this;
    on(event: 'close', cb: (code: number) => void): this;
    on(event: 'error', cb: (err: Error) => void): this;
    on(event: 'open', cb: () => void): this;
    once(event: string, cb: (...args: any[]) => void): this;
  }
  export class WebSocketServer {
    constructor(options: { noServer?: boolean; maxPayload?: number; port?: number; host?: string });
    clients: Set<WebSocket>;
    on(event: 'connection', cb: (ws: WebSocket, req: IncomingMessage) => void): this;
    on(event: 'listening', cb: () => void): this;
    address(): { port: number } | string | null;
    handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer, cb: (ws: WebSocket) => void): void;
    close(cb?: () => void): void;
  }
}
