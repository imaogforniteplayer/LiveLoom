import type { Cloud } from './supabase.ts';
import type { StoredOverlay } from '../../core/overlays/schema.ts';

export interface Level {
  level: 'basic' | 'connected';
  overlays: number;
  overlayLimit: number;
  ruleLimit: number;
  customCss: boolean;
}
/** The parts of the Studio kept in the account. Points, history and uploaded pictures stay in this browser. */
export type Workspace = Record<string, unknown> & { rules?: unknown[] };
/** What an overlay link needs besides the design: the rules it runs when it reads chat on its own. */
export type Bundle = { rules?: unknown; commands?: unknown; wheel?: unknown };

interface OverlayRow {
  id: string;
  name: string;
  document: Record<string, unknown>;
  bundle: Bundle;
  link_key: string;
}
export const randomKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(24));
  let s = '';
  b.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Reads and writes this account's overlays and workspace in Supabase. Row level security does the guarding. */
export class CloudSync {
  private wsTimer: ReturnType<typeof setTimeout> | null = null;
  private lastWs = '';
  lastError = '';
  constructor(private readonly cloud: Cloud) {}
  get userId() {
    return this.cloud.session()!.user.id;
  }
  async pull() {
    const uid = this.userId;
    const [ws, rows, level] = await Promise.all([
      this.cloud.rest<{ data: Workspace }[]>('GET', `workspaces?owner_id=eq.${uid}&select=data`),
      this.cloud.rest<OverlayRow[]>(
        'GET',
        `overlays?owner_id=eq.${uid}&select=id,name,document,bundle,link_key&order=updated_at.asc`,
      ),
      this.cloud.rpc<Level>('my_level'),
    ]);
    this.lastWs = JSON.stringify(ws[0]?.data ?? null);
    return { workspace: ws[0]?.data ?? null, overlays: rows, level };
  }
  toRow(o: StoredOverlay, bundle: Bundle) {
    const { token, ...document } = o;
    return { id: o.id, owner_id: this.userId, name: o.name, document, bundle, link_key: token };
  }
  async putOverlay(o: StoredOverlay, bundle: Bundle) {
    await this.cloud.rest(
      'POST',
      'overlays?on_conflict=id',
      this.toRow(o, bundle),
      'resolution=merge-duplicates',
    );
  }
  async deleteOverlay(id: string) {
    await this.cloud.rest('DELETE', `overlays?id=eq.${id}&owner_id=eq.${this.userId}`);
  }
  /** Saves the workspace a moment after the last change, and only if it really changed. */
  queueWorkspace(data: Workspace, bundle: Bundle, onError: (m: string) => void, delay = 1500) {
    const text = JSON.stringify(data);
    if (text === this.lastWs) return;
    if (this.wsTimer) clearTimeout(this.wsTimer);
    this.wsTimer = setTimeout(async () => {
      this.wsTimer = null;
      try {
        await this.cloud.rest(
          'POST',
          'workspaces?on_conflict=owner_id',
          { owner_id: this.userId, data },
          'resolution=merge-duplicates',
        );
        this.lastWs = text;
        // Links that read chat on their own run these rules, so they get the same copy.
        await this.cloud.rest('PATCH', `overlays?owner_id=eq.${this.userId}`, { bundle });
        this.lastError = '';
        onError('');
      } catch (e) {
        this.lastError = (e as Error).message;
        onError(this.lastError);
      }
    }, delay);
  }
  async flush() {
    /* A pending save is sent by its timer; callers that need it now wait for it with a short delay. */
  }
  cancel() {
    if (this.wsTimer) clearTimeout(this.wsTimer);
  }
}
