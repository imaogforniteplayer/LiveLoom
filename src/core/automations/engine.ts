import type { UniversalEvent } from '../events/schema.ts';
import { ruleListSchema, type Action, type Condition, type Rule, type Trigger } from './schema.ts';

export interface Execution {
  at: number;
  ruleId: string;
  ruleName: string;
  eventId?: string;
  source: 'demo' | 'live';
  status: 'ran' | 'cooldown' | 'user_cooldown' | 'test';
  /** Actions with templates already filled in. */
  actions: Action[];
  user?: string;
  platform?: string;
}

export function render(template: string, e?: UniversalEvent): string {
  const values: Record<string, string> = {
    user: e?.user?.name ?? 'Someone',
    platform: e?.platform ?? 'LiveLoom',
    message: e?.message ?? '',
    gift: e?.gift?.name ?? '',
    count: String(e?.gift?.count ?? e?.count ?? 1),
    amount: String(e?.value?.amount ?? ''),
  };
  // Single pass: text inserted from viewers is never expanded again.
  return template
    .replace(/\{(\w+)\}/g, (all, key: string) => (Object.hasOwn(values, key) ? values[key]! : all))
    .slice(0, 500);
}

function matches(t: Trigger, e: UniversalEvent, likesBefore: number, likesAfter: number): boolean {
  switch (t.type) {
    case 'event':
      return e.type === t.event && (!t.platform || e.platform === t.platform);
    case 'gift':
      if (e.type !== 'gift') return false;
      if (t.giftName && e.gift?.name.toLowerCase() !== t.giftName.toLowerCase()) return false;
      if (t.minAmount != null)
        return !!e.value && (!t.unit || e.value.unit === t.unit) && e.value.amount >= t.minAmount;
      return true;
    case 'chat_command':
      return (
        e.type === 'comment' && e.message?.trim().split(/\s+/)[0]?.toLowerCase() === t.command.toLowerCase()
      );
    case 'chat_contains':
      return e.type === 'comment' && !!e.message?.toLowerCase().includes(t.phrase.toLowerCase());
    case 'like_milestone':
      return e.type === 'like' && Math.floor(likesAfter / t.every) > Math.floor(likesBefore / t.every);
    case 'timer':
      return false;
  }
}

function passes(c: Condition, e: UniversalEvent): boolean {
  const actual = {
    user: e.user?.name,
    message: e.message,
    platform: e.platform,
    giftCount: e.gift?.count,
    amount: e.value?.amount,
  }[c.field];
  if (actual === undefined) return false;
  if (c.op === 'gte' || c.op === 'lte') {
    const a = Number(actual),
      b = Number(c.value);
    if (c.value.trim() === '' || Number.isNaN(a) || Number.isNaN(b)) return false;
    return c.op === 'gte' ? a >= b : a <= b;
  }
  const a = String(actual).toLowerCase(),
    b = c.value.toLowerCase();
  return c.op === 'equals' ? a === b : a.includes(b);
}

const fillAction = (a: Action, e?: UniversalEvent): Action => {
  if (a.type === 'alert') return { ...a, title: render(a.title, e), message: render(a.message, e) };
  if (a.type === 'tts') return { ...a, template: render(a.template, e) };
  if (a.type === 'discord') return { ...a, message: render(a.message, e) };
  if (a.type === 'chat_message') return { ...a, text: render(a.text, e) };
  return { ...a };
};

export class AutomationEngine {
  private rules: Rule[] = [];
  private lastRun = new Map<string, number>();
  private likes = { demo: 0, live: 0 };
  private timers = new Map<string, number>();
  history: Execution[] = [];

  constructor(rules: Rule[] = []) {
    this.setRules(rules);
  }

  setRules(rules: unknown): Rule[] {
    this.rules = ruleListSchema.parse(rules);
    this.timers.clear();
    return this.rules;
  }
  getRules(): Rule[] {
    return this.rules;
  }

  process(e: UniversalEvent, now: number): Execution[] {
    const before = this.likes[e.source];
    if (e.type === 'like') this.likes[e.source] += e.count ?? 1;
    const after = this.likes[e.source];
    return this.sorted()
      .filter(
        (r) =>
          r.triggers.some((t) => matches(t, e, before, after)) && r.conditions.every((c) => passes(c, e)),
      )
      .map((r) => this.execute(r, now, e));
  }

  /** Call about once a second. A timer rule first fires one full interval after it is first seen. */
  tick(now: number): Execution[] {
    const out: Execution[] = [];
    for (const r of this.sorted()) {
      r.triggers.forEach((t, i) => {
        if (t.type !== 'timer') return;
        const key = `${r.id}:${i}`;
        const last = this.timers.get(key);
        if (last === undefined) this.timers.set(key, now);
        else if (now - last >= t.intervalSec * 1000) {
          this.timers.set(key, now);
          out.push(this.execute(r, now));
        }
      });
    }
    return out;
  }

  /** Runs a rule's actions once, ignoring triggers, conditions and cooldowns. */
  test(ruleId: string, sample: UniversalEvent, now: number): Execution | null {
    const r = this.rules.find((x) => x.id === ruleId);
    if (!r) return null;
    return this.record({
      at: now,
      ruleId: r.id,
      ruleName: r.name,
      source: 'demo',
      status: 'test',
      eventId: sample.id,
      user: sample.user?.name,
      platform: sample.platform,
      actions: r.actions.map((a) => fillAction(a, sample)),
    });
  }

  reset() {
    this.lastRun.clear();
    this.timers.clear();
    this.likes = { demo: 0, live: 0 };
    this.history = [];
  }

  private sorted() {
    return this.rules.filter((r) => r.enabled).sort((a, b) => b.priority - a.priority);
  }

  private execute(r: Rule, now: number, e?: UniversalEvent): Execution {
    const source = e?.source ?? 'live';
    const ruleKey = `${source}|${r.id}`;
    const userKey = e?.user ? `${ruleKey}|${e.platform}|${e.user.id ?? e.user.name}` : null;
    const cooling = (key: string, sec: number) =>
      sec > 0 && now - (this.lastRun.get(key) ?? -Infinity) < sec * 1000;
    const status = cooling(ruleKey, r.cooldownSec)
      ? 'cooldown'
      : userKey && cooling(userKey, r.userCooldownSec)
        ? 'user_cooldown'
        : 'ran';
    if (status === 'ran') {
      this.lastRun.set(ruleKey, now);
      if (userKey) this.lastRun.set(userKey, now);
    }
    return this.record({
      at: now,
      ruleId: r.id,
      ruleName: r.name,
      source,
      status,
      eventId: e?.id,
      user: e?.user?.name,
      platform: e?.platform,
      actions: status === 'ran' ? r.actions.map((a) => fillAction(a, e)) : [],
    });
  }

  private record(x: Execution) {
    this.history.unshift(x);
    this.history.length = Math.min(this.history.length, 100);
    return x;
  }
}
