import type { UniversalEvent } from '../events/schema.ts';

export interface PointsTx {
  at: number;
  viewer: string;
  name: string;
  source: 'demo' | 'live';
  amount: number;
  reason: string;
}
export interface Balance {
  name: string;
  source: 'demo' | 'live';
  balance: number;
  /** Lifetime points earned. Spending and refunds never change it, so levels only go up. */
  earned?: number;
}
export const EARN_RATES = { comment: 1, follow: 50, subscription: 200, gift: 10 } as const;
const COMMENT_COOLDOWN_MS = 30_000;

/** Level 1 from the start, level 2 at 100 points earned, 3 at 400, 4 at 900, and so on. */
export const levelFor = (earned: number) => 1 + Math.floor(Math.sqrt(Math.max(0, earned) / 100));
export const pointsForLevel = (level: number) => (Math.max(1, level) - 1) ** 2 * 100;

export interface Standing {
  key: string;
  name: string;
  balance: number;
  level: number;
}

/** Local-mode ledger. Balances are only ever derived from transactions made on the server. */
export class PointsLedger {
  private lastComment = new Map<string, number>();
  private balances: Map<string, Balance>;
  constructor(
    public transactions: PointsTx[] = [],
    stored: [string, Balance][] = [],
  ) {
    this.balances = new Map(stored);
  }

  onEvent(e: UniversalEvent, now: number) {
    if (e.type !== 'comment' && e.type !== 'follow' && e.type !== 'subscription' && e.type !== 'gift') return;
    if (!e.user) return;
    const key = this.keyOf(e);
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
    if (!e.user) return;
    this.credit(this.keyOf(e), e.user.name, e.source, amount, reason, now);
  }

  /** Adds points. `levels: false` is for refunds, which must not raise a viewer's level. */
  credit(
    key: string,
    name: string,
    source: 'demo' | 'live',
    amount: number,
    reason: string,
    now: number,
    levels = true,
  ) {
    if (!Number.isInteger(amount) || amount <= 0) return;
    const current = this.balances.get(key);
    const earned = (current?.earned ?? current?.balance ?? 0) + (levels ? amount : 0);
    this.balances.set(key, { name, source, balance: (current?.balance ?? 0) + amount, earned });
    this.log(now, key, name, source, amount, reason);
  }

  /** Takes points away. Returns false, and changes nothing, if the viewer cannot afford it. */
  spend(key: string, amount: number, reason: string, now: number): boolean {
    const current = this.balances.get(key);
    if (!current || !Number.isInteger(amount) || amount <= 0 || current.balance < amount) return false;
    this.balances.set(key, {
      ...current,
      earned: current.earned ?? current.balance,
      balance: current.balance - amount,
    });
    this.log(now, key, current.name, current.source, -amount, reason);
    return true;
  }

  find(key: string): (Standing & { source: 'demo' | 'live' }) | null {
    const b = this.balances.get(key);
    return b
      ? { key, name: b.name, balance: b.balance, level: levelFor(b.earned ?? b.balance), source: b.source }
      : null;
  }

  /** Top balances for overlays. Carries no viewer ids. */
  leaderboard(source: 'demo' | 'live', limit = 10): Omit<Standing, 'key'>[] {
    return this.standings(source, limit).map(({ key: _key, ...rest }) => rest);
  }
  /** Same list with the ledger key, for the Studio only (needed to redeem rewards). */
  standings(source: 'demo' | 'live', limit = 10): Standing[] {
    return [...this.balances.entries()]
      .filter(([, v]) => v.source === source)
      .sort((a, b) => b[1].balance - a[1].balance)
      .slice(0, limit)
      .map(([key, v]) => ({ key, name: v.name, balance: v.balance, level: levelFor(v.earned ?? v.balance) }));
  }
  entries() {
    return [...this.balances.entries()];
  }
  keyOf(e: UniversalEvent) {
    return `${e.source}:${e.platform}:${e.user!.id ?? e.user!.name}`;
  }
  private log(
    at: number,
    viewer: string,
    name: string,
    source: 'demo' | 'live',
    amount: number,
    reason: string,
  ) {
    this.transactions.unshift({ at, viewer, name, source, amount, reason });
    this.transactions.length = Math.min(this.transactions.length, 2000);
  }
}
