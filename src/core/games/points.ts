import type { UniversalEvent } from '../events/schema.ts';

export interface PointsTx {
  at: number;
  viewer: string;
  name: string;
  source: 'demo' | 'live';
  amount: number;
  reason: string;
}
export const EARN_RATES = { comment: 1, follow: 50, subscription: 200, gift: 10 } as const;
const COMMENT_COOLDOWN_MS = 30_000;

/** Local-mode ledger. Balances are only ever derived from transactions made on the server. */
export class PointsLedger {
  private lastComment = new Map<string, number>();
  private balances = new Map<string, { name: string; source: 'demo' | 'live'; balance: number }>();
  constructor(
    public transactions: PointsTx[] = [],
    stored: [string, { name: string; source: 'demo' | 'live'; balance: number }][] = [],
  ) {
    this.balances = new Map(stored);
  }

  onEvent(e: UniversalEvent, now: number) {
    if (e.type !== 'comment' && e.type !== 'follow' && e.type !== 'subscription' && e.type !== 'gift') return;
    if (!e.user) return;
    const key = this.key(e);
    if (e.type === 'comment') {
      if (now - (this.lastComment.get(key) ?? -Infinity) < COMMENT_COOLDOWN_MS) return;
      this.lastComment.set(key, now);
    }
    // One follow reward per viewer, so follow/unfollow loops earn nothing.
    if (e.type === 'follow' && this.transactions.some((t) => t.viewer === key && t.reason === 'follow'))
      return;
    this.award(
      e,
      EARN_RATES[e.type] * (e.type === 'gift' ? Math.min(e.gift?.count ?? 1, 1000) : 1),
      e.type,
      now,
    );
  }

  award(e: UniversalEvent, amount: number, reason: string, now: number) {
    if (!e.user || !Number.isInteger(amount) || amount <= 0) return;
    const viewer = this.key(e);
    const current = this.balances.get(viewer)?.balance ?? 0;
    this.balances.set(viewer, { name: e.user.name, source: e.source, balance: current + amount });
    this.transactions.unshift({ at: now, viewer, name: e.user.name, source: e.source, amount, reason });
    this.transactions.length = Math.min(this.transactions.length, 2000);
  }

  leaderboard(source: 'demo' | 'live', limit = 10) {
    return [...this.balances.values()]
      .filter((v) => v.source === source)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, limit)
      .map(({ name, balance }) => ({ name, balance }));
  }
  entries() {
    return [...this.balances.entries()];
  }
  private key(e: UniversalEvent) {
    return `${e.source}:${e.platform}:${e.user!.id ?? e.user!.name}`;
  }
}
