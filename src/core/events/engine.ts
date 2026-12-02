import { universalEventSchema, type UniversalEvent } from './schema.ts';

export type IngestResult =
  | { ok: true; event: UniversalEvent }
  | { ok: false; reason: 'invalid' | 'duplicate'; detail?: string };
type Listener = (event: UniversalEvent) => void;

/** Validates, de-duplicates and fans out events. A failing listener never stops the others. */
export class EventEngine {
  private seen = new Set<string>();
  private listeners: Listener[] = [];
  private buffer: UniversalEvent[] = [];
  readonly errors: { at: string; message: string }[] = [];
  private filter: ((e: UniversalEvent) => UniversalEvent) | null = null;

  constructor(
    private readonly historyLimit = 500,
    private readonly dedupeLimit = 5000,
  ) {}

  subscribe(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /** Rewrites each valid event before anything else sees it (used for chat safety). */
  setFilter(filter: ((e: UniversalEvent) => UniversalEvent) | null) {
    this.filter = filter;
  }

  ingest(raw: unknown): IngestResult {
    const parsed = universalEventSchema.safeParse(raw);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      this.logError(`Rejected event: ${detail}`);
      return { ok: false, reason: 'invalid', detail };
    }
    const event = this.filter ? this.filter(parsed.data) : parsed.data;
    const key = `${event.source}:${event.platform}:${event.id}`;
    if (this.seen.has(key)) return { ok: false, reason: 'duplicate' };
    this.seen.add(key);
    if (this.seen.size > this.dedupeLimit) this.seen.delete(this.seen.values().next().value as string);
    this.buffer.push(event);
    if (this.buffer.length > this.historyLimit) this.buffer.shift();
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        this.logError(`Listener failed: ${(err as Error).message}`);
      }
    }
    return { ok: true, event };
  }

  history(): UniversalEvent[] {
    return [...this.buffer];
  }
  clear(): void {
    this.buffer = [];
  }

  private logError(message: string) {
    this.errors.push({ at: new Date().toISOString(), message });
    if (this.errors.length > 100) this.errors.shift();
  }
}
